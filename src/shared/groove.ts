/**
 * Groove model: what the virtual drummer plays.
 *
 * A groove is a set of parts for one time signature: an optional intro, a
 * main pattern with an optional second variation, a one-bar short fill
 * (groove, then a fill in the second half), an optional one-bar long fill
 * (fill all bar), and one-bar break and ending. Each part is a step grid: one row (track) per instrument, one
 * velocity per step (0 = silent).
 *
 * Intensity (1–5, from Build / Bring Down) shapes a groove three ways:
 * tracks have an intensity range (the ride only from 4, the rim only up to
 * 2), notes get louder, and at 4–5 the second variation takes over.
 */
import { INSTRUMENT_IDS, type InstrumentId } from './kit'
import { TIME_SIGNATURES, type TimeSignature } from './types'

export type Feel = 'worship' | 'praise'
export const FEELS: readonly Feel[] = ['worship', 'praise']

export type PartId = 'intro' | 'mainA' | 'mainB' | 'fill' | 'fillLong' | 'break' | 'ending'
export const PART_IDS: readonly PartId[] = ['intro', 'mainA', 'mainB', 'fill', 'fillLong', 'break', 'ending']
export const PART_LABEL: Record<PartId, string> = {
  intro: 'Intro',
  mainA: 'Main A',
  mainB: 'Main B',
  fill: 'Fill',
  fillLong: 'Long fill',
  break: 'Break',
  ending: 'Ending'
}

/* ---------- genres ---------- */

export const GENRES = [
  { id: 'contemporary', label: 'Contemporary worship', blurb: 'Soft, atmospheric and powerful worship' },
  { id: 'nigerian', label: 'Nigerian praise', blurb: 'Fast, moderate and indigenous praise' },
  { id: 'yoruba', label: 'Yoruba gospel', blurb: 'Juju-inspired praise and traditional rhythms' },
  { id: 'igbo', label: 'Igbo gospel', blurb: 'Highlife praise and traditional celebration' },
  { id: 'african', label: 'African gospel', blurb: 'Makossa, Afro-gospel and soukous' },
  { id: 'ghanaian', label: 'Ghanaian gospel', blurb: 'Highlife and traditional praise' },
  { id: 'southAfrican', label: 'South African gospel', blurb: 'Traditional gospel and contemporary praise' },
  { id: 'american', label: 'American gospel', blurb: 'Church drive, shuffle and shout' },
  { id: 'caribbean', label: 'Caribbean gospel', blurb: 'Reggae and calypso' },
  { id: 'hymns', label: 'Hymns', blurb: 'March, ballad and traditional' },
  { id: 'prophetic', label: 'Prophetic worship', blurb: 'Gentle builds and spontaneous worship' },
  { id: 'celebration', label: 'Celebration', blurb: 'Thanksgiving and victory praise' }
] as const
export type GenreId = (typeof GENRES)[number]['id']
export const GENRE_IDS: readonly GenreId[] = GENRES.map((g) => g.id)
export const GENRE_LABEL = Object.fromEntries(GENRES.map((g) => [g.id, g.label])) as Record<GenreId, string>
/** Parts a groove must have. The others may be missing. */
export const REQUIRED_PARTS: readonly PartId[] = ['mainA', 'fill', 'break', 'ending']
/** Parts that can be longer than one bar. */
export const MULTI_BAR_PARTS: readonly PartId[] = ['intro', 'mainA', 'mainB']
export const MAX_PART_BARS = 4

/** Grid resolutions, as steps per counted beat. */
export const STEPS_PER_BEAT = [1, 2, 3, 4, 6] as const
export type StepsPerBeat = (typeof STEPS_PER_BEAT)[number]

export interface Track {
  instrument: InstrumentId
  /** Plays only when intensity is inside [minIntensity, maxIntensity]. */
  minIntensity: number
  maxIntensity: number
  /** Velocity per step (0–1, 0 = off). Length = bars × steps per bar. */
  steps: number[]
}

export interface Pattern {
  bars: number
  tracks: Track[]
}

