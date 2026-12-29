/**
 * Playing the keys by hand: one-finger chords for a key, where their notes
 * fall on the keyboard, and the name of whatever is being held.
 * Pure, so it can be tested without audio.
 */
import { keyName } from './coordination'
import { noteName, parseChord, type Chord } from './harmony'
import { voicing } from './keys'
import { SYNTHS, isSynth, type SynthId } from './synthPatches'

export type HandSound =
  | 'piano' | 'concert' | 'epiano' | 'tines' | 'organ' | 'pad' | 'strings' | 'dream' | 'bells' | 'choir' | 'softChoir' | 'shimmer'
  | 'glass' | 'pipes' | 'brass' | 'lead' | 'kora' | 'kalimba' | 'sub' | SynthId | OwnId
/** A recording of the player's own: `h` holds while the key is down, `d` dies away. */
export type OwnId = `own:${'h' | 'd'}-${string}`
export const isOwn = (s: unknown): s is OwnId => typeof s === 'string' && /^own:[hd]-[a-z0-9-]{1,40}$/i.test(s)
export const HAND_SOUNDS: { id: HandSound; name: string }[] = [
  { id: 'piano', name: 'Grand piano' },
  { id: 'concert', name: 'Concert grand' },
  { id: 'epiano', name: 'Electric piano' },
  { id: 'tines', name: 'Vintage electric' },
  { id: 'organ', name: 'Organ' },
  { id: 'pad', name: 'Warm pad' },
  { id: 'strings', name: 'Strings' },
  { id: 'choir', name: 'Choir' },
  { id: 'softChoir', name: 'Soft choir' },
  { id: 'shimmer', name: 'Shimmer' },
  { id: 'glass', name: 'Glass' },
  { id: 'dream', name: 'Dream keys' },
  { id: 'bells', name: 'Bells' },
  { id: 'pipes', name: 'Pipe organ' },
  { id: 'brass', name: 'Synth brass' },
  { id: 'lead', name: 'Soft lead' },
  { id: 'kora', name: 'Kora' },
  { id: 'kalimba', name: 'Kalimba' },
  { id: 'sub', name: 'Low bass' },
  { id: 'ballad', name: 'Ballad electric' },
  { id: 'bright', name: 'Bright electric' },
  { id: 'crystal', name: 'Crystal bells' },
  { id: 'air', name: 'Crystal air' },
  { id: 'analog', name: 'Analog pad' },
  { id: 'fanfare', name: 'Analog brass' },
  { id: 'velvet', name: 'Synth strings' },
  { id: 'glide', name: 'Glide lead' },
  { id: 'pulse', name: 'Synth bass' }
]
/** The picker's drawers. */
export const SOUND_GROUPS = ['Keys', 'Soft', 'Synth', 'Mine'] as const
export type SoundGroup = (typeof SOUND_GROUPS)[number]
const SOFT: HandSound[] = ['pad', 'strings', 'choir', 'softChoir', 'shimmer', 'glass']
export const groupOf = (s: HandSound): SoundGroup => (isOwn(s) ? 'Mine' : isSynth(s) || s === 'brass' || s === 'lead' || s === 'sub' ? 'Synth' : SOFT.includes(s) ? 'Soft' : 'Keys')
/** Sounds that stay as long as the key is down. */
const DIES: HandSound[] = ['piano', 'concert', 'epiano', 'tines', 'dream', 'bells', 'kora', 'kalimba']
export const holds = (s: HandSound): boolean => (isOwn(s) ? s[4] === 'h' : isSynth(s) ? SYNTHS[s].holds : !DIES.includes(s))

export interface ChordPad {
  /** The number church musicians call it by. */
  number: string
  chord: Chord
}

const FLAT_KEYS = new Set([5, 10, 3, 8, 1])

/** The chords most songs in a major key are made of, spelled for that key. */
export function chordPads(tonic: number): ChordPad[] {
  const flats = FLAT_KEYS.has(tonic)
  const n = (up: number, flat = flats): string => noteName(tonic + up, flat)
  const rows: [string, string][] = [
    ['1', n(0)],
    ['2', n(2) + 'm'],
    ['3', n(4) + 'm'],
    ['4', n(5)],
    ['5', n(7)],
    ['6', n(9) + 'm'],
    ['5/7', `${n(7)}/${n(11)}`],
    ['♭7', n(10, true)]
  ]
  return rows.map(([number, symbol]) => ({ number, chord: parseChord(symbol)! }))
}

/** The major key that shares a key's chords, 0 = C (E minor → G). */
export const majorHome = (k: { tonic: number; minor: boolean }): number => (k.minor ? (k.tonic + 3) % 12 : k.tonic)
export const KEYS = Array.from({ length: 12 }, (_, i) => ({ tonic: i, name: keyName(i, false) }))

/** Whether two chords are the same to a player: root, bass and major or minor. */
export const sameChord = (a: Chord, b: Chord): boolean =>
  a.root === b.root && a.bass === b.bass && a.intervals.includes(3) === b.intervals.includes(3)

/**
 * Both hands for a chord: the bass note low (doubled on a piano), and a right
 * hand that moves as little as possible from the one before.
 */
export function hands(chord: Chord, before: number[], sound: HandSound): { notes: number[]; right: number[] } {
  const right = voicing(chord, before)
  const low = 36 + chord.bass
  const left = holds(sound) ? [low < 41 ? low + 12 : low] : [low, low + 12]
  return { notes: [...new Set([...left, ...right])].sort((a, b) => a - b), right }
}

