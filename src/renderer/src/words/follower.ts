/** Follows the singers through the words on the screen, and says when to turn the slide. */
import type { Heard, TrackPage } from '@shared/ai/wordTracker'
import { bridge } from '../bridge'
import type { Guess, Tune } from '@shared/ai/songFinder'
import type { FromEar, ListenModel, ToEar } from './follow.worker'
import worklet from './hear.worklet.js?url&no-inline'

/* ---------- when to turn ---------- */

/** Below this it waits. */
export const SURE = 0.85
/** The next slide comes as the last word of this one is sung. */
const WORDS_LEFT = 0
/** After a press of Next, Previous or a slide, nothing turns by itself for this long. */
export const HAND_SECONDS = 5
/** No slide goes by quicker than this on a guess. */
const LEAST_SECONDS = 3.5
/** The end of a line often trails off: the last clear moment still counts for this long. */
const CLEAR_SECONDS = 5
/** How long a slide turned early waits for its first words. */
const EARLY_SECONDS = 9

export interface Turned {
  /** Seconds, when the operator last chose a slide. */
  hand: number
  /** Seconds, when this slide came up. */
  shown: number
  /** The slide left early, whose last words may still be heard. */
  early: { from: number; at: number } | null
  /** Where the singers went after each part, the last time they sang it. */
  after: Map<number, number>
}
export const fresh = (): Turned => ({ hand: -Infinity, shown: -Infinity, early: null, after: new Map() })
/** The slide to show now, or null to leave it. */
export function turnTo(h: Heard, page: number, pages: readonly TrackPage[], t: Turned, now: number): { page: number; early: boolean } | null {
  if (!h.singing || h.sure < SURE || h.page < 0 || now - t.hand < HAND_SECONDS) return null
  if (h.page !== page) return t.early?.from === h.page && now - t.early.at < EARLY_SECONDS ? null : { page: h.page, early: false }
  // After a chorus nobody knows yet whether it is sung again, unless it was before.
  const next = pages[page + 1] && !pages[page + 1].start ? page + 1 : t.after.get(page)
  return now - t.shown >= LEAST_SECONDS && next !== undefined && next !== page && h.left <= WORDS_LEFT ? { page: next, early: true } : null
}

/** How fast they sing, so the last word is known before it is heard: every look is a second old when it is answered. */
export class Pace {
  /** Seconds a word. */
  private word = 0.8
  private last: { page: number; left: number; at: number } | null = null
  /** `at` is when the sound was heard, not when it was understood. */
  hear(h: Heard, at: number): void {
    if (!h.singing) return
    const { last } = this
    if (last?.page === h.page) {
      // Still at the same word: it was reached when it was first heard.
      if (last.left === h.left) return
      // Slowly: a look that catches up with several words at once is not a faster song.
      if (h.left < last.left) this.word = 0.75 * this.word + 0.25 * Math.min(1.6, Math.max(0.4, (at - last.at) / (last.left - h.left)))
    }
    this.last = { page: h.page, left: h.left, at }
  }
  /** Words of the page still to come by now. */
  left(now: number): number {
    return this.last ? this.last.left - Math.max(0, now - this.last.at) / this.word : Infinity
  }
}

/* ---------- the microphone and the model ---------- */

const RATE = 16000
const KEEP = 6 * RATE
/** Quieter than this is an open microphone in a silent room: not worth a look. */
const QUIET = 0.0015

export type FollowState =
  | { state: 'off'; note: string }
  | { state: 'starting' }
  | { state: 'on'; level: number; singing: boolean; sure: number; page: number; seeking: boolean }

async function loadModel(): Promise<ListenModel> {
  const read = async (name: string): Promise<ArrayBuffer> => {
    if (location.protocol === 'file:' && bridge.analysisAsset) {
      const b = await bridge.analysisAsset(name)
      return b.slice().buffer as ArrayBuffer
    }
    const res = await fetch(new URL('models/' + name, document.baseURI))
    if (!res.ok) throw new Error('missing')
    return res.arrayBuffer()
  }
  const [wasm, ear, fit, tokens] = await Promise.all(['ort-wasm-simd-threaded.wasm', 'listen-ear.onnx', 'listen-fit.onnx', 'listen-tokens.json'].map(read))
  return { wasm, ear, fit, tokens: JSON.parse(new TextDecoder().decode(tokens)) as string[] }
}
const inWords = (err: unknown): string => {
  const e = err as DOMException
  if (e.name === 'NotAllowedError') return 'Levora was not allowed to use the microphone. Allow it in Windows Settings › Privacy › Microphone.'
  if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') return 'No microphone was found. Connect one, then try again.'
  return e.message === 'missing' ? 'The listening files are missing from this copy of Levora.' : `Listening could not start: ${e.message}`
}

export class Follower {
  private worker: Worker | null = null
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private token = 0
  private ready = false
  private looking = false
  private sound = new Float32Array(KEEP)
  private filled = 0
  private loud = 0
  private lastLook = 0
  private pages: TrackPage[] = []
  private songs: Tune[] = []
  private song = 0
  private page = 0
  private turned = fresh()
  private pace = new Pace()
  private heard: Heard | null = null
  private clear: { heard: Heard; at: number } | null = null
  private now: FollowState = { state: 'off', note: '' }

  constructor(private readonly say: (s: FollowState) => void, private readonly turn: (page: number) => void, private readonly hears: (guesses: Guess[], found: Guess | null) => void) {}

  private set(s: FollowState): void {
    this.now = s
    this.say(s)
  }
  private send(m: ToEar, move: Transferable[] = []): void {
    this.worker?.postMessage(m, move)
  }

