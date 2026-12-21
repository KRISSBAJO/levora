import { beatsInBar, type Groove, type PartId } from '@shared/groove'
import { beatMs } from '../live/stageLogic'
import { partHits, type Rand } from './grooveEngine'
import type { PerformanceOutput } from './performance'
import { BeatScheduler } from './scheduler'
import { createTickSource, type TickSource } from './timer'

export interface PreviewOptions {
  groove: Groove
  part: PartId
  bpm: number
  intensity: number
}

interface ScheduledBeat {
  time: number
  length: number
  /** Beat number inside the looped part, from 0. */
  beat: number
}

/**
 * Loops one part of a groove so it can be heard while it is edited.
 * Uses the same scheduler and the same hit generator as the live stage, so
 * what you hear here is what the band plays. Edits are picked up on the
 * next beat.
 */
export class PatternPreview {
  private scheduler: BeatScheduler
  private opts: PreviewOptions | null = null
  private beat = 0
  private recent: ScheduledBeat[] = []
  private listeners = new Set<() => void>()

  constructor(
    private readonly output: Pick<PerformanceOutput, 'now' | 'outputLatency' | 'ensureRunning' | 'idle' | 'trigger' | 'stopAll'>,
    ticks: TickSource = createTickSource(),
    public rand: Rand = Math.random
  ) {
    this.scheduler = new BeatScheduler({ now: () => output.now(), ticks, onBeat: (b) => this.onBeat(b.time, b.late) })
  }

  get playing(): boolean {
    return this.opts !== null
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = (): boolean => this.playing
  private emit(): void {
    for (const l of this.listeners) l()
  }

  async play(opts: PreviewOptions): Promise<void> {
    const wasPlaying = this.playing
    this.opts = opts
    if (wasPlaying) return
    this.beat = 0
    this.recent = []
    this.emit()
    await this.output.ensureRunning()
    if (this.opts) this.scheduler.start(this.output.now() + 0.06)
  }

  /** New groove, part, tempo or intensity: heard from the next beat. */
  update(opts: PreviewOptions): void {
    if (!this.opts) return
    if (opts.part !== this.opts.part || opts.groove.id !== this.opts.groove.id) this.beat = 0
    this.opts = opts
  }

  stop(): void {
    if (!this.opts) return
    this.opts = null
    this.scheduler.stop()
    this.output.stopAll(0.05)
    this.output.idle()
    this.recent = []
    this.emit()
  }

  /** The step under the playhead now (what is being heard), or null. */
  position(): { bar: number; step: number } | null {
    const o = this.opts
    if (!o) return null
    const heard = this.output.now() - this.output.outputLatency
    const b = [...this.recent].reverse().find((x) => x.time <= heard)
    if (!b) return null
    const perBar = beatsInBar(o.groove.timeSignature)
    const frac = Math.min(0.999, (heard - b.time) / b.length)
    return {
      bar: Math.floor(b.beat / perBar),
      step: (b.beat % perBar) * o.groove.stepsPerBeat + Math.floor(frac * o.groove.stepsPerBeat)
    }
  }

  private onBeat(time: number, late: boolean): number | null {
    const o = this.opts
    if (!o) return null
    const pattern = o.groove.parts[o.part]
    const perBar = beatsInBar(o.groove.timeSignature)
    const total = (pattern?.bars ?? 1) * perBar
    const beat = this.beat % total
    this.beat = beat + 1
    const length = beatMs({ bpm: o.bpm, timeSignature: o.groove.timeSignature }) / 1000
    if (!late) {
      for (const h of partHits(o.groove, o.part, Math.floor(beat / perBar), beat % perBar, o.intensity, this.rand)) {
        this.output.trigger(h.sound, time + h.at * length + (h.shift ?? 0), { velocity: h.velocity, bus: 'drums' })
      }
    }
    this.recent.push({ time, length, beat })
    if (this.recent.length > 8) this.recent.shift()
    return length
  }

  dispose(): void {
    this.stop()
    this.listeners.clear()
  }
}
