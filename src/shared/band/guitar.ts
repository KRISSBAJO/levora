/**
 * The Guitar Studio's music: chord shapes as a guitarist would hold them, the
 * capo, strumming patterns, and the sounds with their pedals. Pure data and
 * rules; the audio and the picture are elsewhere.
 */
import type { Chord } from './harmony'

export type GuitarId = 'electric' | 'steel' | 'nylon'
export const GUITARS: { id: GuitarId; name: string }[] = [
  { id: 'electric', name: 'Electric' },
  { id: 'steel', name: 'Acoustic' },
  { id: 'nylon', name: 'Nylon' }
]
/** The open strings, lowest first. */
export const OPEN = [40, 45, 50, 55, 59, 64] as const
export const TOP_FRET = 19
export const MOST_CAPO = 7

/* ---------- chord shapes ---------- */

/** A fret for each string, lowest first, counted from the capo; null is not played. */
export type Shape = (number | null)[]

/** Shapes every guitarist learns first, by root and kind. */
const FIRST: Record<string, string> = {
  '0/0,4,7': 'x32010', '2/0,4,7': 'xx0232', '4/0,4,7': '022100', '7/0,4,7': '320003', '9/0,4,7': 'x02220',
  '2/0,3,7': 'xx0231', '4/0,3,7': '022000', '9/0,3,7': 'x02210',
  '0/0,4,7,10': 'x32310', '2/0,4,7,10': 'xx0212', '4/0,4,7,10': '020100', '7/0,4,7,10': '320001', '9/0,4,7,10': 'x02020', '11/0,4,7,10': 'x21202',
  '2/0,3,7,10': 'xx0211', '4/0,3,7,10': '022030', '9/0,3,7,10': 'x02010',
  '0/0,4,7,11': 'x32000', '2/0,4,7,11': 'xx0222', '5/0,4,7,11': 'xx3210', '7/0,4,7,11': '320002', '9/0,4,7,11': 'x02120',
  '2/0,5,7': 'xx0233', '4/0,5,7': '022200', '9/0,5,7': 'x02230', '2/0,2,7': 'xx0230', '9/0,2,7': 'x02200'
}
/** Shapes that move along the neck with a finger lying across it: from the sixth string, and from the fifth. */
const MOVED: Record<string, [string, string]> = {
  '0,4,7': ['022100', 'x02220'], '0,3,7': ['022000', 'x02210'], '0,4,7,10': ['020100', 'x02020'], '0,3,7,10': ['020000', 'x02010'],
  '0,4,7,11': ['021100', 'x02120'], '0,5,7': ['022200', 'x02230'], '0,2,7': ['', 'x02200']
}
const written = (s: string, up = 0): Shape => [...s].map((c) => (c === 'x' ? null : Number(c) + up))
function learned(root: number, kind: string): Shape | null {
  if (FIRST[`${root}/${kind}`]) return written(FIRST[`${root}/${kind}`])
  const [six, five] = MOVED[kind] ?? ['', '']
  const bySix = (root - 4 + 12) % 12 || 12
  const byFive = (root - 9 + 12) % 12 || 12
  if (six && bySix <= byFive) return written(six, bySix)
  return five ? written(five, byFive) : null
}
const shapes = new Map<string, Shape>()
/** The easiest full-sounding way to hold a chord: open strings low on the neck where it has them, a barre where it has not. */
export function shapeFor(chord: Chord, capo = 0): Shape {
  const root = (chord.root - capo + 24) % 12
  const bass = (chord.bass - capo + 24) % 12
  const key = `${root}/${bass}/${chord.intervals.join()}`
  const known = shapes.get(key)
  if (known) return known
  const taught = bass === root ? learned(root, chord.intervals.join()) : null
  if (taught) {
    shapes.set(key, taught)
    return taught
  }
  const tones = new Set(chord.intervals.map((i) => (root + i) % 12))
  // The fifth may be left out of a chord that has more to say.
  const must = chord.intervals.filter((i) => i !== 7 || chord.intervals.length < 3).map((i) => (root + i) % 12)
  const third = chord.intervals.includes(4) ? (root + 4) % 12 : chord.intervals.includes(3) ? (root + 3) % 12 : -1
  let best: Shape = [null, null, null, null, null, null]
  let least = Infinity
  const pick: Shape = []
  const judge = (): void => {
    const played = pick.flatMap((f, s) => (f === null ? [] : [{ s, f, pc: (OPEN[s] + f) % 12 }]))
    if (played.length < 4 || played[0].pc !== bass) return
    const heard = played.map((p) => p.pc)
    if (must.some((t) => !heard.includes(t))) return
    const down = played.filter((p) => p.f > 0).map((p) => p.f)
    const low = down.length ? Math.min(...down) : 0
    const span = down.length ? Math.max(...down) - low : 0
    const atLow = down.filter((f) => f === low).length
    // One finger lies across the strings only when none of them has to ring open.
    const barre = atLow > 1 && down.length === played.length
    const fingers = barre ? down.length - atLow + 1 : down.length
    if (fingers > 4) return
    const inside = played.at(-1)!.s - played[0].s + 1 - played.length
    const cost = span * 1.1 + (low > 0 ? (low - 1) * 0.9 : 0) + (6 - played.length) * 1.5 + inside * 6 + (played.at(-1)!.s < 5 ? 1 : 0) + fingers * 0.35 + (barre ? 1.6 : 0) +
      (down.some((f) => f > 3) ? 2 * played.filter((p) => p.f === 0).length : 0) + Math.max(0, heard.filter((h) => h === third).length - 1) * 0.9 + (chord.intervals.includes(7) && !heard.includes((root + 7) % 12) ? 1.5 : 0) + (heard.at(-1) === root ? -0.35 : 0)
    if (cost < least - 1e-9) { least = cost; best = [...pick] }
  }
  for (let at = 1; at <= 9; at++) {
    const walk = (s: number): void => {
      if (s === 6) return judge()
      const options: (number | null)[] = [null]
      for (const f of [0, at, at + 1, at + 2, at + 3]) {
        const pc = (OPEN[s] + f) % 12
        if (tones.has(pc) || pc === bass) options.push(f)
      }
      for (const f of options) { pick[s] = f; walk(s + 1) }
    }
    walk(0)
  }
  shapes.set(key, best)
  return best
}
/** The notes a shape sounds, by string. */
export const notesOf = (shape: Shape, capo = 0): (number | null)[] => shape.map((f, s) => (f === null ? null : OPEN[s] + capo + f))

