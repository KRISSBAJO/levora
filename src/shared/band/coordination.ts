/**
 * Band coordination (Phase 11E): the key a song is in, chords recognised
 * from what the microphone hears, and who in the band plays when.
 * Pure, so it can be tested without audio.
 */
import { noteName, parseChord, type Chord } from './harmony'
import type { BandSettings } from './settings'

/* ---------- key detection ---------- */

/** Krumhansl–Kessler key profiles: how strongly each scale degree belongs to a major or minor key. */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

export interface KeyEstimate {
  /** "G", "Bb", "E minor". */
  name: string
  tonic: number
  minor: boolean
  /** 0–1: how clearly this key wins over the next best. */
  confidence: number
}

const FLAT_KEYS = new Set([5, 10, 3, 8, 1]) // F Bb Eb Ab Db

function correlate(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / 12
  const mb = b.reduce((s, x) => s + x, 0) / 12
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < 12; i++) {
    num += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return da && db ? num / Math.sqrt(da * db) : 0
}

/** The key that best fits a profile of the 12 pitch classes (how much each is heard). */
export function keyFromProfile(profile: number[]): KeyEstimate | null {
  if (profile.every((x) => x === 0)) return null
  const scores: { tonic: number; minor: boolean; r: number }[] = []
  for (let t = 0; t < 12; t++) {
    const rot = (p: number[]): number[] => p.map((_, i) => p[(i - t + 12) % 12])
    scores.push({ tonic: t, minor: false, r: correlate(profile, rot(MAJOR)) })
    scores.push({ tonic: t, minor: true, r: correlate(profile, rot(MINOR)) })
  }
  scores.sort((a, b) => b.r - a.r)
  const [best, second] = scores
  return {
    tonic: best.tonic,
    minor: best.minor,
    name: keyName(best.tonic, best.minor),
    confidence: Math.max(0, Math.min(1, (best.r - second.r) * 4 + (best.r - 0.5)))
  }
}

/**
 * The key of a list of chords. Each chord adds its tones; the root counts
 * double, and the first and last chords count more (songs tend to start
 * and end at home).
 */
export function detectKey(chords: Chord[]): KeyEstimate | null {
  if (!chords.length) return null
  const profile = new Array<number>(12).fill(0)
  chords.forEach((c, n) => {
    const w = n === 0 || n === chords.length - 1 ? 1.5 : 1
    for (const i of c.intervals) profile[(c.root + i) % 12] += w
    profile[c.root] += w
  })
  return keyFromProfile(profile)
}

/** A key's usual name: flats for F, Bb, Eb, Ab, Db (and their relative minors). */
export function keyName(tonic: number, minor: boolean): string {
  const t = ((tonic % 12) + 12) % 12
  const flats = FLAT_KEYS.has(minor ? (t + 3) % 12 : t)
  return `${noteName(t, flats)}${minor ? ' minor' : ''}`
}

/** The key a song is in after moving it by `semitones`. */
export const transposedKey = (key: Pick<KeyEstimate, 'tonic' | 'minor'>, semitones: number): string => keyName(key.tonic + semitones, key.minor)

/**
 * Semitones from one key to another, the shortest way, treating a minor key
 * as its relative major (E minor and G share their chords).
 */
export function semitonesBetween(from: Pick<KeyEstimate, 'tonic' | 'minor'>, to: Pick<KeyEstimate, 'tonic' | 'minor'>): number {
  const home = (k: Pick<KeyEstimate, 'tonic' | 'minor'>): number => (k.minor ? (k.tonic + 3) % 12 : k.tonic)
  const d = (home(to) - home(from) + 12) % 12
  return d > 6 ? d - 12 : d
}

/* ---------- chord recognition ---------- */

/** Folds a magnitude spectrum into the 12 pitch classes (C = 0), 65 Hz to 2.1 kHz. */
export function chromaFromSpectrum(mags: ArrayLike<number>, sampleRate: number): number[] {
  const chroma = new Array<number>(12).fill(0)
  const binHz = sampleRate / (2 * mags.length)
  for (let k = Math.ceil(65 / binHz); k < mags.length && k * binHz <= 2100; k++) {
    const m = mags[k]
    if (!(m > 0)) continue
    const midi = 69 + 12 * Math.log2((k * binHz) / 440)
    const near = Math.round(midi)
    // Bins far between two notes are mostly leakage.
    if (Math.abs(midi - near) > 0.35) continue
    chroma[((near % 12) + 12) % 12] += m * m
  }
  const max = Math.max(...chroma)
  return max > 0 ? chroma.map((x) => x / max) : chroma
}

const TEMPLATES: { suffix: string; intervals: number[]; weight: number }[] = [
  { suffix: '', intervals: [0, 4, 7], weight: 1 },
  { suffix: 'm', intervals: [0, 3, 7], weight: 1 },
  { suffix: '7', intervals: [0, 4, 7, 10], weight: 0.94 },
  { suffix: 'm7', intervals: [0, 3, 7, 10], weight: 0.94 },
  { suffix: 'sus4', intervals: [0, 5, 7], weight: 0.9 }
]

