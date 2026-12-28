/**
 * The drummer: turns the stage state and a groove into hits, one beat at a
 * time, ahead of the audio clock.
 *
 * Rules a real drummer follows, and so does this:
 * - Grooves and parts only change on "one" (automatic bar sync). An edited
 *   or newly chosen groove is picked up on the next downbeat, never mid-bar.
 * - A new part starts from its own first bar, so phrases line up.
 * - After a fill, a break or the intro, the next bar opens with a crash.
 * - Intensity picks the variation (Main B at 4–5), mutes tracks outside
 *   their range and scales velocity.
 */
import { beatsInBar, type Groove, type PartId } from '@shared/groove'
import { builtInGrooveId, builtInGrooves } from '@shared/builtinGrooves'
import type { TimeSignature } from '@shared/types'
import { liveReducer, type Feel, type LiveState } from '../live/stageLogic'
import type { DrumSound } from './synthKit'
import type { SmartHumanizer } from './humanize'

export interface Hit {
  sound: DrumSound
  /** Position inside the beat, in beats (0 ≤ at < 1, plus swing). */
  at: number
  /** 0–1. */
  velocity: number
  bus: 'drums' | 'click'
  /** Extra timing offset in seconds (humanization), may be negative. */
  shift?: number
}

export type Rand = () => number
export type GrooveSource = (sig: TimeSignature, feel: Feel) => Groove

/** Loudness multiplier for intensity 1–5. */
export const intensityGain = (intensity: number): number => 0.7 + 0.075 * intensity

const BUILT_INS = new Map(builtInGrooves().map((g) => [g.id, g]))
export const builtInSource: GrooveSource = (sig, feel) => BUILT_INS.get(builtInGrooveId(sig, feel))!

/**
 * The hits of one beat of one part.
 * `patternBar` counts bars since the part started; `beatIndex` is 0-based.
 */
export function partHits(
  g: Groove,
  part: PartId,
  patternBar: number,
  beatIndex: number,
  intensity: number,
  rand: Rand = Math.random,
  /** Leave timing and velocity exact (a musical humanizer is applied afterwards). */
  exact = false
): Hit[] {
  const pattern = g.parts[part]
  if (!pattern) return []
  const spb = g.stepsPerBeat
  const per = beatsInBar(g.timeSignature) * spb
  const bar = ((patternBar % pattern.bars) + pattern.bars) % pattern.bars
  const gain = intensityGain(intensity)
  const swingable = spb % 2 === 0
  const out: Hit[] = []
  for (const track of pattern.tracks) {
    if (intensity < track.minIntensity || intensity > track.maxIntensity) continue
    for (let s = 0; s < spb; s++) {
      const v = track.steps[bar * per + beatIndex * spb + s]
      if (!v) continue
      const at = (s + (swingable && s % 2 === 1 ? g.swing : 0)) / spb
      const jitter = g.humanizeVelocity && !exact ? (rand() * 2 - 1) * g.humanizeVelocity : 0
      // Leave headroom for the bass and keyboards in full-band arrangements.
      const trim = !g.fullBand ? 1 : g.description?.startsWith('Christmas / ') ? .38 : track.instrument === 'kick' ? .78 : track.instrument === 'snare' ? .91 : .96
      const hit: Hit = { sound: track.instrument, at, velocity: clamp01((v * gain + jitter) * trim), bus: 'drums' }
      if (g.humanizeMs && !exact) hit.shift = ((rand() * 2 - 1) * g.humanizeMs) / 1000
      out.push(hit)
    }
  }
  return out
}

/** Which part plays in the bar `state` is on. */
export function choosePart(g: Groove, state: LiveState, playIntro: boolean): PartId {
  if (state.activeEvent === 'fillLong' && !g.parts.fillLong?.tracks.length) return 'fill'
  if (state.activeEvent && g.parts[state.activeEvent]) return state.activeEvent
  const intro = g.parts.intro
  // A song that follows straight on is already under way: no drummer's intro.
  if (playIntro && !state.songNo && state.sectionIndex === 0 && intro && intro.tracks.length > 0 && state.bar <= intro.bars) return 'intro'
  if (state.intensity >= 4 && g.parts.mainB && g.parts.mainB.tracks.length > 0) return 'mainB'
  return 'mainA'
}

/**
 * The state of the next bar the band will play: after the count-in or Play
 * when stopped, otherwise the next downbeat with everything queued applied.
 * Null when the song ends before then.
 */