/** Where to put the capo so the usual chords of a key are the easy open ones: they are held as in G, C, D, A or E. */
export function easyCapo(tonic: number): number {
  const cost: Record<number, number> = { 7: 0, 0: 0.6, 2: 1, 9: 1.2, 4: 1.6 }
  let best = 0
  let least = Infinity
  for (let capo = 0; capo <= MOST_CAPO; capo++) {
    const as = cost[(tonic - capo + 12) % 12]
    if (as !== undefined && as + capo * 0.7 < least) { least = as + capo * 0.7; best = capo }
  }
  return best
}
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
/** The notes that are safe to solo on: five of the seven, so none can clash. */
export const SAFE = [0, 2, 4, 7, 9]
export const inKey = (midi: number, tonic: number): boolean => MAJOR.includes((midi - tonic + 120) % 12)
/** The solo row: safe notes going up from about the middle of the neck. */
export function soloNotes(tonic: number, count = 10): number[] {
  const notes: number[] = []
  for (let m = 55; notes.length < count; m++) if (SAFE.includes((m - tonic + 120) % 12)) notes.push(m)
  return notes
}
/** The string and fret to play a note on: near where the hand already is, on a string that is free. */
export function placeFor(midi: number, capo: number, busy: ReadonlySet<number>, near = 3): { string: number; fret: number } | null {
  let best: { string: number; fret: number } | null = null
  let least = Infinity
  for (let s = 0; s < 6; s++) {
    const fret = midi - OPEN[s]
    if (fret < capo || fret > TOP_FRET) continue
    const cost = Math.abs(fret - capo - near) + (busy.has(s) ? 40 : 0)
    if (cost < least) { least = cost; best = { string: s, fret } }
  }
  return best
}

/* ---------- strumming ---------- */

export type RhythmId = 'free' | 'ring' | 'worship' | 'picking' | 'highlife' | 'praise' | 'island' | 'funk' | 'drive'
/**
 * A beat is four sixteenths; the beats of a list follow one another through the
 * bar. In 6/8 and 12/8 each sign is one eighth.
 * D U strums, d u lighter ones, B the bass string, A the other bass string,
 * 1 2 3 single strings from the top, P bass and top together, X a muted
 * scratch, M a palm-muted chug.
 */
