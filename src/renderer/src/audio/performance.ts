import type { TimeSignature } from '@shared/types'
import { beatMs, initialLiveState, liveReducer, type LiveAction, type LiveState } from '../live/stageLogic'
import { BandPlayer } from './bandPlayer'
import type { BassNoteSpec } from './bassVoice'
import type { KeysNoteSpec } from './keysVoice'
import type { OrganNoteSpec } from './organVoice'
import type { PercHitSpec } from './percVoice'
import { GroovePlayer, upcoming, type GrooveSource } from './grooveEngine'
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
  /** The virtual bass guitar (absent in tests that only need drums). */
  playBass?(note: BassNoteSpec, time: number): void
  /** The virtual keyboard. */
  playKeys?(note: KeysNoteSpec, time: number): void
  /** The virtual organ and its rotary speaker. */
  playOrgan?(note: OrganNoteSpec, time: number): void
  setRotary?(speed: 'slow' | 'fast' | 'off', time: number): void
  /** The virtual percussionist's hand drums. */
  playPerc?(hit: PercHitSpec, time: number): void
  /** Fades out one musician's sounds at once. */
  silence?(group: string): void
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
  /** The drummer. Its groove source and randomness can be replaced (tests, the groove library). */
  readonly groove = new GroovePlayer()
  /** The rest of the band, on the same clock as the drummer. */
  readonly band = new BandPlayer()
  private offReset: () => void
  readonly stats: PerformanceStats = { beats: 0, lateBeats: 0, startedAt: null }

  constructor(
    private readonly output: PerformanceOutput,
    init: { bpm: number; timeSignature: TimeSignature },
    ticks: TickSource = createTickSource()
  ) {
    this.state = initialLiveState(init)
    this.display = this.state
    this.band.onSilence = (m) => output.silence?.(m === 'percussion' ? 'hand' : m)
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

  /** Where grooves come from. A change is heard from the next downbeat. */
  setGrooveSource(source: GrooveSource): void {
    this.groove.source = source
  }

  setPlayIntro(on: boolean): void {
    this.groove.playIntro = on
  }

  /** Groove and part of the next bar, as the operator sees the state now. */
  upcoming(): ReturnType<typeof upcoming> {
    return upcoming(this.display, this.groove.source, this.groove.playIntro)
  }

  /** How the last performance stopped: the operator's Stop or Panic, or null (the song's own ending). */
  lastStop: 'stop' | 'panic' | null = null

  /* ---------- operator actions ---------- */

  private actionListeners = new Set<(action: LiveAction, by: 'operator' | 'ai') => void>()
  private by: 'operator' | 'ai' = 'operator'

  /** Every action that changed the stage, and who made it. */
  onAction(listener: (action: LiveAction, by: 'operator' | 'ai') => void): () => void {
    this.actionListeners.add(listener)
    return () => this.actionListeners.delete(listener)
  }

  /** The AI drummer's own changes go through here, so they are never mistaken for the operator's. */
  dispatchAsAi(action: LiveAction): void {
    this.by = 'ai'
    try {
      this.dispatch(action)
    } finally {
      this.by = 'operator'
    }
  }

  dispatch = (action: LiveAction): void => {
    const before = this.state
    this.state = liveReducer(this.state, action)
    if (this.state === before) return
    const by = this.by
    for (const l of this.actionListeners) l(action, by)

    switch (action.type) {
      case 'play':
      case 'count-in':
        if (before.transport === 'stopped') {
          this.lastStop = null
          this.start()
        }
        this.publish(this.state)
        return
      case 'stop':
        this.lastStop = 'stop'
        this.halt(false)
        this.publish(this.state)
        return
      case 'panic':
        this.lastStop = 'panic'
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
    this.groove.reset()
    this.band.reset()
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

    // Worked out even for a late beat, so the drummer keeps its place in the bar.
    const hits = this.groove.hitsForBeat(this.prevBeatState, state, { metronome: this.metronome })
    const now = this.groove.current
    const shown: LiveState = now
      ? { ...state, grooveName: now.groove.name, part: now.part }
      : state.transport === 'count-in'
        ? { ...state, part: null }
        : state
    this.state = shown
    if (late) {
      this.stats.lateBeats++
    } else {
      this.stats.beats++
      const length = beatMs(state) / 1000
      for (const hit of hits) {
        this.output.trigger(hit.sound, time + hit.at * length + (hit.shift ?? 0), { velocity: hit.velocity, bus: hit.bus })
      }
      if (this.output.playBass || this.output.playKeys || this.output.playOrgan || this.output.playPerc) {
        const drawbars = this.band.settings.organ.drawbars
        for (const n of this.band.notesForBeat(state, now)) {
          const at = time + n.at * length
          const duration = ('length' in n ? n.length : 0) * length
          if (n.instrument === 'bass') this.output.playBass?.({ midi: n.midi, duration, velocity: n.velocity, tone: n.tone, slideFrom: n.slideFrom }, at)
          else if (n.instrument === 'hand') this.output.playPerc?.({ sound: n.sound, velocity: n.velocity, pitch: n.pitch, bend: n.bend }, at)
          else if (n.instrument === 'keys') this.output.playKeys?.({ midi: n.midi, duration, velocity: n.velocity, voice: n.voice, swell: n.swell }, at)
          else if (n.instrument === 'organ') this.output.playOrgan?.({ midi: n.midi, duration, velocity: n.velocity, drawbars, swell: n.swell }, at)
        }
        const rotary = this.band.takeRotary()
        if (rotary) this.output.setRotary?.(rotary, time)
      }
    }
    this.prevBeatState = shown
    this.showAt(time, shown)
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