export function nextBarState(state: LiveState): LiveState | null {
  if (state.transport === 'stopped' || state.transport === 'count-in') {
    const start = state.transport === 'stopped' ? liveReducer({ ...state, locked: false }, { type: 'play' }) : state
    return { ...start, transport: 'playing', bar: 1, beat: 1, activeEvent: state.queuedEvent, feel: state.nextFeel ?? state.feel }
  }
  let s = state
  for (let i = 0; i < 32; i++) {
    s = liveReducer({ ...s, locked: false }, { type: 'tick' })
    if (s.transport !== 'playing') return null
    if (s.beat === 1) return s
  }
  return null
}

/** What the drummer will play in the next bar: groove and part, or null if the song ends. */
export function upcoming(state: LiveState, source: GrooveSource, playIntro: boolean): { groove: Groove; part: PartId } | null {
  const next = nextBarState(state)
  if (!next) return null
  const groove = source(next.timeSignature, next.feel)
  return { groove, part: choosePart(groove, next, playIntro) }
}

/** Follows the performance bar by bar and says what to play on each beat. */
export class GroovePlayer {
  /** Set to play with musical humanization instead of the groove's random spread. */
  humanizer: SmartHumanizer | null = null
  private groove: Groove | null = null
  private part: PartId | null = null
  private startBar = 1
  playIntro = true

  constructor(
    public source: GrooveSource = builtInSource,
    public rand: Rand = Math.random
  ) {}

  reset(): void {
    this.groove = null
    this.part = null
    this.humanizer?.reset()
  }

  /** Groove and part of the bar most recently scheduled. */
  get current(): { groove: Groove; part: PartId; startBar: number } | null {
    return this.groove && this.part ? { groove: this.groove, part: this.part, startBar: this.startBar } : null
  }

  hitsForBeat(prev: LiveState | null, state: LiveState, opts: { metronome: boolean }): Hit[] {
    const hits: Hit[] = []
    const perBar = beatsInBar(state.timeSignature)

    if (state.transport === 'count-in') {
      const total = state.countInBars * perBar
      const countBeat = ((total - state.countInLeft) % perBar) + 1
      hits.push(click(countBeat === 1))
      return hits
    }
    if (state.transport !== 'playing') return hits
    if (opts.metronome) hits.push(click(state.beat === 1))

    let crashIn = false
    if (state.beat === 1 || !this.groove || !this.part) {
      const prevPart = this.part
      const next = this.source(state.timeSignature, state.feel)
      const part = choosePart(next, state, this.playIntro)
      if (!this.groove || next.id !== this.groove.id || part !== this.part || next.timeSignature !== this.groove.timeSignature) {
        this.startBar = state.bar
      }
      this.groove = next
      this.part = part
      crashIn =
        prev?.transport === 'playing' &&
        (prevPart === 'fill' || prevPart === 'fillLong' || prevPart === 'break' || prevPart === 'intro') &&
        part !== 'fill' &&
        part !== 'fillLong' &&
        part !== 'break' &&
        part !== 'ending'
    }

    let drums = partHits(this.groove, this.part!, state.bar - this.startBar, state.beat - 1, state.intensity, this.rand, !!this.humanizer)
    if (this.humanizer && (this.groove.humanizeMs > 0 || this.groove.humanizeVelocity > 0)) {
      drums = this.humanizer.apply(drums, { feel: state.feel, intensity: state.intensity, beatIndex: state.beat - 1, beatsPerBar: perBar })
    }
    if (crashIn && !this.groove.id.startsWith('builtin:preset-') && !this.groove.description?.startsWith('Christmas / ') && !drums.some((h) => h.sound.startsWith('crash') && h.at === 0)) {
      // A crash on "one" takes the place of the hi-hat or ride under it.
      const kept = drums.filter((h) => !(h.at === 0 && (h.sound.startsWith('hat') || h.sound === 'ride')))
      hits.push({ sound: 'crash', at: 0, velocity: 0.9, bus: 'drums' })
      if (!kept.some((h) => h.sound === 'kick' && h.at === 0)) hits.push({ sound: 'kick', at: 0, velocity: 0.9, bus: 'drums' })
      hits.push(...kept)
      return hits
    }
    hits.push(...drums)
    return hits
  }
}

function click(accent: boolean): Hit {
  return { sound: accent ? 'clickAccent' : 'click', at: 0, velocity: accent ? 1 : 0.75, bus: 'click' }
}

const clamp01 = (n: number): number => Math.max(0.02, Math.min(1, Math.round(n * 1000) / 1000))