export interface Groove {
  id: string
  name: string
  timeSignature: TimeSignature
  feel: Feel
  genre: GenreId
  /** One line on where the groove comes from and when to use it. */
  description: string
  /** Suggested tempo. The stage keeps its own tempo. */
  bpm: number
  stepsPerBeat: StepsPerBeat
  /** 0 = straight, 0.5 = hard swing (off-beat steps delayed by half a step). */
  swing: number
  /** Random timing spread in milliseconds (0–30). */
  humanizeMs: number
  /** Random velocity spread (0–0.3). */
  humanizeVelocity: number
  parts: Partial<Record<PartId, Pattern>>
  updatedAt?: string
}

export const BUILT_IN_PREFIX = 'builtin:'
export const isBuiltInGroove = (g: Pick<Groove, 'id'> | string): boolean =>
  (typeof g === 'string' ? g : g.id).startsWith(BUILT_IN_PREFIX)

export function beatsInBar(sig: TimeSignature): number {
  return Number(sig.split('/')[0])
}
export const isCompound = (sig: TimeSignature): boolean => sig === '6/8' || sig === '12/8'
export function stepsPerBar(g: Pick<Groove, 'timeSignature' | 'stepsPerBeat'>): number {
  return beatsInBar(g.timeSignature) * g.stepsPerBeat
}

export function emptyPattern(g: Pick<Groove, 'timeSignature' | 'stepsPerBeat'>, bars = 1): Pattern {
  return { bars, tracks: [] }
}

export function newTrack(g: Pick<Groove, 'timeSignature' | 'stepsPerBeat'>, instrument: InstrumentId, bars = 1): Track {
  return { instrument, minIntensity: 1, maxIntensity: 5, steps: new Array(stepsPerBar(g) * bars).fill(0) }
}

/** A blank groove with every required part (empty). */
export function createGroove(id: string, name: string, timeSignature: TimeSignature, feel: Feel = 'worship'): Groove {
  const base: Groove = {
    id,
    name,
    timeSignature,
    feel,
    genre: 'contemporary',
    description: '',
    bpm: feel === 'praise' ? 112 : 72,
    stepsPerBeat: (isCompound(timeSignature) ? 2 : 4) as StepsPerBeat,
    swing: 0,
    humanizeMs: 6,
    humanizeVelocity: 0.06,
    parts: {}
  }
  for (const p of REQUIRED_PARTS) base.parts[p] = emptyPattern(base)
  return base
}

/** Changes a pattern's length, keeping the notes that still fit and repeating the last bar to fill new bars. */
export function resizePattern(g: Pick<Groove, 'timeSignature' | 'stepsPerBeat'>, p: Pattern, bars: number): Pattern {
  const per = stepsPerBar(g)
  return {
    bars,
    tracks: p.tracks.map((t) => ({
      ...t,
      steps: Array.from({ length: per * bars }, (_, i) => (i < t.steps.length ? t.steps[i] : t.steps[(p.bars - 1) * per + (i % per)] ?? 0))
    }))
  }
}

/** Every groove part, in order, that exists. */
export const presentParts = (g: Groove): PartId[] => PART_IDS.filter((p) => g.parts[p])

/* ---------- validation ---------- */

