/**
 * The virtual organist: what the organ plays in one bar, and how fast the
 * rotary speaker turns. Pure and seeded.
 *
 * - Worship swells: held chords that breathe with the volume pedal, rising
 *   into each new section and through drum breaks.
 * - Gospel: rich voicings (6/9, minor 9, dominant 13), backbeat stabs that
 *   grow into eighth-note "shouts", slides into chords and runs in fills.
 * - With no bass guitar the organist plays the bass on the pedals.
 */
import { seeded } from '../ai/random'
import type { Feel } from '../groove'
import type { Chord } from './harmony'
import { voicing } from './keys'
import type { OrganStyle, RotaryMode } from './settings'

export type PlayedOrganStyle = Exclude<OrganStyle, 'follow'>

export interface OrganNote {
  /** Beats from the start of the bar. */
  at: number
  midi: number
  /** Beats held. */
  length: number
  velocity: number
  /** The volume pedal across the note. */
  swell?: 'rise' | 'fall'
}

export interface OrganBarInput {
  chords: Chord[][]
  barIndex: number
  beatsPerBar: number
  style: PlayedOrganStyle
  intensity: number
  part: 'intro' | 'mainA' | 'mainB' | 'fill' | 'fillLong' | 'break' | 'ending'
  nextChord: Chord | null
  bassOn: boolean
  prevVoicing: number[]
  rotary: RotaryMode
  seed: number
}

export interface OrganBar {
  notes: OrganNote[]
  voicing: number[]
  /** The rotary speaker for this bar ('off' is a stationary speaker). */
  rotary: 'slow' | 'fast' | 'off'
}

export const organStyleFor = (style: OrganStyle, feel: Feel): PlayedOrganStyle => (style !== 'follow' ? style : feel === 'praise' ? 'gospel' : 'worship')

/** Intervals a gospel organist reaches for, by chord quality (the root is left to the bass). */
const GOSPEL: Record<Chord['quality'], number[]> = {
  major: [4, 7, 9, 2],
  major7: [4, 7, 11, 2],
  minor: [3, 7, 10, 2],
  minor7: [3, 7, 10, 2],
  dominant: [4, 10, 2, 9],
  sus: [5, 7, 10, 2],
  diminished: [0, 3, 6, 9],
  augmented: [0, 4, 8],
  power: [0, 7, 2]
}

export function gospelTones(c: Chord): number[] {
  return GOSPEL[c.quality].map((i) => (c.root + i) % 12)
}

const inRange = (pc: number, low: number): number => low + ((((pc - low) % 12) + 12) % 12)

/** Whether the rotary speaker turns fast this bar. */
export function rotaryFor(mode: RotaryMode, intensity: number, part: OrganBarInput['part']): OrganBar['rotary'] {
  if (mode !== 'auto') return mode
  if (part === 'ending' || part === 'break') return 'slow'
  return intensity >= 4 || part === 'fill' || part === 'fillLong' ? 'fast' : 'slow'
}