export const RHYTHMS: { id: RhythmId; name: string; beats: string[]; six: string }[] = [
  { id: 'free', name: 'My own', beats: [], six: '' },
  { id: 'ring', name: 'Let it ring', beats: ['D...', '....', '....', '....'], six: 'D.....' },
  { id: 'worship', name: 'Worship', beats: ['D...', 'd.u.', '..U.', 'd.u.'], six: 'D.ud.u' },
  { id: 'picking', name: 'Finger picking', beats: ['B.3.', '2.1.', 'A.3.', '2.1.'], six: 'B32123' },
  { id: 'highlife', name: 'Highlife', beats: ['P.21', '.2.1', 'A.21', '.213'], six: 'P212A1' },
  { id: 'praise', name: 'Fast praise', beats: ['D.du', 'X.du', 'd.dU', 'X.du'], six: 'DudUdu' },
  { id: 'island', name: 'Island', beats: ['..D.', '..D.', '..D.', '..Du'], six: '.dU.dU' },
  { id: 'funk', name: 'Funk', beats: ['D.xU', 'xxUx', 'xUxd', 'Dxux'], six: 'DxuXdu' },
  { id: 'drive', name: 'Rock', beats: ['M.M.', 'M.M.', 'M.M.', 'M.D.'], six: 'MMMMMD' }
]
export interface Pluck {
  string: number
  /** Seconds after the stroke. */
  after: number
  velocity: number
  /** 0 rings, 1 is palm-muted, 2 is only a scratch. */
  mute: 0 | 1 | 2
}
/** What one sign of a pattern does to a chord being held. */
export function stroke(sign: string, shape: Shape, hard = 1): Pluck[] {
  const on = shape.flatMap((f, s) => (f === null ? [] : [s]))
  if (!on.length || sign === '.') return []
  const one = (string: number | undefined, velocity: number, after = 0): Pluck[] => (string === undefined ? [] : [{ string, after, velocity: velocity * hard, mute: 0 }])
  const across = (strings: number[], velocity: number, gap: number, mute: 0 | 1 | 2): Pluck[] =>
    // The pick lands hardest first, and a quiet stroke is a slower one.
    strings.map((string, i) => ({ string, after: i * gap, velocity: velocity * hard * (1 - i * 0.035), mute }))
  switch (sign) {
    case 'D': return across(on, 0.84, 0.0085, 0)
    case 'd': return across(on, 0.58, 0.011, 0)
    // Going up, the hand catches the thin strings and leaves the bass alone.
    case 'U': return across([...on].reverse().slice(0, 4), 0.72, 0.008, 0)
    case 'u': return across([...on].reverse().slice(0, 4), 0.48, 0.0095, 0)
    case 'X': case 'x': return across([1, 2, 3, 4, 5], sign === 'X' ? 0.7 : 0.42, 0.005, 2)
    case 'M': return across(on.slice(0, 3), 0.78, 0.006, 1)
    case 'B': return one(on[0], 0.74)
    case 'A': return one(on[1], 0.66)
    case 'P': return [...one(on[0], 0.76), ...one(on.at(-1), 0.64, 0.004)]
    default: return one(on.at(-Number(sign)), sign === '1' ? 0.62 : 0.54)
  }
}
/** The signs of one beat, with where in the beat each falls (0–1). */
export function beatOf(id: RhythmId, beat: number, compound: boolean): { at: number; sign: string }[] {
  const r = RHYTHMS.find((x) => x.id === id)!
  if (!r.beats.length) return []
  const signs = compound ? r.six[(beat - 1) % 6] : r.beats[(beat - 1) % r.beats.length]
  return [...signs].flatMap((sign, i) => (sign === '.' ? [] : [{ at: i / signs.length, sign }]))
}

/* ---------- sounds and pedals ---------- */

