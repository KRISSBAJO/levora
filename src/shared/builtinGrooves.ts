/**
 * Built-in grooves: the groove library (see grooveLibrary.ts) turned into
 * complete grooves. Each library entry gives the two main variations; the
 * intro, short fill, long fill, break and ending are made from them here, so
 * every groove has every part.
 *
 * Notation (see parseSteps): one character per step, '.' rest, '1'–'9'
 * velocity, 'X' full. Groups of characters are one counted beat.
 */
import type { InstrumentId } from './kit'
import type { TimeSignature } from './types'
import { GROOVE_LIBRARY } from './grooveLibrary'
import {
  BUILT_IN_PREFIX,
  beatsInBar,
  isCompound,
  parseSteps,
  stepsPerBar,
  type Feel,
  type GenreId,
  type Groove,
  type Pattern,
  type StepsPerBeat,
  type Track
} from './groove'

/** One track: instrument, notes, and the intensity range it plays in (default 1–5). */
export type Row = [InstrumentId, string, number?, number?]

const t = (g: GrooveBase, [instrument, notes, min = 1, max = 5]: Row, bars: number): Track => {
  const steps = parseSteps(notes)
  if (steps.length === 0 || steps.length % stepsPerBar(g) !== 0) {
    throw new Error(`Built-in groove row for ${instrument} has ${steps.length} steps; a bar has ${stepsPerBar(g)}`)
  }
  const need = stepsPerBar(g) * bars
  // A one-bar row in a longer pattern repeats.
  const full = Array.from({ length: need }, (_, i) => steps[i % steps.length] ?? 0)
  return { instrument, minIntensity: min, maxIntensity: max, steps: full }
}

type GrooveBase = Pick<Groove, 'timeSignature' | 'stepsPerBeat'>

const pattern = (g: GrooveBase, rows: Row[], bars = 1): Pattern => ({ bars, tracks: rows.map((r) => t(g, r, bars)) })

const CYMBALS: InstrumentId[] = ['hatClosed', 'hatOpen', 'hatPedal', 'ride']

/** Notes per "pulse": the counted beat in simple meters, the dotted beat (three eighths) in compound ones. */
const pulseSteps = (g: GrooveBase): number => (isCompound(g.timeSignature) ? 3 : 1) * g.stepsPerBeat

/** Intro: the cymbal part of the groove with a kick on one and a snare pickup into the groove. */
function makeIntro(g: GrooveBase, main: Pattern): Pattern {
  const per = stepsPerBar(g)
  const tracks: Track[] = main.tracks
    .filter((tr) => CYMBALS.includes(tr.instrument))
    .map((tr) => ({ ...tr, steps: tr.steps.slice(0, per) }))
  const kick = new Array(per).fill(0)
  kick[0] = 0.8
  const snare = new Array(per).fill(0)
  const pickup = pulseSteps(g)
  const every = isCompound(g.timeSignature) ? 2 : 1
  for (let i = per - pickup, n = 0; i < per; i += every, n++) snare[i] = Math.round(Math.min(1, 0.4 + n * (0.5 / (pickup / every))) * 100) / 100
  tracks.push({ instrument: 'kick', minIntensity: 1, maxIntensity: 5, steps: kick })
  tracks.push({ instrument: 'snare', minIntensity: 1, maxIntensity: 5, steps: snare })
  return { bars: 1, tracks }
}

/** Fill: the groove for the first half of the bar, then a run down the toms that gets louder. */
function makeFill(g: GrooveBase, main: Pattern): Pattern {
  const per = stepsPerBar(g)
  const runStart = Math.floor(beatsInBar(g.timeSignature) / 2) * g.stepsPerBeat
  const tracks: Track[] = main.tracks.map((tr) => ({
    ...tr,
    steps: tr.steps.slice(0, per).map((v, i) => (i < runStart ? v : 0))
  }))
  const voices: InstrumentId[] = ['snare', 'tomHigh', 'tomMid', 'tomFloor']
  const rows = Object.fromEntries(voices.map((v) => [v, new Array(per).fill(0)])) as Record<string, number[]>
  const kick = new Array(per).fill(0)
  // Sixteenths in simple meters, eighths in compound ones.
  const every = isCompound(g.timeSignature) && g.stepsPerBeat === 2 ? 2 : 1
  const runLength = per - runStart
  for (let i = runStart; i < per; i += every) {
    const progress = (i - runStart) / runLength
    rows[voices[Math.min(3, Math.floor(progress * 4))]][i] = Math.round((0.55 + progress * 0.4) * 100) / 100
  }
  for (let i = runStart; i < per; i += pulseSteps(g)) kick[i] = 0.6
  for (const v of voices) tracks.push({ instrument: v, minIntensity: 1, maxIntensity: 5, steps: rows[v] })
  tracks.push({ instrument: 'kick', minIntensity: 1, maxIntensity: 5, steps: kick })
  return { bars: 1, tracks }
}

