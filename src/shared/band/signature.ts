/**
 * Signature sounds: Levora's own instruments and the parts they play. Each
 * sound is a small ensemble (kora and choir, log drum and claps...) that can
 * be laid over any song and follows its chords, meter and intensity.
 *
 * The parts are original and written for Levora in the spirit of each style.
 * Like the groove library, they should be reviewed by musicians who play
 * these traditions before a public release.
 *
 * Patterns use the percussion grid: 16 sixteenth-note pulses in simple
 * meters, 12 eighth-note pulses in 6/8 and 12/8. One string is one bar cycle;
 * several strings take turns. In a pattern:
 *   0–9  a chord tone, counted up from the instrument's lowest note
 *   r f o  the root, fifth and octave of the bass note
 *   x X  a stroke (or a short chord, for the choir), X accented
 *   .    rest
 * 'hold' keeps the chord sounding.
 */
import { seeded } from '../ai/random'
import { chordAt, type Chord } from './harmony'

export const SIGNATURE_VOICES = [
  'logDrum', 'balafon', 'kalimba', 'kora', 'choirAh', 'choirOoh', 'glass',
  'clap', 'stomp', 'uduLow', 'uduTap', 'rise', 'boom'
] as const
export type SignatureVoice = (typeof SIGNATURE_VOICES)[number]

/** Voices that hold a chord for as long as it lasts. */
export const isSustained = (v: SignatureVoice): boolean => v === 'choirAh' || v === 'choirOoh' || v === 'glass'
/** Voices with no pitch: they need no chords, and are the ones that carry on through a drum break. */
export const isUnpitched = (v: SignatureVoice): boolean => ['clap', 'stomp', 'uduLow', 'uduTap', 'rise', 'boom'].includes(v)

/** The lowest note each instrument plays. */
const LOWEST: Partial<Record<SignatureVoice, number>> = {
  logDrum: 36, balafon: 60, kalimba: 64, kora: 55, choirAh: 55, choirOoh: 53, glass: 60
}

export interface SignatureNote {
  voice: SignatureVoice
  /** Beats from the start of the bar. */
  at: number
  /** Beats. */
  length: number
  /** 0 for unpitched voices. */
  midi: number
  velocity: number
}

interface Layer {
  voice: SignatureVoice
  simple: string[] | 'hold'
  compound: string[] | 'hold'
  /** Plays from this intensity, up to `to`. */
  from?: number
  to?: number
  level?: number
}

export type SignatureId =
  | 'lagos-fire' | 'highlife-sunrise' | 'township-glory' | 'thunder-feet' | 'congo-celebration' | 'sahel-dance'
  | 'afro-fusion' | 'ogene-victory' | 'river-of-kora' | 'savannah-dawn' | 'throne-room' | 'upper-room'
  | 'healing-rain' | 'midnight-watch'

export interface SignatureSound {
  id: SignatureId
  name: string
  mood: 'praise' | 'worship'
  description: string
  layers: Layer[]
}

const claps = (from = 2): Layer => ({ voice: 'clap', from, simple: ['....x.......x...'], compound: ['...x.....x..'] })
const choirHold = (from: number, level = 1): Layer => ({ voice: 'choirAh', from, level, simple: 'hold', compound: 'hold' })