export const PEDALS = [
  { id: 'drive', name: 'Drive', color: '#ff7a2f' },
  { id: 'chorus', name: 'Chorus', color: '#46b7ff' },
  { id: 'tremolo', name: 'Tremolo', color: '#49d39a' },
  { id: 'echo', name: 'Echo', color: '#b48bff' },
  { id: 'reverb', name: 'Reverb', color: '#ffc861' }
] as const
export type PedalId = (typeof PEDALS)[number]['id']
export interface Pedal { on: boolean; amount: number }
export interface GuitarSetup {
  guitar: GuitarId
  pedals: Record<PedalId, Pedal>
  /** 0 round and dark, 1 bright. */
  tone: number
  /** How hard the amplifier is pushed, 0–1. */
  gain: number
  /** Electric only: 0 by the neck, 1 both, 2 by the bridge. */
  pickup: 0 | 1 | 2
  /** Notes fade in, as with a volume pedal. */
  swell: boolean
}
export interface GuitarSound { id: string; name: string; tint: string; setup: GuitarSetup }
const set = (guitar: GuitarId, tone: number, gain: number, pickup: 0 | 1 | 2, on: Partial<Record<PedalId, number>>, swell = false): GuitarSetup => ({
  guitar, tone, gain, pickup, swell,
  pedals: Object.fromEntries(PEDALS.map((p) => [p.id, { on: on[p.id] !== undefined, amount: on[p.id] ?? 0.4 }])) as Record<PedalId, Pedal>
})
export const SOUNDS: GuitarSound[] = [
  { id: 'clean', name: 'Clean', tint: '#ffb85c', setup: set('electric', 0.55, 0.2, 1, { reverb: 0.35 }) },
  { id: 'highlife', name: 'Highlife', tint: '#5fe0b0', setup: set('electric', 0.78, 0.14, 2, { chorus: 0.35, echo: 0.2, reverb: 0.25 }) },
  { id: 'chime', name: 'Worship lead', tint: '#7fb4ff', setup: set('electric', 0.64, 0.42, 1, { drive: 0.28, echo: 0.5, reverb: 0.5 }) },
  { id: 'ambient', name: 'Ambient', tint: '#b79bff', setup: set('electric', 0.5, 0.2, 0, { chorus: 0.4, echo: 0.62, reverb: 0.85 }, true) },
  { id: 'funk', name: 'Funk', tint: '#ffe07a', setup: set('electric', 0.7, 0.12, 2, { reverb: 0.12 }) },
  { id: 'lead', name: 'Solo', tint: '#ff7a55', setup: set('electric', 0.56, 0.62, 2, { drive: 0.72, echo: 0.34, reverb: 0.32 }) },
  { id: 'natural', name: 'Natural', tint: '#ffcf8f', setup: set('steel', 0.55, 0, 1, { reverb: 0.25 }) },
  { id: 'strum', name: 'Bright strum', tint: '#ffe3b0', setup: set('steel', 0.82, 0, 1, { reverb: 0.32 }) },
  { id: 'wide', name: 'Wide', tint: '#8fd0ff', setup: set('steel', 0.6, 0, 1, { chorus: 0.45, echo: 0.22, reverb: 0.55 }) },
  { id: 'spanish', name: 'Natural', tint: '#ffb070', setup: set('nylon', 0.58, 0, 1, { reverb: 0.32 }) },
  { id: 'prayer', name: 'Prayer', tint: '#ffd6a6', setup: set('nylon', 0.4, 0, 1, { reverb: 0.7, echo: 0.2 }) },
  { id: 'dream', name: 'Dream', tint: '#c7a8ff', setup: set('nylon', 0.62, 0, 1, { chorus: 0.4, echo: 0.42, reverb: 0.8 }) }
]
export interface GuitarPanel {
  /** The sound last chosen for each guitar, and what has been turned since. */
  sound: string
  setup: GuitarSetup
  level: number
  tonic: number | null
  capo: number
  rhythm: RhythmId
  ring: boolean
  /** Shows the notes of the key along the neck. */
  guide: boolean
}
export const freshPanel = (): GuitarPanel => ({ sound: 'clean', setup: structuredClone(SOUNDS[0].setup), level: 1, tonic: null, capo: 0, rhythm: 'free', ring: true, guide: false })
const num = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or)
/** What was kept from last time, with anything unreadable put right. */
export function readPanel(saved: unknown): GuitarPanel {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<GuitarPanel>
  const sound = SOUNDS.find((x) => x.id === s.sound) ?? SOUNDS[0]
  const was = (s.setup && typeof s.setup === 'object' ? s.setup : {}) as Partial<GuitarSetup>
  const pedals = structuredClone(sound.setup.pedals)
  for (const p of PEDALS) {
    const x = was.pedals?.[p.id]
    if (x) pedals[p.id] = { on: x.on === true, amount: num(x.amount, 0, 1, pedals[p.id].amount) }
  }
  return {
    sound: sound.id,
    setup: { guitar: sound.setup.guitar, pedals, tone: num(was.tone, 0, 1, sound.setup.tone), gain: num(was.gain, 0, 1, sound.setup.gain), pickup: Math.round(num(was.pickup, 0, 2, sound.setup.pickup)) as 0 | 1 | 2, swell: typeof was.swell === 'boolean' ? was.swell : sound.setup.swell },
    level: num(s.level, 0, 1.5, 1),
    tonic: s.tonic === null || s.tonic === undefined ? null : Math.round(num(s.tonic, 0, 11, 0)),
    capo: Math.round(num(s.capo, 0, MOST_CAPO, 0)),
    rhythm: RHYTHMS.some((r) => r.id === s.rhythm) ? s.rhythm! : 'free',
    ring: s.ring !== false,
    guide: s.guide === true
  }
}
