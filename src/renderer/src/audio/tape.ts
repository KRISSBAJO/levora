/**
 * Records what the house hears, without the click, so a rehearsal can be heard
 * back, kept and shared. Takes stay on this computer.
 */
import { libraryStore } from '../drum/libraryStore'

/** Bars drawn for a take. */
export const SHAPE = 160
const LONGEST = 20 * 60
/** Above this a take is saved as it was recorded: unpacking it would need too much memory. */
const UNPACK = 12 * 60
export interface Take { id: string; name: string; at: number; seconds: number; shape: number[]; type: string; audio: Blob }
export interface TapeState { recording: { from: number; name: string } | null; takes: Take[]; message: string }
export interface TapeEngine {
  ensureRunning(hold?: boolean): Promise<void>
  tape(): { stream: MediaStream; level(): number; alive(): boolean; close(): void } | null
}
interface Shelf { all(): Promise<Take[]>; set(id: string, t: Take): Promise<unknown>; delete(id: string): Promise<unknown> }

/** The loudness heard, squeezed into as many bars as are drawn. */
export function shapeOf(heard: readonly number[], many = SHAPE): number[] {
  if (!heard.length) return Array<number>(many).fill(0)
  const top = Math.max(...heard, 0.02)
  return Array.from({ length: many }, (_, i) => {
    const from = Math.floor((i * heard.length) / many), to = Math.max(from + 1, Math.floor(((i + 1) * heard.length) / many))
    return Math.round((Math.max(...heard.slice(from, to)) / top) * 100) / 100
  })
}
/** A stereo recording as a WAV file, 16 bits. */
export function wavOf(channels: Float32Array[], rate: number): Blob {
  const n = channels[0].length, many = channels.length
  const v = new DataView(new ArrayBuffer(44 + n * many * 2))
  const str = (i: number, s: string): void => { for (let j = 0; j < s.length; j++) v.setUint8(i + j, s.charCodeAt(j)) }
  str(0, 'RIFF'); v.setUint32(4, v.byteLength - 8, true); str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, many, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * many * 2, true); v.setUint16(32, many * 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, n * many * 2, true)
  let at = 44
  for (let i = 0; i < n; i++) for (const c of channels) { v.setInt16(at, Math.max(-1, Math.min(1, c[i])) * 32767, true); at += 2 }
  return new Blob([v.buffer as ArrayBuffer], { type: 'audio/wav' })
}
/** The take as a file any phone or computer can play. */
export async function fileOf(take: Take): Promise<File> {
  if (take.seconds > UNPACK) return new File([take.audio], take.name + '.webm', { type: take.type })
  const heard = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await take.audio.arrayBuffer())
  return new File([wavOf(Array.from({ length: heard.numberOfChannels }, (_, i) => heard.getChannelData(i)), heard.sampleRate)], take.name + '.wav', { type: 'audio/wav' })
}

export class Tape {
  private state: TapeState = { recording: null, takes: [], message: '' }
  private listeners = new Set<() => void>()
  private now_: { recorder: MediaRecorder; heard: number[]; timer: number; close(): void } | null = null
  private ending = 0
  private release?: () => void
  constructor(private engine: TapeEngine, stage?: { onClock(l: (beat: unknown) => void): () => void }, private shelf: Shelf = libraryStore<Take>('takes')) {
    // A take ends a moment after the band does, once the last chord has rung.
    this.release = stage?.onClock((beat) => {
      window.clearTimeout(this.ending)
      if (!beat && this.now_) this.ending = window.setTimeout(() => this.stop(), 3500)
    })
    void shelf.all().then((takes) => this.set({ takes: takes.sort((a, b) => b.at - a.at) })).catch(() => undefined)
  }
  static supported = (): boolean => typeof MediaRecorder !== 'undefined'
  getState = (): TapeState => this.state
  subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => this.listeners.delete(l) }
  private set(patch: Partial<TapeState>): void {
    this.state = { ...this.state, ...patch }
    for (const l of this.listeners) l()
  }
  /** How loud it is now, 0–1, while recording. */
  level = (): number => this.now_?.heard.at(-1) ?? 0

  async start(title: string): Promise<void> {
    if (this.state.recording) return
    const used = new Set(this.state.takes.map((t) => t.name))
    let name = title
    for (let i = 2; used.has(name); i++) name = `${title} ${i}`
    this.set({ recording: { from: Date.now(), name }, message: '' })
    try {
      await this.engine.ensureRunning(false)
      const line = this.engine.tape()
      if (!line) throw Error('no sound device')
      if (!this.state.recording) return line.close()
      const type = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
      const recorder = new MediaRecorder(line.stream, { mimeType: type, audioBitsPerSecond: 192000 })
      const parts: Blob[] = [], heard: number[] = [], from = Date.now()
      this.set({ recording: { from, name } })
      const timer = window.setInterval(() => {
        heard.push(line.level())
        // A new sound device ends the take, and what was heard is kept.
        if (!line.alive() || Date.now() - from > LONGEST * 1000) this.stop()
      }, 100)
      recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
      recorder.onstop = () => {
        window.clearInterval(timer)
        line.close()
        this.now_ = null
        const seconds = (Date.now() - from) / 1000
        this.set({ recording: null })
        if (parts.length && seconds > 0.6) void this.keep({ id: crypto.randomUUID(), name, at: from, seconds, shape: shapeOf(heard), type: recorder.mimeType, audio: new Blob(parts, { type: recorder.mimeType }) })
      }
      recorder.start(1000)
      this.now_ = { recorder, heard, timer, close: line.close }
    } catch {
      this.set({ recording: null, message: 'Recording could not start. Press Play once, then try again.' })
    }
  }
  stop(): void {
    window.clearTimeout(this.ending)
    const { recorder } = this.now_ ?? {}
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    else this.set({ recording: null })
  }
  private async keep(take: Take): Promise<void> {
    this.set({ takes: [take, ...this.state.takes] })
    try { await this.shelf.set(take.id, take) } catch { this.set({ message: 'This take is only kept until Levora closes. Save it to a file.' }) }
  }
  async rename(id: string, name: string): Promise<void> {
    const old = this.state.takes.find((t) => t.id === id), to = name.trim().slice(0, 60)
    if (!old || !to || to === old.name) return
    const take = { ...old, name: to }
    this.set({ takes: this.state.takes.map((t) => (t.id === id ? take : t)) })
    await this.shelf.set(id, take).catch(() => undefined)
  }
  async remove(id: string): Promise<void> {
    this.set({ takes: this.state.takes.filter((t) => t.id !== id) })
    await this.shelf.delete(id).catch(() => undefined)
  }
  dispose(): void { this.release?.(); this.stop() }
}
