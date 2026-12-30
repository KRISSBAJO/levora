/**
 * Records what is played in the Keys Studio, plays it back, and lets the band
 * have it: a part given to the band is played in its song wherever Levora is
 * open, in place of the band's own keys.
 */
import { detectKey } from '@shared/band/coordination'
import type { HandSound, Held } from '@shared/band/handKeys'
import { MOST_NOTES, PartBook, Whereabouts, partShift, readPart, type HandPart, type PartMove, type PartNote, type Place } from '@shared/band/handPart'
import { layerLevels, soundsFor, type HandScene } from '@shared/band/handPanel'
import { majorHome } from '@shared/band/handKeys'
import type { LiveState } from '../live/stageLogic'
import { beatMs, beatsPerBar } from '../live/stageLogic'
import { HandPlayer } from './handPlayer'
import { setupOf, type HandBeat, type HandSettings } from './handRig'
import type { PerformanceController } from './performance'
import { createTickSource, type TickSource } from './timer'

export interface PartOutput {
  now(): number
  playHand(sound: HandSound, midi: number, velocity: number, delay?: number, layer?: number, scene?: string): Held
  moveHand(beat: HandBeat): void
  restHand(): void
  tune(patch: Partial<HandSettings>): void
}
/** What the desk needs from the audio engine. */
export interface PartEngine {
  readonly part: PartOutput
  readonly outputLatency: number
  ensureRunning(): Promise<void>
  prepareConcert(): Promise<boolean>
  idle(): void
}
interface Shelf {
  all(): Promise<unknown[]>
  set(id: string, part: HandPart): Promise<unknown>
  delete(id: string): Promise<unknown>
}

interface Beat {
  time: number
  length: number
  place: Place
  beat: number
}

/** One recording under way. */
class Recorder {
  private beats: Beat[] = []
  private open = new Set<{ note: PartNote; start: number; at: Beat | null }>()
  private scenes = new Map<string, HandScene>()
  notes: PartNote[] = []
  moves: PartMove[] = []
  private from: number | null = null
  constructor(readonly withBand: boolean, readonly length: number, readonly perBar: number, readonly startedBand: boolean) {}

  beat(b: HandBeat, place: Place): void {
    this.beats.push({ time: b.time, length: b.length, place, beat: b.beat - 1 })
    if (this.beats.length > 64) this.beats.shift()
  }
  private locate(time: number): (Place & { beat: number; per: number }) | null {
    if (!this.withBand) {
      this.from ??= time
      const beats = Math.max(0, (time - this.from) / this.length)
      return { section: -1, visit: 0, bar: Math.floor(beats / this.perBar) + 1, beat: beats % this.perBar, per: this.length }
    }
    const first = this.beats[0]
    if (!first || time < first.time - first.length / 2) return null
    let b = first
    for (const x of this.beats) if (x.time <= time + 0.001) b = x
    return { ...b.place, beat: b.beat + Math.max(0, Math.min(0.999, (time - b.time) / b.length)), per: b.length }
  }
  private scene(key: string, scene: HandScene): number {
    this.scenes.set(key, scene)
    return [...this.scenes.keys()].indexOf(key)
  }
  /** The scene as it stands now: its faders and dials are kept as they were left. */
  see(key: string, scene: HandScene): void {
    if (this.scenes.has(key)) this.scenes.set(key, scene)
  }

