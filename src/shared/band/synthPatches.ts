/**
 * Levora's own synth sounds, as numbers for the engine in synth.worklet.js.
 * All of them were made for Levora; none is taken from another instrument.
 */
export type SynthId = 'ballad' | 'bright' | 'crystal' | 'air' | 'analog' | 'fanfare' | 'velvet' | 'glide' | 'pulse'

/** One sine. It is heard, or bends the sine it goes `to`. */
export interface Sine {
  /** Times the note's own pitch. */
  ratio: number
  cents?: number
  /** Loudness if heard, or how far it bends the other. */
  level: number
  to?: number
  /** −1 left, 1 right. */
  pan: number
  /** How much more it bends when played hard, 0–1. */
  hard?: number
  /** Bends itself a little. */
  back?: number
  /** Seconds to come up, to die away, the level it stays at, and seconds to go. */
  a: number
  d: number
  s?: number
  r: number
}
export interface Wave {
  wave: 'saw' | 'pulse' | 'sine'
  octave?: number
  cents?: number
  level: number
  pan: number
}
interface Walk { a: number; d: number; s: number; r: number }
interface Common {
  /** Beside the other sounds. */
  level: number
  /** One note at a time, sliding from key to key. */
  mono?: boolean
  /** Where the glide dial starts, 0–1. */
  glide?: number
  /** How far apart its notes are tuned, cents. */
  drift?: number
  /** Nothing below this, Hz. */
  low?: number
  /** Two moving copies, 0–1. */
  chorus?: number
  vibrato?: { cents: number; rate: number; after: number }
  /** Stays as long as the key is down. */
  holds: boolean
}
export interface SinePatch extends Common { fm: Sine[] }
export interface WavePatch extends Common {
  fm?: undefined
  waves: Wave[]
  /** Breath. */
  air?: number
  /** How far a pulse wave's width moves. */
  swim?: number
  /** Hz at middle C, how much it follows the keys, its peak (0–4), and how hard it is driven. */
  cutoff: number
  track: number
  peak: number
  drive: number
  /** Octaves the filter opens with the envelope, and with a harder touch. */
  env: Walk & { octaves: number }
  touch: number
  sway?: { rate: number; octaves: number }
  amp: Walk
}
export type SynthPatch = SinePatch | WavePatch