const clamp = (n: unknown, lo: number, hi: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback

/** Validates an untrusted groove (from disk, IPC or a file). Throws only if it has no id. */
export function sanitizeGroove(input: unknown): Groove {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (typeof src.id !== 'string' || src.id.length === 0 || src.id.length > 100) throw new Error('Groove has no id')
  const timeSignature = TIME_SIGNATURES.includes(src.timeSignature as TimeSignature) ? (src.timeSignature as TimeSignature) : '4/4'
  const stepsPerBeat = STEPS_PER_BEAT.includes(src.stepsPerBeat as StepsPerBeat)
    ? (src.stepsPerBeat as StepsPerBeat)
    : isCompound(timeSignature)
      ? 2
      : 4
  const g: Groove = {
    id: src.id,
    name: typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 80) : 'Untitled groove',
    timeSignature,
    feel: src.feel === 'praise' ? 'praise' : 'worship',
    genre: GENRE_IDS.includes(src.genre as GenreId) ? (src.genre as GenreId) : 'contemporary',
    description: typeof src.description === 'string' ? src.description.trim().slice(0, 240) : '',
    bpm: Math.round(clamp(src.bpm, 30, 260, 90)),
    stepsPerBeat,
    swing: clamp(src.swing, 0, 0.5, 0),
    humanizeMs: clamp(src.humanizeMs, 0, 30, 0),
    humanizeVelocity: clamp(src.humanizeVelocity, 0, 0.3, 0),
    parts: {},
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined
  }
  const per = stepsPerBar(g)
  const parts = (src.parts && typeof src.parts === 'object' ? src.parts : {}) as Record<string, unknown>
  for (const id of PART_IDS) {
    const raw = parts[id] as Record<string, unknown> | undefined
    if (!raw || typeof raw !== 'object') {
      if (REQUIRED_PARTS.includes(id)) g.parts[id] = emptyPattern(g)
      continue
    }
    const bars = MULTI_BAR_PARTS.includes(id) ? Math.round(clamp(raw.bars, 1, MAX_PART_BARS, 1)) : 1
    const tracks: Track[] = []
    for (const t of Array.isArray(raw.tracks) ? raw.tracks.slice(0, 32) : []) {
      if (!t || typeof t !== 'object') continue
      const tr = t as Record<string, unknown>
      if (!INSTRUMENT_IDS.includes(tr.instrument as InstrumentId)) continue
      const steps = Array.isArray(tr.steps) ? tr.steps : []
      const minIntensity = Math.round(clamp(tr.minIntensity, 1, 5, 1))
      tracks.push({
        instrument: tr.instrument as InstrumentId,
        minIntensity,
        maxIntensity: Math.max(minIntensity, Math.round(clamp(tr.maxIntensity, 1, 5, 5))),
        steps: Array.from({ length: per * bars }, (_, i) => Math.round(clamp(steps[i], 0, 1, 0) * 100) / 100)
      })
    }
    g.parts[id] = { bars, tracks }
  }
  return g
}

/* ---------- compact notation for built-in grooves ---------- */

/**
 * One character per step: '.' is a rest, '1'–'9' are velocity 0.1–0.9 and
 * 'X' is full velocity. Spaces are ignored, so bars can be grouped by eye.
 */
export function parseSteps(s: string): number[] {
  return [...s.replace(/\s/g, '')].map((c) => (c === 'X' ? 1 : c >= '1' && c <= '9' ? Number(c) / 10 : 0))
}

/** Writes steps back as notation (used by tests and for debugging). */
export function formatSteps(steps: number[]): string {
  return steps.map((v) => (v <= 0 ? '.' : v >= 0.95 ? 'X' : String(Math.max(1, Math.min(9, Math.round(v * 10)))))).join('')
}

/**
 * Moves every note to a new grid resolution, keeping each note as close to
 * its original time as the new grid allows (louder note wins a collision).
 */
export function regrid(g: Groove, stepsPerBeat: StepsPerBeat): Groove {
  if (stepsPerBeat === g.stepsPerBeat) return g
  const beats = beatsInBar(g.timeSignature)
  const parts: Groove['parts'] = {}
  for (const id of PART_IDS) {
    const p = g.parts[id]
    if (!p) continue
    const length = p.bars * beats * stepsPerBeat
    parts[id] = {
      bars: p.bars,
      tracks: p.tracks.map((t) => {
        const steps = new Array(length).fill(0)
        t.steps.forEach((v, i) => {
          if (!v) return
          const j = Math.round((i / g.stepsPerBeat) * stepsPerBeat)
          if (j < length) steps[j] = Math.max(steps[j], v)
        })
        return { ...t, steps }
      })
    }
  }
  return { ...g, stepsPerBeat, swing: stepsPerBeat % 2 === 0 ? g.swing : 0, parts }
}

/** A deep copy of a pattern, so edits to one part never change another. */
export const clonePattern = (p: Pattern): Pattern => ({ bars: p.bars, tracks: p.tracks.map((t) => ({ ...t, steps: [...t.steps] })) })