export const SIGNATURE_SOUNDS: SignatureSound[] = [
  {
    id: 'lagos-fire', name: 'Lagos Fire', mood: 'praise',
    description: 'Balafon running over fast praise, with church claps and a choir that answers',
    layers: [
      { voice: 'balafon', simple: ['3.52.35.3.5.2.3.', '5.3.25.3.2.35.2.'], compound: ['3.52.35.3.2.', '5.32.53.2.3.'] },
      { voice: 'clap', from: 2, simple: ['....x.......x..x', '....x..x....x...'], compound: ['...x.....x.x'] },
      { voice: 'choirAh', from: 3, simple: ['................', '..X..x..X.......'], compound: ['............', 'X..x..X.....'] }
    ]
  },
  {
    id: 'highlife-sunrise', name: 'Highlife Sunrise', mood: 'praise',
    description: 'Kora and balafon interlocking like two highlife guitars',
    layers: [
      { voice: 'kora', simple: ['1.3.24.3.1.42.3.', '2.4.13.4.2.31.0.'], compound: ['1.32.41.32.4', '2.43.12.41.3'] },
      { voice: 'balafon', from: 2, simple: ['..2..3.1..2..3..', '.2..3..2.1..2...'], compound: ['..2..3..1..2'], level: 0.8 },
      claps(3),
      { voice: 'choirOoh', from: 4, simple: 'hold', compound: 'hold', level: 0.8 }
    ]
  },
  {
    id: 'township-glory', name: 'Township Glory', mood: 'praise',
    description: 'A deep, sliding log drum under a wide choir',
    layers: [
      { voice: 'logDrum', simple: ['r..r..o...r.f.r.', '..r..r.o..f..r.o'], compound: ['r..o.r..f.r.'] },
      { voice: 'clap', from: 3, simple: ['....x.......x...'], compound: ['...x.....x..'] },
      { voice: 'kalimba', from: 2, simple: ['..3...2...4..3..'], compound: ['..3..2..4..3'], level: 0.8 },
      choirHold(3)
    ]
  },
  {
    id: 'thunder-feet', name: 'Thunder Feet', mood: 'praise',
    description: 'Stamping feet and clapping hands with a call-and-response choir',
    layers: [
      { voice: 'stomp', simple: ['X.......X.....x.', 'X.....x.X.......'], compound: ['X.....X...x.'] },
      { voice: 'clap', simple: ['....X.......X...', '....X..x....X...'], compound: ['...X.....X..'] },
      { voice: 'choirAh', from: 2, simple: ['X...x.x.........', '........X...x.x.'], compound: ['X..x.x......', '......X..x.x'] },
      { voice: 'choirOoh', from: 4, simple: 'hold', compound: 'hold', level: 0.6 }
    ]
  },
  {
    id: 'congo-celebration', name: 'Congo Celebration', mood: 'praise',
    description: 'A bright, tumbling kalimba dance with balafon underneath',
    layers: [
      { voice: 'kalimba', simple: ['1.23.21.3.12.32.', '3.21.23.1.32.12.'], compound: ['1.23.21.32.1'] },
      { voice: 'balafon', from: 2, simple: ['1...3..1..3.1...', '..1..3..1...3.1.'], compound: ['1..3.1..3.1.'], level: 0.8 },
      claps(3),
      { voice: 'choirAh', from: 4, simple: ['X.......X.......', 'X..x..X.........'], compound: ['X.....X.....'] }
    ]
  },
  {
    id: 'sahel-dance', name: 'Sahel Dance', mood: 'praise',
    description: 'Rolling kora and clay pot in the great 12/8 dance',
    layers: [
      { voice: 'kora', simple: ['0.2.41.3.2.40.2.', '1.3.52.4.1.30.1.'], compound: ['0.24.13.25.1', '1.35.24.13.0'] },
      { voice: 'uduLow', simple: ['x.....x...x.....'], compound: ['x....x.x....'] },
      { voice: 'uduTap', from: 2, simple: ['..x.x..x..x.x..x'], compound: ['..xx..x..xx.'] },
      claps(3),
      { voice: 'choirAh', from: 4, simple: ['................', 'X...X.x.X.......'], compound: ['............', 'X..x.xX.....'] }
    ]
  },
  {
    id: 'afro-fusion', name: 'Afro-Fusion', mood: 'praise',
    description: 'Laid-back log drum and kalimba with room to sing',
    layers: [
      { voice: 'logDrum', simple: ['r.....r...f.....', 'r.....r...o..f..'], compound: ['r....r..f...'], level: 0.95 },
      { voice: 'kalimba', simple: ['...2..3...1..2..', '..3...2..3..1...'], compound: ['..2..3..1..2'] },
      { voice: 'clap', from: 3, simple: ['......x.....x...'], compound: ['...x.....x..'] },
      { voice: 'choirOoh', from: 3, simple: 'hold', compound: 'hold', level: 0.85 }
    ]
  },
  {
    id: 'ogene-victory', name: 'Eastern Victory', mood: 'praise',
    description: 'Clay pot and balafon under a shouting choir, made for ogene songs',
    layers: [
      { voice: 'uduLow', simple: ['x..x..x...x...x.', 'x..x..x.x...x...'], compound: ['x..x.x..x.x.'] },
      { voice: 'balafon', simple: ['4.4.3.2.3...2...', '2.3.4...3.2.0...'], compound: ['4.43.23..2..', '2.34..32.0..'] },
      { voice: 'clap', from: 2, simple: ['....x..x....x..x'], compound: ['...x.....x.x'] },
      { voice: 'choirAh', from: 3, simple: ['................', 'X.x.X...........'], compound: ['............', 'X.xX........'] }
    ]
  },
  {
    id: 'river-of-kora', name: 'River of Kora', mood: 'worship',
    description: 'Flowing kora over soft, humming voices',
    layers: [
      { voice: 'kora', simple: ['0...2...4...3...', '1...3...5...2...'], compound: ['0.2.4.3.1.2.', '1.3.5.4.2.0.'] },
      { voice: 'kora', from: 3, simple: ['..3...5...6...4.'], compound: ['.4.6.5.3.4.5'], level: 0.55 },
      { voice: 'choirOoh', from: 2, simple: 'hold', compound: 'hold', level: 0.8 },
      choirHold(4, 0.8),
      { voice: 'uduLow', from: 3, simple: ['x.......x.......'], compound: ['x.....x.....'], level: 0.7 }
    ]
  },
  {
    id: 'savannah-dawn', name: 'Savannah Dawn', mood: 'worship',
    description: 'Gentle kalimba and a warm glow that opens into a full choir',
    layers: [
      { voice: 'kalimba', simple: ['0...2...3...1...', '2...3...1.......'], compound: ['0..2..3..1..'] },
      { voice: 'glass', simple: 'hold', compound: 'hold', level: 0.8 },
      { voice: 'choirOoh', from: 3, to: 3, simple: 'hold', compound: 'hold' },
      choirHold(4),
      { voice: 'uduLow', from: 3, simple: ['x.....x.........'], compound: ['x.....x.....'], level: 0.6 }
    ]
  },
  {
    id: 'throne-room', name: 'Throne Room', mood: 'worship',
    description: 'A great choir that swells into each section and lands with a deep boom',
    layers: [
      { voice: 'choirOoh', to: 2, simple: 'hold', compound: 'hold' },
      choirHold(3, 1.1),
      { voice: 'glass', simple: 'hold', compound: 'hold', level: 0.7 }
    ]
  },
  {
    id: 'upper-room', name: 'Upper Room', mood: 'worship',
    description: 'Hushed voices and light, for prayer and waiting',
    layers: [
      { voice: 'choirOoh', simple: 'hold', compound: 'hold', level: 0.85 },
      { voice: 'glass', simple: 'hold', compound: 'hold' },
      { voice: 'kalimba', from: 3, simple: ['....3.......2...', '......4.........'], compound: ['...3.....2..'], level: 0.7 }
    ]
  },
  {
    id: 'healing-rain', name: 'Healing Rain', mood: 'worship',
    description: 'Falling kalimba drops over a rising choir',
    layers: [
      { voice: 'kalimba', simple: ['5...4...3...2...', '4...3...2...1...'], compound: ['5.4.3.4.3.2.', '4.3.2.3.2.0.'] },
      { voice: 'glass', simple: 'hold', compound: 'hold', level: 0.7 },
      { voice: 'choirOoh', from: 2, to: 3, simple: 'hold', compound: 'hold', level: 0.9 },
      choirHold(4)
    ]
  },
  {
    id: 'midnight-watch', name: 'Midnight Watch', mood: 'worship',
    description: 'A lone kora in a wide, still space, for spontaneous worship',
    layers: [
      { voice: 'kora', simple: ['0.....2.....4...', '3.......1.......'], compound: ['0....2...4..', '3.....1.....'] },
      { voice: 'glass', simple: 'hold', compound: 'hold' },
      { voice: 'choirOoh', from: 3, simple: 'hold', compound: 'hold', level: 0.8 }
    ]
  }
]