  /** A key goes down; call what is returned when its sound is let go. */
  note(time: number, midi: number, velocity: number, hand: 'low' | 'high' | undefined, key: string, scene: HandScene): ((time: number) => void) | null {
    const at = this.locate(time)
    if (!at || this.notes.length >= MOST_NOTES) return null
    const { per, ...place } = at
    const note: PartNote = { ...place, length: 0, midi, velocity, scene: this.scene(key, scene), ...(hand ? { hand } : {}) }
    this.notes.push(note)
    const entry = { note, start: time, at: null }
    this.open.add(entry)
    return (end) => {
      if (!this.open.delete(entry)) return
      note.length = Math.max(0.05, (end - time) / per)
    }
  }
  move(time: number, what: PartMove['what'], value: number, key: string, scene: HandScene): void {
    const at = this.locate(time)
    if (!at || (!this.withBand && !this.notes.length) || this.moves.length >= MOST_NOTES) return
    const { per: _, ...place } = at
    const last = this.moves.at(-1)
    // A wheel sends far more than can be heard.
    if (last && last.what === what && last.bar === place.bar && last.section === place.section && Math.abs(last.beat - place.beat) < 0.04) last.value = value
    else this.moves.push({ ...place, what, value, scene: this.scene(key, scene) })
  }
  end(time: number): { scenes: HandScene[]; bars: number } {
    for (const e of this.open) e.note.length = Math.max(0.05, (time - e.start) / this.length)
    const last = Math.max(1, ...this.notes.map((n) => (this.withBand ? n.bar : n.bar + Math.floor((n.beat + Math.min(n.length, this.perBar) - 0.3) / this.perBar))))
    return { scenes: [...this.scenes.values()], bars: last }
  }
}

/** One part sounding. */
class Playing {
  private book: PartBook
  private player: HandPlayer
  private ringing: { held: Held[]; until: number }[] = []
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private scene = -1
  private knob: number
  private shift = 0
  constructor(readonly part: HandPart, private out: PartOutput, ticks: () => TickSource) {
    this.book = new PartBook(part)
    this.knob = part.scenes[0].knob
    this.player = new HandPlayer(out, () => ({ length: 60 / part.bpm, perBar: part.perBar, compound: false }), ticks())
    out.tune({ bend: 0, mod: 0, pedal: 1, level: part.level })
    this.choose(0)
  }
  private key = (i: number): string => `part:${this.part.id}:${i}`
  private choose(i: number, knob?: number): void {
    const scene = this.part.scenes[i]
    if (i === this.scene && knob === undefined) return
    if (i !== this.scene) this.knob = scene.knob
    if (knob !== undefined) this.knob = knob
    this.scene = i
    const now = { ...scene, knob: this.knob }
    const levels = layerLevels(now)
    this.out.tune({ scene: this.key(i), knob: this.knob, layers: scene.layers.map((l, n) => setupOf(l, levels[n])) })
    this.player.need(scene.layers.some((l) => l && (l.pattern !== 'hold' || l.move !== 'still')))
  }
  level(level: number): void {
    this.out.tune({ level })
  }

  beat(b: HandBeat, place: Place, songBar: number, tonic: number | null): void {
    if (b.beat === 1) this.shift = partShift(this.part.tonic, tonic)
    this.player.bandBeat(b)
    const now = this.out.now()
    const until = b.time + b.length
    this.ringing = this.ringing.filter((r) => {
      if (r.until >= until) return true
      r.held.forEach((h) => h.release(Math.max(0, r.until - now)))
      return false
    })
    const { notes, moves } = this.book.beat(place, songBar, b.beat)
    const within = (beat: number): number => Math.max(0, b.time + Math.max(0, beat - (b.beat - 1)) * b.length - now)
    for (const m of moves) {
      const t = setTimeout(() => {
        this.timers.delete(t)
        if (m.what === 'knob') this.choose(m.scene, m.value)
        else this.out.tune({ [m.what]: m.value })
      }, within(m.beat) * 1000)
      this.timers.add(t)
    }
    for (const n of [...notes].sort((a, c) => a.beat - c.beat)) {
      this.choose(n.scene)
      const scene = this.part.scenes[n.scene]
      const delay = within(n.beat)
      const voices = soundsFor(scene, this.part.split + this.shift, n.midi + this.shift, n.hand).filter((v) => v.midi >= 12 && v.midi <= 120)
      const held = voices.map((v) => {
        const { pattern } = scene.layers[v.layer]!
        return pattern === 'hold' ? this.out.playHand(v.sound, v.midi, n.velocity, delay, v.layer, this.key(n.scene)) : this.player.add(v.layer, this.key(n.scene), v.sound, pattern, v.midi, n.velocity, delay)
      })
      const ends = now + delay + n.length * b.length
      if (ends < until) held.forEach((h) => h.release(Math.max(0, ends - now)))
      else this.ringing.push({ held, until: ends })
    }
  }
  /** The music has ended: what still rings goes at its own time, or at once. */
  end(at?: number): void {
    const now = this.out.now()
    for (const r of this.ringing) r.held.forEach((h) => h.release(at === undefined ? 0 : Math.max(0, Math.min(r.until, at + 4) - now)))
    this.ringing = []
    this.timers.forEach((t) => clearTimeout(t))
    this.timers.clear()
    this.player.bandBeat(null)
    this.player.dispose()
  }
}