const SHAPES: [string, number[]][] = [
  ['', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['7', [0, 4, 7, 10]],
  ['m7', [0, 3, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['sus4', [0, 5, 7]],
  ['sus2', [0, 2, 7]],
  ['2', [0, 2, 4, 7]],
  ['m2', [0, 2, 3, 7]],
  ['6', [0, 4, 7, 9]],
  ['dim', [0, 3, 6]],
  ['m7b5', [0, 3, 6, 10]],
  ['aug', [0, 4, 8]],
  ['7sus4', [0, 5, 7, 10]],
  ['5', [0, 7]],
  // Often played without the fifth.
  ['7', [0, 4, 10]],
  ['m7', [0, 3, 10]],
  ['maj7', [0, 4, 11]]
]

/** What a player would call these notes ("G", "C/E", "Am7"), or '' if it has no plain name. */
export function nameChord(midis: number[], flats = false): string {
  const pcs = [...new Set(midis.map((m) => m % 12))]
  if (pcs.length < 2) return ''
  const bass = Math.min(...midis) % 12
  // Named from the lowest note if it can be; otherwise as a chord over another bass.
  for (const root of [bass, ...pcs.filter((p) => p !== bass)]) {
    const shape = pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b).join()
    const hit = SHAPES.find(([suffix, iv]) => iv.join() === shape && (root === bass || suffix !== '5'))
    if (hit) return noteName(root, flats) + hit[0] + (root === bass ? '' : `/${noteName(bass, flats)}`)
  }
  return ''
}

export const flatKey = (tonic: number): boolean => FLAT_KEYS.has(tonic)

/** The computer keyboard laid over the piano, in semitones above a C. */
export const TYPING: Record<string, number> = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16 }

/* ---------- held notes ---------- */

export interface Held {
  /** Lets go, now or in `delay` seconds. */
  release(delay?: number): void
  /** The key is up and the pedal is part of the way down: 1 lets it ring, less lets it die sooner. Sounds without this simply hold or stop. */
  damp?(lift: number): void
  /** Ends a note that has not been heard yet without a sound. */
  cancel?(): void
}
type Source = 'touch' | 'type' | 'midi' | 'chord' | 'strum' | `phone-${string}`

/**
 * How far a sustain pedal holds the dampers off, from where the foot is (0–1).
 * The first and last parts of its travel do nothing, as on a piano, so an
 * ordinary on-off pedal is always one or the other.
 */
export const pedalLift = (foot: number): number => Math.max(0, Math.min(1, (foot - 0.25) / 0.45))

/** Which keys are down, from every source at once, and the sustain pedal. */
export class LiveKeys {
  private notes = new Map<string, { midi: number; held: Held; down: boolean }>()
  private held = 0
  private listeners = new Set<() => void>()
  /** Most notes at once; the oldest let go first. Fewer when each note is several sounds. */
  most = 40

  constructor(private start: (midi: number, velocity: number, delay: number, hand?: 'low' | 'high') => Held) {}

  /** Told when a key goes down or up, or the pedal moves. */
  onChange(l: () => void): () => void {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  private tell(): void {
    for (const l of this.listeners) l()
  }

  down(source: Source, midi: number, velocity: number, delay = 0, hand?: 'low' | 'high'): void {
    if (midi < 21 || midi > 108) return
    const id = `${source}:${midi}`
    // The same key again: the hammer strikes the string that is ringing.
    for (const [k, n] of this.notes) {
      if (n.midi === midi && (k === id || !n.down)) {
        n.held.release()
        this.notes.delete(k)
      }
    }
    while (this.notes.size >= this.most) {
      const [k, n] = [...this.notes].find(([, n]) => !n.down) ?? [...this.notes][0]
      n.held.release()
      this.notes.delete(k)
    }
    this.notes.set(id, { midi, held: this.start(midi, velocity, delay, hand), down: true })
    this.tell()
  }

  up(source: Source, midi: number, delay?: number): void {
    const id = `${source}:${midi}`
    const n = this.notes.get(id)
    if (!n?.down) return
    if (this.held) {
      n.down = false
      this.rest(id, n.held)
    } else {
      n.held.release(delay)
      this.notes.delete(id)
    }
    this.tell()
  }

  upAll(source: Source, delay?: number): void {
    for (const [k, n] of [...this.notes]) if (n.down && k.startsWith(source + ':')) this.up(source, n.midi, delay)
  }

  /** The pedal rests on a note part of the way: strings die sooner, and sounds that cannot hold or stop. */
  private rest(id: string, held: Held): void {
    if (held.damp) held.damp(this.held)
    else if (this.held < 0.5) {
      held.release()
      this.notes.delete(id)
    }
  }

  get pedal(): boolean {
    return this.held >= 0.5
  }
  set pedal(on: boolean) {
    this.lift = on ? 1 : 0
  }
  /** How far the pedal holds the dampers off, 0–1. */
  get lift(): number {
    return this.held
  }
  set lift(to: number) {
    if (to === this.held) return
    this.held = to
    for (const [k, n] of [...this.notes]) {
      if (n.down) continue
      if (to) this.rest(k, n.held)
      else {
        n.held.release()
        this.notes.delete(k)
      }
    }
    this.tell()
  }

  /** Keys that are down now, low to high. */
  get playing(): number[] {
    return [...new Set([...this.notes.values()].filter((n) => n.down).map((n) => n.midi))].sort((a, b) => a - b)
  }

  allOff(): void {
    for (const n of this.notes.values()) n.held.release()
    this.notes.clear()
    this.tell()
  }
}