export const SYNTHS: Record<SynthId, SynthPatch> = {
  // An 80s ballad electric piano: a round body with a small bell struck on top.
  ballad: {
    level: 0.055, holds: false, chorus: 0.35, fm: [
      { ratio: 1, level: 1, pan: -0.3, a: 0.001, d: 1.7, r: 0.09 },
      { ratio: 1, cents: 0.6, level: 0.9, pan: 0.3, a: 0.001, d: 2.1, r: 0.09 },
      { ratio: 1, cents: -0.4, level: 0.5, pan: 0, a: 0.001, d: 1.4, r: 0.09 },
      { ratio: 14, to: 0, level: 0.75, hard: 0.85, pan: 0, a: 0.001, d: 0.22, r: 0.06 },
      { ratio: 1, to: 1, level: 1.25, hard: 0.75, pan: 0, a: 0.001, d: 0.9, s: 0.12, r: 0.1 },
      { ratio: 1, cents: 3, to: 2, level: 1.1, hard: 0.6, back: 0.4, pan: 0, a: 0.001, d: 0.6, s: 0.1, r: 0.1 }
    ]
  },
  // The 90s one: brighter, wider, with an octave shining over it.
  bright: {
    level: 0.05, holds: false, chorus: 0.6, low: 60, fm: [
      { ratio: 1, cents: -5, level: 1, pan: -0.6, a: 0.001, d: 2, r: 0.1 },
      { ratio: 1, cents: 5, level: 1, pan: 0.6, a: 0.001, d: 2, r: 0.1 },
      { ratio: 2, cents: 2, level: 0.32, pan: 0, a: 0.001, d: 1.1, r: 0.09 },
      { ratio: 1, to: 0, level: 1.7, hard: 0.7, pan: 0, a: 0.001, d: 0.7, s: 0.2, r: 0.1 },
      { ratio: 11, to: 1, level: 0.65, hard: 0.8, pan: 0, a: 0.001, d: 0.16, r: 0.05 },
      { ratio: 3, to: 2, level: 0.9, hard: 0.6, pan: 0, a: 0.001, d: 0.35, r: 0.08 }
    ]
  },
  crystal: {
    level: 0.06, holds: false, chorus: 0.25, low: 120, fm: [
      { ratio: 1, cents: -3, level: 1, pan: -0.5, a: 0.001, d: 1.9, r: 0.7 },
      { ratio: 1, cents: 4, level: 0.9, pan: 0.5, a: 0.001, d: 2.3, r: 0.8 },
      { ratio: 4, cents: 6, level: 0.22, pan: 0.1, a: 0.001, d: 0.7, r: 0.4 },
      { ratio: 3.5, to: 0, level: 1.9, hard: 0.55, pan: 0, a: 0.001, d: 1.1, r: 0.6 },
      { ratio: 3.51, to: 1, level: 1.5, hard: 0.55, pan: 0, a: 0.001, d: 1.5, r: 0.7 },
      { ratio: 7.02, to: 2, level: 0.8, hard: 0.7, pan: 0, a: 0.001, d: 0.2, r: 0.2 }
    ]
  },
  // A pad with breath in it, slowly turning in the light.
  air: {
    level: 0.052, holds: true, chorus: 0.6, low: 90, fm: [
      { ratio: 1, cents: -6, level: 1, pan: -0.6, a: 0.55, d: 4, s: 0.85, r: 0.55 },
      { ratio: 1, cents: 6, level: 1, pan: 0.6, a: 0.7, d: 4, s: 0.85, r: 0.6 },
      { ratio: 2, cents: 3, level: 0.4, pan: 0, a: 1.1, d: 5, s: 0.6, r: 0.7 },
      { ratio: 2, cents: 4, to: 0, level: 0.9, hard: 0.4, pan: 0, a: 1.6, d: 5, s: 0.35, r: 0.8 },
      { ratio: 3, cents: -5, to: 1, level: 0.65, hard: 0.4, pan: 0, a: 2.2, d: 5, s: 0.4, r: 0.8 },
      { ratio: 5, cents: 2, to: 2, level: 0.55, hard: 0.5, pan: 0, a: 0.05, d: 0.9, s: 0.1, r: 0.5 }
    ]
  },
  // Wide and warm: four waves a hair apart, with the filter breathing.
  analog: {
    level: 0.12, holds: true, chorus: 0.5, drift: 4, low: 45,
    waves: [
      { wave: 'saw', cents: -9, level: 0.3, pan: -0.8 }, { wave: 'saw', cents: 8, level: 0.3, pan: 0.8 },
      { wave: 'pulse', cents: -2, level: 0.22, pan: 0 }, { wave: 'saw', octave: -1, cents: 3, level: 0.2, pan: 0 }
    ],
    swim: 0.28, cutoff: 620, track: 0.45, peak: 0.7, drive: 1, touch: 1.2, sway: { rate: 0.13, octaves: 0.35 },
    env: { a: 0.9, d: 2.5, s: 0.6, r: 0.6, octaves: 1.7 }, amp: { a: 0.32, d: 2, s: 0.9, r: 0.42 }
  },
  fanfare: {
    level: 0.115, holds: true, chorus: 0.3, drift: 5, low: 70, vibrato: { cents: 5, rate: 5.2, after: 0.5 },
    waves: [
      { wave: 'saw', cents: -7, level: 0.34, pan: -0.6 }, { wave: 'saw', cents: 7, level: 0.34, pan: 0.6 }, { wave: 'saw', cents: 0, level: 0.3, pan: 0 }
    ],
    cutoff: 760, track: 0.5, peak: 0.5, drive: 1.25, touch: 2.4,
    env: { a: 0.045, d: 0.38, s: 0.6, r: 0.16, octaves: 3.1 }, amp: { a: 0.018, d: 0.6, s: 0.82, r: 0.1 }
  },
  velvet: {
    level: 0.115, holds: true, chorus: 0.85, drift: 4, low: 190, vibrato: { cents: 4, rate: 5.6, after: 0.3 },
    waves: [
      { wave: 'saw', cents: -6, level: 0.34, pan: -0.7 }, { wave: 'saw', cents: 6, level: 0.34, pan: 0.7 }, { wave: 'saw', octave: 1, cents: 2, level: 0.15, pan: 0 }
    ],
    cutoff: 3000, track: 0.35, peak: 0.2, drive: 0.9, touch: 1,
    env: { a: 0.3, d: 1.5, s: 0.8, r: 0.4, octaves: 0.9 }, amp: { a: 0.19, d: 1, s: 0.95, r: 0.26 }
  },
  // One singing voice, sliding from key to key.
  glide: {
    level: 0.15, holds: true, mono: true, glide: 0.42, chorus: 0.2, low: 60, vibrato: { cents: 16, rate: 5.4, after: 0.35 },
    waves: [
      { wave: 'saw', cents: -4, level: 0.4, pan: -0.15 }, { wave: 'pulse', cents: 4, level: 0.34, pan: 0.15 }, { wave: 'sine', octave: -1, level: 0.25, pan: 0 }
    ],
    swim: 0.12, cutoff: 1500, track: 0.7, peak: 1.3, drive: 1.3, touch: 1.8,
    env: { a: 0.012, d: 0.5, s: 0.5, r: 0.2, octaves: 1.6 }, amp: { a: 0.01, d: 0.6, s: 0.85, r: 0.11 }
  },
  pulse: {
    level: 0.2, holds: true, mono: true, glide: 0.12, low: 24,
    waves: [
      { wave: 'pulse', level: 0.36, pan: 0 }, { wave: 'saw', cents: 6, level: 0.3, pan: 0 }, { wave: 'sine', octave: -1, level: 0.45, pan: 0 }
    ],
    cutoff: 260, track: 0.3, peak: 1.5, drive: 1.5, touch: 1.8,
    env: { a: 0.002, d: 0.22, s: 0.2, r: 0.12, octaves: 2.6 }, amp: { a: 0.003, d: 0.8, s: 0.75, r: 0.06 }
  }
}
export const isSynth = (id: string): id is SynthId => Object.hasOwn(SYNTHS, id)
export const SYNTH_ID = Object.keys(SYNTHS) as SynthId[]

/** The dials on a synth sound, 0–1. Half way is as it was made; glide starts where the sound has it. */
export interface Shape {
  bright: number
  attack: number
  release: number
  glide: number
}
export const SHAPES = ['bright', 'attack', 'release', 'glide'] as const
/** How long a sound takes to swell in, seconds, from half way round the dial up. */
export const swellIn = (attack: number): number => 0.02 + (attack - 0.5) * 0.5 + Math.max(0, attack - 0.5) ** 2 * 7
/** How quickly it goes once let go, for how it was made. */
export const fallOf = (fall: number, release: number): number => (Math.abs(release - 0.5) < 0.01 ? fall : fall * 10 ** ((release - 0.5) * 1.6) + Math.max(0, release - 0.5) ** 2 * 3)
export const madeShape = (id: string): Shape => ({ bright: 0.5, attack: 0.5, release: 0.5, glide: isSynth(id) ? (SYNTHS[id].glide ?? 0) : 0 })
