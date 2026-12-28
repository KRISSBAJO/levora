/**
 * What the Keys Studio does by itself with keys that are held: patterns that
 * play the chord in time, and movement that shapes a sound in time.
 * Pure: everything is worked out from the place in the bar.
 */

export type PatternId = 'hold' | 'ripple' | 'fall' | 'wave' | 'roll' | 'pulse' | 'drive' | 'bounce' | 'highlife' | 'octaves' | 'sparkle'

interface Pattern {
  id: PatternId
  name: string
  /** Sixteenths of a 4/4 bar, then of a 6/8 bar. Anything but a dot plays. */
  four: string
  six: string
  /** How long each note is held, in sixteenths. */
  length: number
  /** Which of the held notes the nth hit in the bar plays. */
  pick(n: number, count: number): number[]
  octave?(n: number): number
  soft?: number
}

const all = (_: number, count: number): number[] => Array.from({ length: count }, (_, i) => i)
/** Looks random, but is the same every time. */
const scatter = (n: number): number => (n * 7 + ((n * n) >> 1) * 3) % 11

const EVERY = 'xxxxxxxxxxxxxxxx'
const EIGHTHS = 'x.x.x.x.x.x.x.x.'
export const PATTERNS: Pattern[] = [
  { id: 'hold', name: 'Just hold', four: '', six: '', length: 0, pick: () => [] },
  { id: 'roll', name: 'Rolling', four: EIGHTHS, six: EIGHTHS, length: 4, pick: (n, c) => [[0, c >> 1, c - 1, c >> 1][n % 4]] },
  { id: 'ripple', name: 'Ripple', four: EVERY, six: EVERY, length: 2, pick: (n, c) => [n % c] },
  { id: 'fall', name: 'Falling', four: EVERY, six: EVERY, length: 2, pick: (n, c) => [c - 1 - (n % c)] },
  { id: 'wave', name: 'Wave', four: EVERY, six: EVERY, length: 2, pick: (n, c) => { const turn = Math.max(1, 2 * c - 2), i = n % turn; return [i < c ? i : turn - i] } },
  { id: 'sparkle', name: 'Sparkle', four: 'x.xxx.xx.xxx.xx.', six: 'x.xx.xxx.xx.', length: 2, pick: (n, c) => [scatter(n) % c], octave: () => 1, soft: 0.8 },
  { id: 'pulse', name: 'Pulse', four: EIGHTHS, six: EIGHTHS, length: 1.6, pick: all },
  { id: 'drive', name: 'Drive', four: 'x..x..x.x..x..x.', six: 'x...x.x...x.', length: 1.8, pick: all },
  { id: 'bounce', name: 'Bounce', four: '..x...x...x...x.', six: '....x.....x.', length: 1, pick: all },
  { id: 'highlife', name: 'Highlife', four: 'x.xx.x.xx.xx.x.x', six: 'x.xxx.x.xxx.', length: 1.5, pick: (n, c) => [((n >> 1) + (n & 1) * 2) % c] },
  { id: 'octaves', name: 'Octaves', four: EIGHTHS, six: EIGHTHS, length: 1.6, pick: () => [0], octave: (n) => n % 2 }
]

export interface HeldKey {
  midi: number
  velocity: number
}
export interface PatternNote extends HeldKey {
  /** In sixteenths. */
  length: number
}

/**
 * What a pattern plays on one sixteenth of the bar. `compound` is 6/8 and
 * 12/8, where the bar is counted in eighths and falls into threes.
 */
export function patternNotes(id: PatternId, step: number, compound: boolean, held: HeldKey[]): PatternNote[] {
  const p = PATTERNS.find((x) => x.id === id)
  const mask = compound ? p?.six : p?.four
  if (!p || !mask || !held.length || step < 0) return []
  const plays = (s: number): boolean => mask[s % mask.length] !== '.'
  if (!plays(step)) return []
  const keys = [...new Map([...held].sort((a, b) => a.midi - b.midi || a.velocity - b.velocity).map((k) => [k.midi, k])).values()]
  let n = 0
  for (let s = 0; s < step; s++) if (plays(s)) n++
  const accent = step % (compound ? 6 : 4) === 0 ? 1 : step % 2 === 0 ? 0.88 : 0.76
  return p.pick(n, keys.length).map((i) => ({ midi: keys[i].midi + 12 * (p.octave?.(n) ?? 0), velocity: keys[i].velocity * accent * (p.soft ?? 1), length: p.length }))
}

export type MoveId = 'still' | 'breathe' | 'pulse' | 'chop' | 'open' | 'sway'
export const MOVES: { id: MoveId; name: string; about: string }[] = [
  { id: 'still', name: 'Still', about: 'No movement' },
  { id: 'breathe', name: 'Breathe', about: 'Swells and falls over two bars' },
  { id: 'pulse', name: 'Pump', about: 'Dips on every beat and comes back' },
  { id: 'chop', name: 'Chop', about: 'Cuts in and out on the half beats' },
  { id: 'open', name: 'Open', about: 'Opens from dark to bright through the bar' },
  { id: 'sway', name: 'Sway', about: 'Drifts from side to side' }
]

export interface MoveState {
  /** 0–1. */
  gain: number
  /** Brightness, 0–1. */
  open: number
  /** −1 left to 1 right. */
  pan: number
}
const round = (x: number): number => 0.5 - 0.5 * Math.cos(2 * Math.PI * x)

/** Where a movement has got to, `at` beats after the top of an odd-numbered bar. */
export function moveAt(id: MoveId, at: number, perBar: number, compound: boolean): MoveState {
  const out: MoveState = { gain: 1, open: 1, pan: 0 }
  const beat = compound ? 3 : 1
  // A hair over the line, so a beat's end belongs to the next beat.
  const through = (len: number): number => ((at + 1e-6) % len) / len
  if (id === 'breathe') out.gain = 0.3 + 0.7 * round(at / (2 * perBar))
  else if (id === 'pulse') out.gain = 0.22 + 0.78 * Math.min(1, through(beat) / 0.75) ** 1.4
  else if (id === 'chop') out.gain = through(compound ? 1 : 0.5) < 0.55 ? 1 : 0.05
  else if (id === 'open') out.open = round(at / perBar)
  else if (id === 'sway') out.pan = 0.8 * Math.sin((2 * Math.PI * at) / perBar)
  return out
}