/** Break: one big hit on one, then the band drops out (a "stop"). */
function makeBreak(g: GrooveBase): Pattern {
  const one = (v: string): string => v + '.'.repeat(stepsPerBar(g) - 1)
  return pattern(g, [
    ['crash', one('X')],
    ['kick', one('X')]
  ])
}

/** Ending: crash, kick and floor tom together on one, left to ring. */
function makeEnding(g: GrooveBase): Pattern {
  const one = (v: string): string => v + '.'.repeat(stepsPerBar(g) - 1)
  return pattern(g, [
    ['crash', one('X')],
    ['kick', one('X')],
    ['tomFloor', one('7')]
  ])
}

/** Long fill: the whole bar around the toms, getting louder, with the kick on every pulse. */
function makeLongFill(g: GrooveBase): Pattern {
  const per = stepsPerBar(g)
  const pulse = pulseSteps(g)
  const voices: InstrumentId[] = ['snare', 'tomHigh', 'tomMid', 'tomFloor']
  const rows = Object.fromEntries(voices.map((v) => [v, new Array(per).fill(0)])) as Record<string, number[]>
  const kick = new Array(per).fill(0)
  // Eighths in compound meters written in sixteenths, sixteenths in the last pulse to drive into the next bar.
  const sparse = isCompound(g.timeSignature) && g.stepsPerBeat === 2
  for (let i = 0; i < per; i++) {
    if (sparse && i % 2 === 1 && i < per - pulse) continue
    const progress = i / per
    const accent = i % g.stepsPerBeat === 0 ? 0.1 : 0
    rows[voices[Math.min(3, Math.floor(progress * 4))]][i] = Math.round(Math.min(1, 0.5 + progress * 0.35 + accent) * 100) / 100
  }
  for (let i = 0; i < per; i += pulse) kick[i] = 0.65
  return {
    bars: 1,
    tracks: [
      ...voices.map((v) => ({ instrument: v, minIntensity: 1, maxIntensity: 5, steps: rows[v] })),
      { instrument: 'kick' as InstrumentId, minIntensity: 1, maxIntensity: 5, steps: kick }
    ]
  }
}

/** A library entry: the main variations of one groove, and what it is. */
export interface GrooveSpec {
  /** Short stable name, part of the groove id. Never change one that has shipped. */
  key: string
  /** The default groove for its time signature and feel (keeps the original id). */
  slotDefault?: boolean
  name: string
  genre: GenreId
  timeSignature: TimeSignature
  feel: Feel
  bpm: number
  stepsPerBeat: StepsPerBeat
  description: string
  swing?: number
  mainABars?: number
  mainA: Row[]
  mainB: Row[]
}

export const builtInGrooveId = (sig: TimeSignature, feel: Feel): string => `${BUILT_IN_PREFIX}${sig.replace('/', '-')}-${feel}`

export function grooveFromSpec(spec: GrooveSpec): Groove {
  const base: GrooveBase = { timeSignature: spec.timeSignature, stepsPerBeat: spec.stepsPerBeat }
  const a = pattern(base, spec.mainA, spec.mainABars ?? 1)
  return {
    id: spec.slotDefault ? builtInGrooveId(spec.timeSignature, spec.feel) : `${BUILT_IN_PREFIX}${spec.key}`,
    name: spec.name,
    timeSignature: spec.timeSignature,
    feel: spec.feel,
    genre: spec.genre,
    description: spec.description,
    bpm: spec.bpm,
    stepsPerBeat: spec.stepsPerBeat,
    swing: spec.swing ?? 0,
    humanizeMs: 6,
    humanizeVelocity: 0.06,
    parts: {
      intro: makeIntro(base, a),
      mainA: a,
      mainB: pattern(base, spec.mainB),
      fill: makeFill(base, a),
      fillLong: makeLongFill(base),
      break: makeBreak(base),
      ending: makeEnding(base)
    }
  }
}

/** Every built-in groove, made fresh (callers may change their copy). */
export function builtInGrooves(): Groove[] {
  return GROOVE_LIBRARY.map(grooveFromSpec)
}