export interface HeardChord {
  chord: Chord
  /** 0–1. */
  score: number
}

/** The chord that best matches a chroma vector, or null if nothing fits well. */
export function matchChord(chroma: number[], flats = false): HeardChord | null {
  const norm = Math.sqrt(chroma.reduce((s, x) => s + x * x, 0))
  if (!norm) return null
  let best: { root: number; t: (typeof TEMPLATES)[number]; score: number } | null = null
  for (let root = 0; root < 12; root++) {
    for (const t of TEMPLATES) {
      const v = new Array<number>(12).fill(0)
      for (const i of t.intervals) v[(root + i) % 12] = 1
      v[root] = 1.3 // the root is usually loudest
      const vn = Math.sqrt(v.reduce((s, x) => s + x * x, 0))
      const score = (chroma.reduce((s, x, i) => s + x * v[i], 0) / (norm * vn)) * t.weight
      if (!best || score > best.score) best = { root, t, score }
    }
  }
  if (!best || best.score < 0.6) return null
  const chord = parseChord(noteName(best.root, flats) + best.t.suffix)
  return chord ? { chord, score: best.score } : null
}

/**
 * Follows the chords a live player is playing: a chord is taken once it has
 * been heard steadily for a moment, and held through silence, so the band
 * never jumps on a passing note. It also builds up a picture of the key.
 */
export class ChordFollower {
  /** Seconds a new chord must be heard before the band moves to it. */
  settle = 0.25
  current: HeardChord | null = null
  private candidate: { symbol: string; since: number; heard: HeardChord } | null = null
  private profile = new Array<number>(12).fill(0)
  private lastTime: number | null = null

  reset(): void {
    this.current = null
    this.candidate = null
    this.profile.fill(0)
    this.lastTime = null
  }

  /** Feed one analysis frame. Returns the new chord when it changes. */
  process(chroma: number[], time: number, active: boolean): HeardChord | null {
    const dt = this.lastTime === null ? 0 : Math.min(0.2, time - this.lastTime)
    this.lastTime = time
    if (!active) {
      this.candidate = null
      return null
    }
    // The key picture fades over about half a minute.
    const fade = Math.exp(-dt / 30)
    for (let i = 0; i < 12; i++) this.profile[i] = this.profile[i] * fade + chroma[i] * dt
    const key = this.key()
    const heard = matchChord(chroma, key ? FLAT_KEYS.has(key.minor ? (key.tonic + 3) % 12 : key.tonic) : false)
    if (!heard) return null
    if (heard.chord.symbol === this.current?.chord.symbol) {
      this.candidate = null
      return null
    }
    if (this.candidate?.symbol !== heard.chord.symbol) {
      this.candidate = { symbol: heard.chord.symbol, since: time, heard }
      return null
    }
    if (time - this.candidate.since >= this.settle) {
      this.current = heard
      this.candidate = null
      return heard
    }
    return null
  }

  /** The key heard so far, once there is enough to go on. */
  key(): KeyEstimate | null {
    const total = this.profile.reduce((s, x) => s + x, 0)
    if (total < 3) return null
    return keyFromProfile(this.profile)
  }
}

/* ---------- who plays when ---------- */

export type Musician = 'bass' | 'keys' | 'organ' | 'percussion'

export interface Lineup {
  bass: boolean
  keys: boolean
  organ: boolean
  percussion: boolean
  /** The keyboard's soft pad: dropped when the organ is the pad. */
  padUnder: boolean
  /** The organ plays held swells under the piano rather than comping against it. */
  organHolds: boolean
  /** Semitones the organ moves up to sit above the piano. */
  organShift: number
}

/**
 * Who plays this bar. With the arrangement on "build with the song", the
 * band grows with intensity the way a real band does: the keys and organ
 * first, the bass from intensity 2, the percussion from 3 (2 for the soft
 * worship ensemble). Muted musicians stay out. When the piano and organ
 * both play, the organ holds and sits higher so they do not crowd each other.
 */
export function lineup(band: BandSettings, intensity: number, muted: ReadonlySet<Musician>, keysIsPiano: boolean): Lineup {
  const build = band.arrangement === 'build'
  const keys = band.keys.on && !muted.has('keys')
  const organ = band.organ.on && !muted.has('organ')
  const harmony = keys || organ
  const bass = band.bass.on && !muted.has('bass') && (!build || !harmony || intensity >= 2)
  const percussion = band.percussion.on && !muted.has('percussion') && (!build || intensity >= (band.percussion.ensemble === 'worship' ? 2 : 3))
  const share = keys && organ && keysIsPiano
  return {
    bass,
    keys,
    organ,
    percussion,
    padUnder: band.keys.padUnder && !organ,
    organHolds: share && intensity <= 3,
    organShift: share ? 12 : 0
  }
}
