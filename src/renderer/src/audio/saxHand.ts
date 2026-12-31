/**
 * Levora's turn on the saxophone or the trumpet: plays one phrase, or a whole solo, on the
 * band's beats, or at the stage tempo by itself. Notes are placed on the audio
 * clock only a moment ahead, so it stops the instant it is asked to.
 */
import { phrase, soloBar, type FeelId, type Phrase, type PhraseId, type SaxStep, type WindId } from '@shared/band/sax'
import type { HandBeat } from './handRig'
import type { FreeTime } from './handPlayer'
import { createTickSource, type TickSource } from './timer'

const AHEAD = 0.07
export interface SaxAim { sax: WindId; tonic: number; feel: FeelId }
type Beat = HandBeat & { n: number }
export class SaxHand {
  private beats: Beat[] = []
  private count = 0
  private band = false
  private running = false
  private now_: { id: PhraseId; phrase: Phrase; from: number; next: number } | null = null
  private want: PhraseId | null = null
  private solo = false
  private bars = 0
  private turn = 0
  private last: number | null = null

  constructor(
    private now: () => number,
    private play: (s: SaxStep, delay: number, seconds: number) => void,
    private aim: () => SaxAim,
    private free: () => FreeTime,
    private changed: (id: PhraseId | null, solo: boolean) => void,
    private ticks: TickSource = createTickSource(),
    /** What a solo plays from a bar. */
    private plan: (bar: number) => PhraseId | null = (bar) => soloBar(aim().feel, bar, aim().sax)
  ) {}

  /** Plays one phrase, from the next beat; with nothing playing, at once. */
  ask(id: PhraseId): void {
    this.solo = false
    this.want = id
    this.now_ = null
    this.start()
    this.changed(id, false)
  }
  /** Goes on by itself until told to stop. */
  improvise(on: boolean): void {
    if (!on) return this.stop()
    this.want = null
    this.now_ = null
    this.solo = true
    this.bars = 0
    this.start()
    this.changed(null, true)
  }
  get busy(): boolean { return this.running }
  /** Puts one phrase into a solo that goes on after it, from the next beat. */
  cue(id: PhraseId): void {
    if (!this.solo) return this.ask(id)
    this.want = id
    this.now_ = null
  }
  stop(): void {
    const was = this.running
    this.want = null
    this.now_ = null
    this.solo = false
    if (!was) return
    this.running = false
    this.ticks.stop()
    this.changed(null, false)
  }
  private start(): void {
    if (this.running) return
    this.running = true
    if (!this.band) this.beats = []
    this.ticks.start(() => this.tick())
    this.tick()
  }
  /** A beat of the band, a little before it is heard; null when the band stops. */
  bandBeat(beat: HandBeat | null): void {
    if (!beat) { this.band = false; return }
    if (!this.band) this.beats = this.beats.filter((b) => b.time < beat.time - 0.01 && b.time > beat.time - 1)
    this.band = true
    this.beats.push({ ...beat, n: this.count++ })
    if (this.running) this.tick()
  }
  /** Public for tests. */
  tick(): void {
    const now = this.now()
    while (this.beats.length > 1 && this.beats[1].time <= now - 0.2) this.beats.shift()
    if (!this.band) {
      const { length, perBar, compound } = this.free()
      let last = this.beats.at(-1)
      if (last && last.time + last.length < now - 0.5) { this.beats = []; last = undefined; this.now_ = null }
      if (!last) this.beats.push((last = { time: now + 0.01, length, bar: 1, beat: 1, perBar, compound, n: this.count++ }))
      while (last.time + last.length < now + AHEAD + 0.05) {
        const over: boolean = last.beat >= perBar
        this.beats.push((last = { time: last.time + last.length, length, bar: last.bar + (over ? 1 : 0), beat: over ? 1 : last.beat + 1, perBar, compound, n: this.count++ }))
      }
    }
    if (!this.running) return
    const until = now + AHEAD
    for (const b of this.beats) {
      if (b.time > until) break
      const fresh = b.time > now - 0.03
      if (!this.now_ && fresh) {
        const id = this.want ?? (this.solo && b.beat === 1 ? this.plan(this.bars++) : null)
        this.want = null
        if (id) {
          this.now_ = { id, phrase: phrase(id, this.aim().feel, { ...this.aim(), turn: this.turn++, from: this.last, compound: b.compound }), from: b.n, next: 0 }
          if (this.solo) this.changed(id, true)
        }
      }
      const p = this.now_
      if (!p) continue
      while (p.next < p.phrase.steps.length) {
        const s = p.phrase.steps[p.next]
        const time = b.time + (s.at - (b.n - p.from)) * b.length
        // The band may still change its pace, so a step is timed from its own beat.
        if (Math.floor(s.at) > b.n - p.from || time > until) break
        p.next++
        this.last = s.midi
        if (time > now - 0.06) this.play(s, Math.max(0, time - now), s.len * b.length)
      }
      if (p.next >= p.phrase.steps.length && b.n - p.from + 1 >= p.phrase.beats - 0.02) {
        this.now_ = null
        if (!this.solo) { const end = Math.max(0, (p.from + p.phrase.beats - b.n) * b.length); if (b.time + end <= until + b.length) { this.stop(); return } }
      }
    }
  }
  dispose(): void {
    this.running = false
    this.ticks.stop()
    this.ticks.close?.()
  }
}