export interface DeskState {
  parts: HandPart[]
  /** False until what was saved has been read. */
  ready: boolean
  recording: 'band' | 'alone' | null
  /** The part being heard back. */
  hearing: string | null
}

const NOTHING: DeskState = { parts: [], ready: false, recording: null, hearing: null }
/** Without the band, beats are placed this far ahead. */
const AHEAD = 0.12

export class PartDesk {
  private state = NOTHING
  private listeners = new Set<() => void>()
  private where = new Whereabouts()
  private recorder: Recorder | null = null
  private playing: Playing | null = null
  private alone: { ticks: TickSource; from: number; next: number; part: HandPart } | null = null
  private off: (() => void)[] = []
  private songNo = 0
  private startedBand = false
  private key: { for: string; tonic: number | null } = { for: '', tonic: null }

  constructor(private engine: PartEngine, private controller: PerformanceController, private shelf: Shelf, private ticks: () => TickSource = createTickSource) {
    this.off.push(controller.onClock((b) => this.beat(b)), controller.subscribe(() => this.follow()))
    void shelf.all().then((all) => {
      const parts = all.map(readPart).filter((p): p is HandPart => !!p).sort((a, b) => b.made.localeCompare(a.made))
      this.set({ parts: [...this.state.parts, ...parts], ready: true })
      this.follow()
    }, () => this.set({ ready: true }))
  }
  getState = (): DeskState => this.state
  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  private set(patch: Partial<DeskState>): void {
    this.state = { ...this.state, ...patch }
    for (const l of this.listeners) l()
  }

  /** The part the band has for a song. */
  givenFor(song: string): HandPart | null {
    return this.state.parts.find((p) => p.given && p.song === song) ?? null
  }
  /** The band's own keys rest while someone else has the part. */
  private follow(): void {
    const { songTitle } = this.controller.getState()
    const part = this.wanted(songTitle)
    this.controller.band.takeKeys(this.recorder?.withBand === true || !!part)
    // The grand is large: ready before the song reaches it.
    if (part && this.fetched !== part.id && part.scenes.some((s) => s.layers.some((l) => l?.sound === 'concert'))) {
      this.fetched = part.id
      void this.engine.prepareConcert()
    }
  }
  private fetched = ''
  private wanted(song: string): HandPart | null {
    if (this.recorder) return null
    const heard = this.state.parts.find((p) => p.id === this.state.hearing)
    return heard && !this.alone ? heard : this.givenFor(song)
  }

  /** The key the band is in, 0 = C, or null. */
  tonic(): number | null {
    const s = this.controller.getState()
    const { band } = this.controller
    const now = [s.songTitle, s.songNo, s.director?.shift ?? 0, band.settings.transpose, band.settings.vamp, s.sections.map((x) => x.chords ?? '').join('|')].join('~')
    if (now !== this.key.for) {
      const heard = detectKey(s.sections.flatMap((_, i) => band.chordsFor(s, i).flat()))
      this.key = { for: now, tonic: heard ? majorHome(heard) : null }
    }
    return this.key.tonic
  }

