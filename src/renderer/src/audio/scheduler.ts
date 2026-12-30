import type { TickSource } from './timer'

export interface BeatContext {
  /** Exact audio-clock time of this beat, in seconds. */
  time: number
  /** Beat number since start, from 0. */
  index: number
  /**
   * True when the scheduler fell behind (system stall) and this beat's time
   * has already passed. The musical state must still advance, but nothing
   * should sound: playing it late would be worse than skipping it.
   */
  late: boolean
}

export interface SchedulerOptions {
  /** Current audio-clock time, in seconds. */
  now(): number
  ticks: TickSource
  /**
   * Called once per beat, ahead of time. Returns this beat's length in
   * seconds (the gap to the next beat), or null to stop.
   */
  onBeat(beat: BeatContext): number | null
  /** How far ahead to schedule, seconds. */
  lookahead?: number
  /** How late a beat may be and still sound, seconds. */
  lateTolerance?: number
}

/**
 * Sample-accurate beat scheduler ("two clocks" pattern).
 *
 * A coarse timer wakes it; it then schedules every beat that falls inside
 * the lookahead window at its exact time on the audio clock. Beat times are
 * computed from an anchor (time = anchor + n × period), never by repeated
 * addition, so there is no drift however long the service runs. A tempo
 * change re-anchors at the beat where it takes effect.
 */
export class BeatScheduler {
  private running = false
  private anchorTime = 0
  private anchorIndex = 0
  private period = 0.5
  private index = 0
  /** Beats are booked at least this far, when a busy moment was announced. */
  private booked = 0
  private readonly lookahead: number
  private readonly lateTolerance: number
  readonly stats = { scheduled: 0, late: 0 }

  constructor(private readonly opts: SchedulerOptions) {
    this.lookahead = opts.lookahead ?? 0.2
    this.lateTolerance = opts.lateTolerance ?? 0.015
  }

  get isRunning(): boolean {
    return this.running
  }

  /** Time of the next beat not yet scheduled. */
  get nextBeatTime(): number {
    return this.anchorTime + (this.index - this.anchorIndex) * this.period
  }

  start(firstBeatTime: number): void {
    this.stop()
    this.running = true
    this.anchorTime = firstBeatTime
    this.anchorIndex = 0
    this.index = 0
    this.booked = 0
    this.opts.ticks.start(() => this.pump())
    this.pump()
  }

  stop(): void {
    if (!this.running) return
    this.running = false
    this.opts.ticks.stop()
  }

  /**
   * Moves the whole beat grid so the next beat lands at `time`. Used after the
   * audio device restarts and its clock starts again from zero.
   */
  rebase(time: number): void {
    this.anchorTime = time
    this.anchorIndex = this.index
    this.booked = 0
  }

  /** Schedules this many seconds now, because the next wake-up may come late. */
  bookAhead(seconds: number): void {
    if (!this.running) return
    this.booked = Math.max(this.booked, this.opts.now() + seconds)
    this.pump()
  }

  /** Schedules every beat inside the lookahead window. Public for tests. */
  pump(): void {
    if (!this.running) return
    const horizon = Math.max(this.booked, this.opts.now() + this.lookahead)
    // Bounded loop: one call can never hang the app, whatever the clock does.
    for (let guard = 0; guard < 10_000 && this.running; guard++) {
      const time = this.nextBeatTime
      if (time >= horizon) return
      const late = time < this.opts.now() - this.lateTolerance
      if (late) this.stats.late++
      else this.stats.scheduled++

      const length = this.opts.onBeat({ time, index: this.index, late })
      if (length === null || !(length > 0)) {
        this.stop()
        return
      }
      if (Math.abs(length - this.period) > 1e-12) {
        this.anchorTime = time
        this.anchorIndex = this.index
        this.period = length
      }
      this.index++
    }
  }
}
