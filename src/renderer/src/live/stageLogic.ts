/**
 * Live Stage performance logic: a pure reducer, so every rule about what
 * happens when is testable without audio or React.
 *
 * Musical rules:
 * - Changes (feel, fill, break, ending, intensity) land on the next downbeat,
 *   the way a real drummer waits for "one".
 * - Stop and Panic act immediately and are never blocked by the performance lock.
 * - Panic also clears everything queued: nothing can play after it.
 */
import { MAX_TEMPO, MIN_TEMPO, TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import type { PartId } from '@shared/groove'

export type Feel = 'worship' | 'praise'
export type Transport = 'stopped' | 'count-in' | 'playing'
export type BarEvent = 'fill' | 'fillLong' | 'break' | 'ending'

export interface Section {
  name: string
  bars: number
}

export interface LiveState {
  transport: Transport
  bpm: number
  timeSignature: TimeSignature
  /** 1-based position. bar counts from the top of the song. */
  bar: number
  beat: number
  barInSection: number
  sectionIndex: number
  sections: Section[]
  countInBars: 1 | 2
  /** Beats left in the count-in. */
  countInLeft: number
  feel: Feel
  /** Feel waiting for the next downbeat. */
  nextFeel: Feel | null
  intensity: number
  /** Build / Bring Down move one step per bar towards this. */
  targetIntensity: number
  /** One-bar event waiting for the next downbeat. */
  queuedEvent: BarEvent | null
  /** One-bar event playing in the current bar. */
  activeEvent: BarEvent | null
  /** Hold the current section instead of moving on. */
  repeat: boolean
  locked: boolean
  /** Tap tempo timestamps, ms. */
  taps: number[]
  /** Groove and part playing in this bar (set by the performance, for display). */
  grooveName: string
  part: PartId | null
}

export const MIN_INTENSITY = 1
export const MAX_INTENSITY = 5

export const DEMO_SECTIONS: Section[] = [
  { name: 'Intro', bars: 4 },
  { name: 'Verse', bars: 8 },
  { name: 'Chorus', bars: 8 },
  { name: 'Verse', bars: 8 },
  { name: 'Chorus', bars: 8 },
  { name: 'Bridge', bars: 8 },
  { name: 'Chorus', bars: 8 },
  { name: 'Outro', bars: 4 }
]

export function beatsPerBar(sig: TimeSignature): number {
  return Number(sig.split('/')[0])
}

/** Beat length in ms. Compound meters (6/8, 12/8) count eighth notes, tempo is the dotted-quarter pulse. */
export function beatMs(state: Pick<LiveState, 'bpm' | 'timeSignature'>): number {
  const compound = state.timeSignature === '6/8' || state.timeSignature === '12/8'
  return compound ? 60000 / state.bpm / 3 : 60000 / state.bpm
}

export function initialLiveState(opts: { bpm: number; timeSignature: TimeSignature; sections?: Section[] }): LiveState {
  return {
    transport: 'stopped',
    bpm: opts.bpm,
    timeSignature: opts.timeSignature,
    bar: 1,
    beat: 1,
    barInSection: 1,
    sectionIndex: 0,
    sections: opts.sections ?? DEMO_SECTIONS,
    countInBars: 1,
    countInLeft: 0,
    feel: 'worship',
    nextFeel: null,
    intensity: 2,
    targetIntensity: 2,
    queuedEvent: null,
    activeEvent: null,
    repeat: false,
    locked: false,
    taps: [],
    grooveName: '',
    part: null
  }
}

export type LiveAction =
  | { type: 'play' }
  | { type: 'count-in' }
  | { type: 'stop' }
  | { type: 'panic' }
  | { type: 'tick' }
  | { type: 'feel'; feel: Feel }
  | { type: 'event'; event: BarEvent }
  | { type: 'build' }
  | { type: 'bring-down' }
  | { type: 'repeat' }
  | { type: 'set-count-in-bars'; bars: 1 | 2 }
  | { type: 'tap'; at: number }
  | { type: 'set-bpm'; bpm: number }
  | { type: 'jump-section'; index: number }
  | { type: 'lock'; locked: boolean }
  | { type: 'set-time-signature'; timeSignature: TimeSignature }

/** Actions the performance lock never blocks. */
const ALWAYS_ALLOWED = new Set<LiveAction['type']>(['stop', 'panic', 'tick', 'lock'])

const clampBpm = (n: number): number => Math.round(Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, n)))
const clampIntensity = (n: number): number => Math.min(MAX_INTENSITY, Math.max(MIN_INTENSITY, n))

function atTop(state: LiveState): LiveState {
  return { ...state, bar: 1, beat: 1, barInSection: 1, sectionIndex: 0, countInLeft: 0 }
}