  private beat(b: HandBeat | null): void {
    if (!b) {
      this.where.reset()
      const stopped = this.controller.lastStop
      this.playing?.end(stopped ? undefined : this.engine.part.now())
      this.playing = null
      if (this.recorder?.withBand && this.recorder.notes.length) this.finish()
      else if (this.recorder?.withBand) this.drop()
      if (this.state.hearing && !this.alone) this.set({ hearing: null })
      return
    }
    if (b.countIn) return
    const s: LiveState = this.controller.getState()
    if (s.songNo !== this.songNo) {
      this.songNo = s.songNo
      this.where.reset()
    }
    const place = this.where.at(s.sectionIndex, s.barInSection)
    if (this.alone) this.hush()
    if (this.recorder?.withBand) this.recorder.beat(b, place)
    const part = this.wanted(s.songTitle)
    if (part?.id !== this.playing?.part.id) {
      this.playing?.end()
      this.playing = part ? new Playing(part, this.engine.part, this.ticks) : null
    }
    this.playing?.beat(b, place, s.bar, this.tonic())
  }

  /* ---------- recording ---------- */

  /** Starts recording. With the band, the band starts too unless it is already playing. */
  record(withBand: boolean): void {
    this.hush()
    this.playing?.end()
    this.playing = null
    const s = this.controller.getState()
    this.startedBand = withBand && s.transport === 'stopped'
    this.recorder = new Recorder(withBand, beatMs(s) / 1000, beatsPerBar(s.timeSignature), this.startedBand)
    this.set({ recording: withBand ? 'band' : 'alone' })
    this.follow()
    if (this.startedBand) this.controller.dispatch({ type: 'count-in' })
  }
  /** When a key pressed now is meant: with what is heard, which is a little behind the audio clock. */
  private when(delay: number): number {
    // Notes set for a beat are already on the clock.
    return this.engine.part.now() + delay - (delay > 0.04 ? 0 : this.engine.outputLatency)
  }
  note(midi: number, velocity: number, delay: number, hand: 'low' | 'high' | undefined, key: string, scene: HandScene): ((delay?: number) => void) | null {
    const end = this.recorder?.note(this.when(delay), midi, velocity, hand, key, scene)
    return end ? (delay = 0) => end(this.when(delay)) : null
  }
  move(what: PartMove['what'], value: number, key: string, scene: HandScene): void {
    this.recorder?.move(this.when(0), what, value, key, scene)
  }
  see(key: string, scene: HandScene): void {
    this.recorder?.see(key, scene)
  }
  private drop(): void {
    this.recorder = null
    this.set({ recording: null })
    this.follow()
  }
  /** Ends the recording and keeps it. Null when nothing was played. */
  finish(more: { split?: number; level?: number } = {}): HandPart | null {
    const r = this.recorder
    if (!r) return null
    const { scenes, bars } = r.end(this.when(0))
    this.recorder = null
    const s = this.controller.getState()
    if (this.startedBand && s.transport !== 'stopped') this.controller.dispatch({ type: 'stop' })
    this.startedBand = false
    this.split = more.split ?? this.split
    this.loud = more.level ?? this.loud
    if (!r.notes.length) {
      this.drop()
      return null
    }
    const song = s.songTitle
    const taken = new Set(this.state.parts.map((p) => p.name))
    let n = 1
    while (taken.has(`Take ${n}`)) n++
    const part: HandPart = {
      id: crypto.randomUUID(), name: `Take ${n}`, made: new Date().toISOString(), song, withBand: r.withBand, bars, perBar: r.perBar, bpm: Math.round(60 / r.length),
      tonic: r.withBand ? this.tonic() : null, split: this.split, level: this.loud, scenes, notes: r.notes, moves: r.moves, given: false
    }
    this.set({ recording: null, parts: [part, ...this.state.parts] })
    this.keep(part)
    this.follow()
    return part
  }
  /** As the studio has them, for a recording that ends with the song. */
  split = 60
  loud = 1