export function organBar(i: OrganBarInput): OrganBar {
  const rotary = rotaryFor(i.rotary, i.intensity, i.part)
  if (!i.chords.length) return { notes: [], voicing: i.prevVoicing, rotary }
  const bpb = i.beatsPerBar
  const rand = seeded(i.seed)
  const bar = i.chords[((i.barIndex % i.chords.length) + i.chords.length) % i.chords.length]
  const segs = bar.map((chord, n) => ({ chord, s: (n * bpb) / bar.length, e: ((n + 1) * bpb) / bar.length }))
  const intensity = i.part === 'intro' ? Math.min(2, i.intensity) : i.intensity
  const gospel = i.style === 'gospel'
  let prev = i.prevVoicing
  const voicings = segs.map((g) => (prev = voicing(g.chord, prev, gospel || intensity >= 3 ? gospelTones(g.chord) : undefined)))
  const vel = (accent: boolean, base = 0.42): number => Math.min(1, base + 0.09 * intensity + (accent ? 0.08 : 0))
  const out: OrganNote[] = []
  const fill = i.part === 'fill' || i.part === 'fillLong'

  /** The left hand and, with no bass guitar, the pedals. */
  const lower = (c: Chord, at: number, length: number, velocity: number, swell?: OrganNote['swell']): void => {
    const lh = [inRange(c.root, 48), inRange(c.root, 48) + 7]
    for (const midi of lh) out.push({ at, midi, length, velocity: velocity - 0.1, swell })
    if (!i.bassOn) out.push({ at, midi: inRange(c.bass, 36), length, velocity, swell })
  }
  const hold = (swellLast?: OrganNote['swell'], level = vel(false)): void => {
    segs.forEach((g, n) => {
      const swell = n === segs.length - 1 ? swellLast : undefined
      for (const midi of voicings[n]) out.push({ at: g.s, midi, length: g.e - g.s, velocity: level, swell })
      lower(g.chord, g.s, g.e - g.s, level, swell)
    })
  }

  if (i.part === 'ending') {
    const v = voicings[0]
    for (const midi of [...v, v[v.length - 1] + 12]) out.push({ at: 0, midi, length: bpb, velocity: vel(true), swell: 'fall' })
    lower(segs[0].chord, 0, bpb, vel(true), 'fall')
    return { notes: out, voicing: v, rotary }
  }
  if (i.part === 'break') {
    // The drums stop; the organ holds the chord and swells into the next section.
    hold('rise', 0.4)
    return { notes: out, voicing: voicings[voicings.length - 1], rotary }
  }

  if (!gospel || intensity <= 2) {
    // Held chords, breathing; rising into the next section in a fill.
    hold(fill ? 'rise' : undefined, vel(false, gospel ? 0.42 : 0.36))
  } else {
    // Gospel comping: a held bed, stabs on the backbeat, eighth-note shouts at the top.
    segs.forEach((g, n) => lower(g.chord, g.s, g.e - g.s, vel(true)))
    const stabs: number[] = []
    for (let b = 0; b < bpb; b++) {
      if (intensity === 3) {
        if (b % 2 === 1) stabs.push(b)
      } else if (intensity === 4) {
        if (b % 2 === 1) stabs.push(b)
        stabs.push(b + 0.5)
      } else stabs.push(b, b + 0.5)
    }
    for (const g of segs) if (!stabs.includes(g.s)) stabs.push(g.s)
    stabs.sort((a, b) => a - b)
    const cut = fill ? bpb - (i.part === 'fillLong' ? 1.5 : 1) : bpb
    for (const at of stabs.filter((a) => a < cut - 1e-6)) {
      const n = segs.findIndex((g) => at >= g.s - 1e-6 && at < g.e - 1e-6)
      const v = voicings[n]
      const onChange = segs[n].s === at
      const length = onChange && intensity === 3 ? Math.min(segs[n].e - at, 1.5) : 0.3
      // A slide: the top note comes from a semitone below, as a quick grace note.
      if (onChange && rand() < 0.5) out.push({ at: Math.max(0, at - 0.12), midi: v[v.length - 1] - 1, length: 0.12, velocity: vel(false) - 0.1 })
      for (const midi of v) out.push({ at, midi, length, velocity: vel(at % 1 === 0 && at % 2 === 1) })
    }
  }

  if (fill && i.nextChord) {
    // A run up the next chord's tones into the downbeat (a smear on the organ).
    const start = bpb - (i.part === 'fillLong' ? 1.5 : 1)
    const tones = gospelTones(i.nextChord)
    const next = voicing(i.nextChord, voicings[voicings.length - 1], tones)
    const count = i.part === 'fillLong' ? 10 : 7
    const run: number[] = []
    for (let n = next[0] - 12; run.length < count; n++) if (tones.includes(((n % 12) + 12) % 12)) run.push(n)
    const each = (bpb - start) / count
    run.forEach((midi, k) => out.push({ at: start + k * each, midi, length: each * 1.3, velocity: vel(false) - 0.08 + (k / count) * 0.18 }))
  }

  return { notes: out, voicing: voicings[voicings.length - 1], rotary }
}