export function liveReducer(state: LiveState, action: LiveAction): LiveState {
  if (state.locked && !ALWAYS_ALLOWED.has(action.type)) return state

  switch (action.type) {
    case 'play':
      if (state.transport !== 'stopped') return state
      return { ...atTop(state), transport: 'playing', activeEvent: null }

    case 'count-in':
      if (state.transport !== 'stopped') return state
      return { ...atTop(state), transport: 'count-in', countInLeft: state.countInBars * beatsPerBar(state.timeSignature) }

    case 'stop':
      return { ...atTop(state), transport: 'stopped', queuedEvent: null, activeEvent: null, nextFeel: null }

    case 'panic':
      return {
        ...atTop(state),
        transport: 'stopped',
        queuedEvent: null,
        activeEvent: null,
        nextFeel: null,
        repeat: false,
        targetIntensity: state.intensity
      }

    case 'tick':
      return tick(state)

    case 'feel':
      if (state.transport === 'stopped') return { ...state, feel: action.feel, nextFeel: null }
      if (action.feel === state.feel) return { ...state, nextFeel: null }
      return { ...state, nextFeel: action.feel }

    case 'event':
      if (state.transport === 'stopped') return state
      // Fill, pressed again, becomes a long fill; a third press cancels it.
      if (action.event === 'fill' && state.queuedEvent === 'fill') return { ...state, queuedEvent: 'fillLong' }
      if (action.event === 'fill' && state.queuedEvent === 'fillLong') return { ...state, queuedEvent: null }
      // Pressing any other queued event again cancels it.
      return { ...state, queuedEvent: state.queuedEvent === action.event ? null : action.event }

    case 'build':
      return { ...state, targetIntensity: clampIntensity(state.targetIntensity + 1) }

    case 'bring-down':
      return { ...state, targetIntensity: clampIntensity(state.targetIntensity - 1) }

    case 'repeat':
      return { ...state, repeat: !state.repeat }

    case 'set-count-in-bars':
      return { ...state, countInBars: action.bars }

    case 'set-bpm':
      return { ...state, bpm: clampBpm(action.bpm) }

    case 'jump-section':
      if (action.index < 0 || action.index >= state.sections.length) return state
      return { ...state, sectionIndex: action.index, barInSection: 1 }

    case 'lock':
      return { ...state, locked: action.locked }

    case 'set-time-signature':
      // Changing meter mid-song would throw the band; only while stopped.
      if (state.transport !== 'stopped' || !TIME_SIGNATURES.includes(action.timeSignature)) return state
      if (state.timeSignature === action.timeSignature) return state
      return { ...state, timeSignature: action.timeSignature }

    case 'tap': {
      const recent = state.taps.filter((t) => action.at - t < 2000).slice(-3)
      const taps = [...recent, action.at]
      if (taps.length < 2) return { ...state, taps }
      const gaps = taps.slice(1).map((t, i) => t - taps[i])
      const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length
      return { ...state, taps, bpm: clampBpm(60000 / avg) }
    }
  }
}

function tick(state: LiveState): LiveState {
  if (state.transport === 'count-in') {
    const left = state.countInLeft - 1
    if (left > 0) return { ...state, countInLeft: left, beat: state.beat + 1 }
    return { ...atTop(state), transport: 'playing' }
  }
  if (state.transport !== 'playing') return state

  const perBar = beatsPerBar(state.timeSignature)
  if (state.beat < perBar) return { ...state, beat: state.beat + 1 }

  // Downbeat of a new bar: the moment queued changes take effect.
  if (state.activeEvent === 'ending') {
    return { ...atTop(state), transport: 'stopped', activeEvent: null, queuedEvent: null, nextFeel: null, part: null }
  }

  let { sectionIndex, barInSection } = state
  const section = state.sections[sectionIndex]
  if (barInSection < section.bars) {
    barInSection += 1
  } else {
    barInSection = 1
    if (!state.repeat) sectionIndex = Math.min(sectionIndex + 1, state.sections.length - 1)
  }

  const intensity =
    state.intensity < state.targetIntensity
      ? state.intensity + 1
      : state.intensity > state.targetIntensity
        ? state.intensity - 1
        : state.intensity

  return {
    ...state,
    bar: state.bar + 1,
    beat: 1,
    sectionIndex,
    barInSection,
    feel: state.nextFeel ?? state.feel,
    nextFeel: null,
    intensity,
    activeEvent: state.queuedEvent,
    queuedEvent: null
  }
}

/** Plain-language line describing what will happen next, for the operator. */
export function describeNext(state: LiveState): string {
  if (state.transport === 'stopped') return 'Ready. Press Play or Count In.'
  if (state.transport === 'count-in') return `Counting in… ${state.countInLeft} to go`
  const parts: string[] = []
  if (state.queuedEvent) parts.push(EVENT_LABEL[state.queuedEvent])
  if (state.nextFeel) parts.push(`switch to ${state.nextFeel === 'praise' ? 'Praise' : 'Worship'}`)
  if (state.targetIntensity !== state.intensity) {
    parts.push(`${state.targetIntensity > state.intensity ? 'build' : 'bring down'} to ${state.targetIntensity}`)
  }
  if (parts.length) return `Next bar: ${parts.join(', ')}`
  const section = state.sections[state.sectionIndex]
  const left = section.bars - state.barInSection + 1
  if (state.repeat) return `Holding ${section.name}: repeats until you release Repeat`
  const next = state.sections[state.sectionIndex + 1]
  return next ? `${next.name} in ${left} ${left === 1 ? 'bar' : 'bars'}` : `Last section: ${left} ${left === 1 ? 'bar' : 'bars'} left`
}

export const EVENT_LABEL: Record<BarEvent, string> = { fill: 'Fill', fillLong: 'Long fill', break: 'Break', ending: 'Ending' }