  /* ---------- hearing and giving ---------- */

  /** Plays a part back: with the band from the top of the song, or by itself. */
  async hear(id: string): Promise<void> {
    this.hush()
    const part = this.state.parts.find((p) => p.id === id)
    if (!part || this.recorder) return
    if (part.scenes.some((s) => s.layers.some((l) => l?.sound === 'concert'))) await this.engine.prepareConcert()
    this.set({ hearing: id })
    if (part.withBand) {
      this.follow()
      if (this.controller.getState().transport === 'stopped') this.controller.dispatch({ type: 'play' })
      return
    }
    await this.engine.ensureRunning()
    if (this.state.hearing !== id) return
    if (this.controller.getState().transport !== 'stopped') return this.set({ hearing: null })
    this.playing = new Playing(part, this.engine.part, this.ticks)
    const ticks = this.ticks()
    this.alone = { ticks, from: this.engine.part.now() + 0.08, next: 0, part }
    ticks.start(() => this.tick())
  }
  private tick(): void {
    const a = this.alone
    if (!a) return
    const length = 60 / a.part.bpm
    const now = this.engine.part.now()
    while (a.from + a.next * length < now + AHEAD) {
      if (a.next >= a.part.bars * a.part.perBar) {
        if (now < a.from + a.next * length) return
        return this.hush()
      }
      const bar = Math.floor(a.next / a.part.perBar) + 1
      this.playing?.beat({ time: a.from + a.next * length, length, bar, beat: (a.next % a.part.perBar) + 1, perBar: a.part.perBar, compound: false }, { section: -1, visit: 0, bar }, bar, null)
      a.next++
    }
  }
  /** Stops hearing a part. A band that was started to hear it stops too. */
  hush(): void {
    const { hearing } = this.state
    if (!hearing) return
    const alone = this.alone
    alone?.ticks.stop()
    alone?.ticks.close?.()
    this.alone = null
    this.playing?.end()
    this.playing = null
    this.set({ hearing: null })
    this.follow()
    if (alone) this.engine.idle()
    else if (this.controller.getState().transport !== 'stopped') this.controller.dispatch({ type: 'stop' })
  }

  /** One part for a song at most. */
  give(id: string, given: boolean): void {
    const part = this.state.parts.find((p) => p.id === id)
    if (!part) return
    // A part made alone can go with any song: it is given to the one on the stage.
    const song = part.withBand || !given ? part.song : this.controller.getState().songTitle
    this.edit((p) => (p.id === id ? { ...p, given, song } : given && p.given && p.song === song ? { ...p, given: false } : p))
  }
  change(id: string, patch: Partial<Pick<HandPart, 'name' | 'level'>>): void {
    this.edit((p) => (p.id === id ? { ...p, ...patch } : p))
    if (patch.level !== undefined && this.playing?.part.id === id) this.playing.level(patch.level)
  }
  private edit(one: (p: HandPart) => HandPart): void {
    const parts = this.state.parts.map(one)
    const changed = parts.filter((p, i) => p !== this.state.parts[i])
    this.set({ parts })
    changed.forEach((p) => this.keep(p))
    this.follow()
  }
  remove(id: string): void {
    if (this.state.hearing === id) this.hush()
    this.set({ parts: this.state.parts.filter((p) => p.id !== id) })
    void this.shelf.delete(id).catch(() => undefined)
    this.follow()
  }
  /** Set when a part could not be written, so the page can say so. */
  unsaved = false
  private keep(part: HandPart): void {
    this.shelf.set(part.id, part).then(() => { this.unsaved = false }, () => {
      this.unsaved = true
      this.set({})
    })
  }

  dispose(): void {
    this.alone?.ticks.stop()
    this.alone?.ticks.close?.()
    this.alone = null
    this.playing?.end()
    this.off.forEach((o) => o())
  }
}

export const secondsIn = (p: HandPart): number => (p.bars * p.perBar * 60) / p.bpm