export const signatureSound = (id: unknown): SignatureSound | undefined => SIGNATURE_SOUNDS.find((s) => s.id === id)

export interface SignatureBarInput {
  sound: SignatureId
  /** Empty when the song has no chords: only the unpitched voices play. */
  chords: Chord[][]
  /** Bars since the section began. */
  barIndex: number
  beatsPerBar: number
  compound: boolean
  swing: number
  intensity: number
  part: 'intro' | 'mainA' | 'mainB' | 'fill' | 'fillLong' | 'break' | 'ending'
  bassOn: boolean
  seed: number
  /** The chords come from a live player and may change on any beat. */
  live?: boolean
}

/** Chord tones upwards from `low`. */
export function ladder(chord: Chord, low: number, count: number): number[] {
  const tones = new Set(chord.intervals.slice(0, 3).map((i) => (chord.root + i) % 12))
  const out: number[] = []
  for (let m = low; out.length < count; m++) if (tones.has(m % 12)) out.push(m)
  return out
}

const above = (low: number, pc: number): number => low + ((((pc - low) % 12) + 12) % 12)

export function signatureBar(i: SignatureBarInput): SignatureNote[] {
  const sound = signatureSound(i.sound)
  if (!sound) return []
  const out: SignatureNote[] = []
  const rand = seeded(i.seed)
  const bpb = i.beatsPerBar
  const perBeat = i.compound ? 1 : 4
  const pulses = bpb * perBeat
  const cycle = i.compound ? 12 : 16
  // Short bars (6/8, 2/4) share one cycle between them; a 3/4 bar plays the start of it.
  const barsPerCycle = cycle % pulses === 0 ? cycle / pulses : 1
  const offset = (i.barIndex % barsPerCycle) * pulses
  const turn = Math.floor(i.barIndex / barsPerCycle)
  const fill = i.part === 'fill' || i.part === 'fillLong'
  const ending = i.part === 'ending'
  const intensity = i.part === 'intro' ? Math.min(2, i.intensity) : i.intensity
  const last = pulses - (fill ? perBeat : 0)
  const atOf = (p: number): number => (i.compound ? p : (p + (p % 2 === 1 ? i.swing : 0)) / perBeat)
  const vel = (accent: boolean, level: number): number =>
    Math.max(0.05, Math.min(1, (0.46 + 0.075 * intensity + (accent ? 0.13 : 0) + (rand() - 0.5) * 0.08) * level))
  const chordOn = (beat: number): Chord | null => chordAt(i.chords, i.barIndex, beat, bpb)

  for (const layer of sound.layers) {
    const { voice, from = 1, to = 5, level = 1 } = layer
    if (intensity < from || intensity > to) continue
    if (i.part === 'break' && !isUnpitched(voice)) continue
    const low = LOWEST[voice] ?? 0
    const pattern = i.compound ? layer.compound : layer.simple
    const gain = voice === 'logDrum' && i.bassOn ? level * 0.8 : level

    if (ending) {
      const c = chordOn(0)
      if (isUnpitched(voice)) out.push({ voice, at: 0, length: 1, midi: 0, velocity: vel(true, gain) })
      else if (c && voice === 'logDrum') out.push({ voice, at: 0, length: bpb, midi: above(low, c.bass), velocity: vel(true, gain) })
      else if (c) for (const midi of ladder(c, low, 3)) out.push({ voice, at: 0, length: bpb, midi, velocity: vel(true, gain) })
      continue
    }

    if (pattern === 'hold') {
      const bar = i.chords[i.barIndex % Math.max(1, i.chords.length)]
      if (!bar) continue
      const spans = i.live ? bpb : bar.length
      const length = bpb / spans
      for (let k = 0; k < spans; k++) {
        const c = chordOn(k * length)!
        // Every voice keeps to its own octave, so it moves to the nearest note of the next chord.
        for (const midi of ladder(c, low, intensity >= 4 ? 4 : 3))
          out.push({ voice, at: k * length, length, midi, velocity: Math.min(1, (0.42 + 0.09 * intensity) * gain) })
      }
      continue
    }

    const row = pattern[turn % pattern.length]
    for (let p = 0; p < last; p++) {
      const ch = row[(p + offset) % cycle]
      if (!ch || ch === '.') continue
      const at = atOf(p)
      const accent = ch === 'X' || p === 0
      if (isUnpitched(voice)) {
        out.push({ voice, at, length: 0.25, midi: 0, velocity: vel(accent, gain) })
        continue
      }
      const c = chordOn(at)
      if (!c) continue
      if (ch === 'x' || ch === 'X') {
        for (const midi of ladder(c, low + 5, 3))
          out.push({ voice, at, length: (ch === 'X' ? 1.4 : 0.8) * (i.compound ? 1 : 0.5), midi, velocity: vel(accent, gain) })
        continue
      }
      const midi = ch === 'r' ? above(low, c.bass) : ch === 'f' ? above(low, c.root + (c.intervals[2] ?? 7)) : ch === 'o' ? above(low, c.bass) + 12
        : ladder(c, low, Number(ch) + 1)[Number(ch)]
      out.push({ voice, at, length: voice === 'logDrum' ? 0.9 : 1.5, midi, velocity: vel(accent, gain) })
    }
  }

  // Swelling into a new section, and landing in it.
  if (fill && intensity >= 3) {
    const length = Math.min(bpb, i.compound ? 6 : 4)
    out.push({ voice: 'rise', at: bpb - length, length, midi: 0, velocity: vel(false, 0.9) })
  }
  if (i.barIndex === 0 && intensity >= 4 && (i.part === 'mainA' || i.part === 'mainB'))
    out.push({ voice: 'boom', at: 0, length: bpb, midi: 0, velocity: vel(true, 0.9) })
  return out.sort((a, b) => a.at - b.at)
}
