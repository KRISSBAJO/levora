/**
 * The strumming hand: plays a rhythm over whatever chord is held, on the
 * band's beats, or at the stage tempo by itself. Strokes are placed on the
 * audio clock a moment ahead, so a change of chord is heard from the next one.
 */
import { beatOf, stroke, type Pluck, type RhythmId, type Shape } from '@shared/band/guitar'
import type { HandBeat } from './handRig'
import type { FreeTime } from './handPlayer'
import { createTickSource, type TickSource } from './timer'

const AHEAD = 0.07
export class GuitarHand {
  private shape: Shape | null = null
  /** The chord before, for strokes that fall before the change. */
  private before: { shape: Shape | null; until: number } | null = null
  private rhythm: RhythmId = 'free'
  private beats: HandBeat[] = []
  private band = false
  private running = false
  private done = -Infinity

  constructor(private now: () => number, private play: (p: Pluck, delay: number, shape: Shape) => void, private free: () => FreeTime, private ticks: TickSource = createTickSource()) {}

  /** The chord now held, or null to rest. Without the band, the first chord starts the bar. `from` sets the change on a beat still to come. */
  hold(shape: Shape | null, rhythm: RhythmId, from = 0): void {
    this.before = from > this.now() ? { shape: this.shape, until: from - 0.01 } : null
    this.shape = shape
    this.rhythm = rhythm
    const on = shape !== null && rhythm !== 'free'
    if (on && !this.running) {
      this.running = true
      this.done = this.now() - 0.03
      if (!this.band) this.beats = []
      this.ticks.start(() => this.tick())
      this.tick()
    } else if (!on && this.running) {
      this.running = false
      this.ticks.stop()
    }
  }
  /** A beat of the band, a little before it is heard; null when the band stops. */
  bandBeat(beat: HandBeat | null): void {
    if (!beat) { this.band = false; return }
    if (!this.band) this.beats = this.beats.filter((b) => b.time < beat.time - 0.01 && b.time > beat.time - 1)
    this.band = true
    this.beats.push(beat)
    if (this.running) this.tick()
  }
  /** Public for tests. */
  tick(): void {
    const now = this.now()
    while (this.beats.length > 1 && this.beats[1].time <= now - 0.2) this.beats.shift()
    if (!this.band) {
      const { length, perBar, compound } = this.free()
      let last = this.beats.at(-1)
      // After a pause, or the computer asleep, begin again from now.
      if (last && last.time + last.length < now - 0.5) { this.beats = []; last = undefined }
      if (!last) this.beats.push((last = { time: now, length, bar: 1, beat: 1, perBar, compound }))
      while (last.time + last.length < now + AHEAD + 0.05) {
        const over: boolean = last.beat >= perBar
        this.beats.push((last = { time: last.time + last.length, length, bar: last.bar + (over ? 1 : 0), beat: over ? 1 : last.beat + 1, perBar, compound }))
      }
    }
    if (!this.running || !this.shape) return
    const until = now + AHEAD
    for (const b of this.beats) {
      for (const { at, sign } of beatOf(this.rhythm, b.beat, b.compound)) {
        const time = b.time + at * b.length
        if (time <= this.done || time > until || time < now - 0.05) continue
        const loud = at === 0 && b.beat === 1 ? 1.08 : 0.94 + Math.random() * 0.1
        const shape = this.before && time < this.before.until ? this.before.shape : this.shape
        if (shape) for (const p of stroke(sign, shape, loud)) this.play(p, Math.max(0, time - now) + p.after, shape)
      }
    }
    this.done = Math.max(this.done, until)
  }
  dispose(): void {
    this.running = false
    this.ticks.stop()
    this.ticks.close?.()
  }
}