  async start(device: string): Promise<void> {
    this.stop()
    const token = ++this.token
    this.set({ state: 'starting' })
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This system has no audio input.')
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: device ? { exact: device } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
      if (token !== this.token) return stream.getTracks().forEach((t) => t.stop())
      this.stream = stream
      stream.getAudioTracks()[0]?.addEventListener('ended', () => token === this.token && this.stop('The microphone was disconnected. Turn the slides by hand.'))
      // Its own audio device, so it can never disturb the band.
      const ctx = (this.ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'playback' }))
      const [model] = await Promise.all([loadModel(), ctx.audioWorklet.addModule(worklet)])
      if (token !== this.token) return
      const worker = (this.worker = new Worker(new URL('./follow.worker.ts', import.meta.url), { type: 'module' }))
      worker.onerror = () => token === this.token && this.stop('Listening stopped. Turn the slides by hand.')
      worker.onmessage = ({ data }: MessageEvent<FromEar>) => token === this.token && this.answer(data)
      this.send({ do: 'load', model }, [model.wasm, model.ear, model.fit])
      this.send({ do: 'songs', songs: this.songs })
      const node = new AudioWorkletNode(ctx, 'hear', { numberOfOutputs: 0 })
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => token === this.token && this.hear(data)
      ctx.createMediaStreamSource(stream).connect(node)
      await ctx.resume()
    } catch (err) {
      if (token === this.token) this.stop(inWords(err))
    }
  }
  stop(note = ''): void {
    this.token++
    this.worker?.terminate()
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close()
    this.worker = this.ctx = this.stream = null
    this.ready = this.looking = false
    this.sound.fill(0)
    this.filled = 0
    this.hears([], null)
    this.set({ state: 'off', note })
  }

  /** Every song that may be sung. */
  know(songs: Tune[]): void {
    this.songs = songs
    if (this.worker) this.send({ do: 'songs', songs })
  }
  /** The song on the screen, and where it is. */
  follow(pages: TrackPage[], page: number): void {
    this.pages = pages
    this.page = page
    this.song++
    this.turned = fresh()
    this.pace = new Pace()
    this.heard = this.clear = null
    if (this.ready) this.send({ do: 'song', song: this.song, pages, page })
  }
  /** The operator turned the slide: that is where the song is, whatever was heard. */
  chose(page: number): void {
    this.went(page)
    this.turned = { ...this.turned, hand: performance.now() / 1000, early: null }
    this.heard = this.clear = null
    if (this.ready) this.send({ do: 'page', page, end: page >= this.pages.length })
  }

  private hear(block: Float32Array): void {
    let sum = 0
    for (const v of block) sum += v * v
    const level = Math.sqrt(sum / block.length)
    this.loud = Math.max(level, this.loud * 0.97)
    this.sound.copyWithin(0, block.length)
    this.sound.set(block, KEEP - block.length)
    this.filled = Math.min(KEEP, this.filled + block.length)
    if (this.now.state === 'on') this.set({ ...this.now, level, singing: this.now.singing && this.loud >= QUIET })
    const now = performance.now() / 1000
    this.decide(now)
    // One look at a time, and never back to back: the computer has other work. Where a page ends, sooner.
    const gap = this.heard && this.pace.left(now) < 3 ? 0.9 : 1.5
    if (!this.ready || this.looking || this.filled < 2 * RATE || this.loud < QUIET || now - this.lastLook < gap) return
    this.looking = true
    const seconds = Math.min(8, now - this.lastLook)
    this.lastLook = now
    const sound = this.sound.slice(KEEP - this.filled)
    this.send({ do: 'look', song: this.song, sound, seconds }, [sound.buffer])
  }
  private answer(m: FromEar): void {
    if ('error' in m) return this.stop('Listening stopped. Turn the slides by hand.')
    if ('ready' in m) {
      this.ready = true
      this.lastLook = performance.now() / 1000
      this.send({ do: 'song', song: this.song, pages: this.pages, page: this.page })
      return this.set({ state: 'on', level: 0, singing: false, sure: 0, page: -1, seeking: false })
    }
    this.looking = false
    if (m.song !== this.song || this.now.state !== 'on') return
    const free = performance.now() / 1000 - this.turned.hand >= HAND_SECONDS
    this.hears(m.guesses ?? [], free ? m.found : null)
    this.set({ ...this.now, seeking: !!m.guesses, singing: m.heard.singing, sure: m.heard.sure, page: m.heard.page })
    this.heard = m.heard
    this.pace.hear(m.heard, this.lastLook)
    if (m.heard.singing && m.heard.sure >= SURE) this.clear = { heard: m.heard, at: this.lastLook }
    this.decide(performance.now() / 1000)
  }
  private went(page: number): void {
    const ends = !this.pages[this.page + 1] || this.pages[this.page + 1].start
    if (this.pages[this.page] && ends && this.pages[page]?.start) this.turned.after.set(this.page, page)
    this.page = page
    this.turned.shown = performance.now() / 1000
  }
  private decide(now: number): void {
    if (!this.heard || this.loud < QUIET) return
    const ask = (h: Heard): ReturnType<typeof turnTo> => turnTo({ ...h, left: this.pace.left(now) }, this.page, this.pages, this.turned, now)
    const last = this.clear && now - this.clear.at < CLEAR_SECONDS && this.clear.heard.page === this.page ? this.clear.heard : null
    const to = ask(this.heard) ?? (last && ask(last))
    if (!to) return
    this.turned.early = to.early ? { from: this.page, at: now } : null
    this.went(to.page)
    this.turn(to.page)
  }
}
