import type { TimeSignature } from '@shared/types'
import { beatMs, initialLiveState, liveReducer, type LiveAction, type LiveState } from '../live/stageLogic'
import { hitsForBeat } from './groove'
import { BeatScheduler } from './scheduler'
import type { DrumSound } from './synthKit'
import { createTickSource, type TickSource } from './timer'

/** What the controller needs from the audio engine; a fake in tests. */
export interface PerformanceOutput {
  now(): number
  readonly outputLatency: number
  ensureRunning(): Promise<void>
  idle(): void
  trigger(sound: DrumSound, time: number, opts: { velocity: number; bus: 'drums' | 'click' }): void
  stopAll(fadeSeconds?: number): void
  panic(): void
  onReset(listener: (now: number) => void): () => void
}

export interface PerformanceStats {
  beats: number
  lateBeats: number
  startedAt: number | null
}

/** State the operator changes that should show immediately, not on the next beat. */
const INSTANT_KEYS = [
  'nextFeel',
  'queuedEvent',
  'targetIntensity',
  'repeat',
  'locked',
  'bpm',
  'countInBars',
  'taps'
] as const satisfies readonly (keyof LiveState)[]

/** How long after Play the first beat sounds: enough to schedule it cleanly. */
const START_DELAY = 0.06

/**
 * Runs a performance: owns the musical state, drives the beat scheduler and
 * tells the engine what to play.
 *
 * There are two copies of the state:
 * - `state` is authoritative and runs slightly ahead, because each beat is
 *   worked out when it is scheduled (up to the lookahead before it sounds).
 * - `display` is what the screen shows. It is updated when each beat is
 *   actually heard, so the beat counter matches the sound, while operator
 *   actions (queueing a fill, locking) show at once.
 *
 * The controller lives for the whole app session, so changing screens never
 * interrupts the music.
 */
export class PerformanceController {
  private state: LiveState
  private display: LiveState
  private listeners = new Set<() => void>()
  private pending = new Set<ReturnType<typeof setTimeout>>()
  private scheduler: BeatScheduler
  private firstBeat = true
  private prevBeatState: LiveState | null = null
  private startToken = 0
  private metronome = false
  private offReset: () => void
  readonly stats: PerformanceStats = { beats: 0, lateBeats: 0, startedAt: null }

  constructor(
    private readonly output: PerformanceOutput,
    init: { bpm: number; timeSignature: TimeSignature },
    ticks: TickSource = createTickSource()
  ) {
    this.state = initialLiveState(init)
    this.display = this.state
    this.scheduler = new BeatScheduler({
      now: () => output.now(),
      ticks,
      onBeat: (beat) => this.onBeat(beat.time, beat.late)
    })
    // The device was rebuilt and its clock restarted: keep the music going from here.
    this.offReset = output.onReset((now) => {
      if (this.scheduler.isRunning) this.scheduler.rebase(now + START_DELAY)
    })
  }

  /* ---------- store interface (useSyncExternalStore) ---------- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): LiveState => this.display

  /** Authoritative state (ahead of the display by up to the lookahead). */
  getState(): LiveState {
    return this.state
  }

  private publish(next: LiveState): void {
    this.display = next
    for (const l of this.listeners) l()
  }

  setMetronome(on: boolean): void {
    this.metronome = on
  }

  /* ---------- operator actions ---------- */

  dispatch = (action: LiveAction): void => {
    const before = this.state
    this.state = liveReducer(this.state, action)
    if (this.state === before) return

    switch (action.type) {
      case 'play':
      case 'count-in':
        if (before.transport === 'stopped') this.start()
        this.publish(this.state)
        return
      case 'stop':
        this.halt(false)
        this.publish(this.state)
        return
      case 'panic':
        this.halt(true)
        this.publish(this.state)
        return
      default: {
        const instant: Partial<LiveState> = {}
        for (const k of INSTANT_KEYS) (instant as Record<string, unknown>)[k] = this.state[k]
        // Choosing a feel while stopped changes it outright.
        if (this.state.transport === 'stopped') this.publish(this.state)
        else this.publish({ ...this.display, ...instant })
      }
    }
  }

  private start(): void {
    const token = ++this.startToken
    this.firstBeat = true
    this.prevBeatState = null
    this.stats.startedAt = Date.now()
    void this.output.ensureRunning().then(() => {
      // Stopped again while the device was starting.
      if (token !== this.startToken || this.state.transport === 'stopped') return
      this.scheduler.start(this.output.now() + START_DELAY)
    })
  }

  private halt(panic: boolean): void {
    this.startToken++
    this.scheduler.stop()
    for (const t of this.pending) clearTimeout(t)
    this.pending.clear()
    if (panic) this.output.panic()
    else this.output.stopAll()
    this.output.idle()
    this.stats.startedAt = null
  }

  /* ---------- the beat ---------- */

  private onBeat(time: number, late: boolean): number | null {
    if (this.firstBeat) {
      this.firstBeat = false
    } else {
      this.state = liveReducer(this.state, { type: 'tick' })
    }
    const state = this.state

    if (state.transport === 'stopped') {
      // The ending has finished. Let the last crash ring; just stop scheduling.
      this.showAt(time, state)
      this.output.idle()
      this.stats.startedAt = null
      return null
    }

    if (late) {
      this.stats.lateBeats++
    } else {
      this.stats.beats++
      const length = beatMs(state) / 1000
      for (const hit of hitsForBeat(this.prevBeatState, state, { metronome: this.metronome })) {
        this.output.trigger(hit.sound, time + hit.at * length, { velocity: hit.velocity, bus: hit.bus })
      }
    }
    this.prevBeatState = state
    this.showAt(time, state)
    return beatMs(state) / 1000
  }

  /** Shows `state` when the beat at `time` reaches the speakers. */
  private showAt(time: number, state: LiveState): void {
    const delayMs = (time + this.output.outputLatency - this.output.now()) * 1000
    const apply = (): void => {
      // Keep anything the operator changed after this beat was scheduled.
      const instant: Partial<LiveState> = {}
      for (const k of INSTANT_KEYS) (instant as Record<string, unknown>)[k] = this.state[k]
      this.publish(state.transport === 'stopped' ? this.state : { ...state, ...instant })
    }
    if (delayMs <= 1) return apply()
    const t = setTimeout(() => {
      this.pending.delete(t)
      apply()
    }, delayMs)
    this.pending.add(t)
  }

  dispose(): void {
    this.halt(false)
    this.offReset()
    this.listeners.clear()
  }
}
