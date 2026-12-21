/**
 * The virtual keyboardist: what the keys play in one bar, from the section's
 * chords, the feel, intensity and the drummer's part. Pure and seeded.
 *
 * - Voicings move as little as possible from chord to chord (voice leading),
 *   the way a keyboard player's right hand stays in one place.
 * - The left hand stays out of the bass guitar's register when the bass plays.
 * - Transitions: pads and strings swell through fills, the piano runs up into
 *   the next section, and at high intensity it pushes the next chord early.
 */
import { seeded } from '../ai/random'
import type { Feel } from '../groove'
import type { Chord } from './harmony'
import type { KeysSound } from './settings'

export type KeysVoice = 'piano' | 'epiano' | 'pad' | 'strings'
export type PlayedSound = Exclude<KeysSound, 'follow'>

export interface KeysNote {
  /** Beats from the start of the bar. */
  at: number
  midi: number
  /** Beats held. */
  length: number
  velocity: number
  voice: KeysVoice
  /** Rise in level across the note (fills, into a new section). */
  swell?: boolean
}

export interface KeysBarInput {
  /** The section's chords, one array per bar (parseChordLine). */
  chords: Chord[][]
  /** Bar within the section, 0-based. */
  barIndex: number
  beatsPerBar: number
  sound: PlayedSound
  padUnder: boolean
  intensity: number
  part: 'intro' | 'mainA' | 'mainB' | 'fill' | 'fillLong' | 'break' | 'ending'
  /** The chord on the next downbeat, for runs and pushes into it. */
  nextChord: Chord | null
  /** Whether the bass guitarist is playing (the left hand then stays higher). */
  bassOn: boolean
  /** The previous right-hand voicing, for voice leading. */
  prevVoicing: number[]
  /** The previous bar already played this bar's first chord early (a push). */
  pushedIn: boolean
  seed: number
}

export interface KeysBar {
  notes: KeysNote[]
  /** The last right-hand voicing played, for the next bar. */
  voicing: number[]
  /** This bar pushed the next bar's first chord onto its last off-beat. */
  pushed: boolean
}

export const soundFor = (sound: KeysSound, feel: Feel): PlayedSound => (sound !== 'follow' ? sound : feel === 'praise' ? 'epiano' : 'piano')

/** The chord's pitch classes, at most four (the fifth goes first, as a player would drop it). */
export function chordTones(c: Chord): number[] {
  let iv = [...new Set(c.intervals.map((i) => i % 12))]
  if (iv.length > 4) iv = iv.filter((i) => i !== 7)
  if (iv.length > 4) iv = iv.slice(0, 4)
  return iv.map((i) => (c.root + i) % 12)
}

/**
 * A close right-hand voicing around middle C (bottom note F3–E4), choosing
 * the inversion closest to the previous voicing.
 */
export function voicing(c: Chord, prev: number[] = [], pcs: number[] = chordTones(c)): number[] {
  const candidates: number[][] = []
  for (let r = 0; r < pcs.length; r++) {
    const order = [...pcs.slice(r), ...pcs.slice(0, r)]
    const bottom = 53 + ((order[0] - 53 + 120) % 12) // 53 = F3
    const notes: number[] = []
    for (const pc of order) {
      let n = notes.length ? notes[notes.length - 1] + 1 : bottom
      while (((n % 12) + 12) % 12 !== pc) n++
      notes.push(n)
    }
    candidates.push(notes)
  }
  const target = prev.length ? prev : [60, 64, 67]
  const cost = (v: number[]): number => v.reduce((sum, n) => sum + Math.min(...target.map((p) => Math.abs(p - n))), 0) + (prev.length ? 0 : Math.abs(v[0] - 58))
  return candidates.sort((a, b) => cost(a) - cost(b))[0]
}

const inRange = (pc: number, low: number): number => low + ((((pc - low) % 12) + 12) % 12)

export function keysBar(i: KeysBarInput): KeysBar {
  const empty: KeysBar = { notes: [], voicing: i.prevVoicing, pushed: false }
  if (!i.chords.length) return empty
  const bpb = i.beatsPerBar
  const rand = seeded(i.seed)
  const bar = i.chords[((i.barIndex % i.chords.length) + i.chords.length) % i.chords.length]
  const segs = bar.map((chord, n) => ({ chord, s: (n * bpb) / bar.length, e: ((n + 1) * bpb) / bar.length }))
  const intensity = i.part === 'intro' ? Math.min(2, i.intensity) : i.intensity
  const vel = (accent: boolean, base = 0.38): number => Math.min(1, base + 0.09 * intensity + (accent ? 0.1 : 0))
  const keyboard = i.sound === 'piano' || i.sound === 'epiano'
  const out: KeysNote[] = []
  let prev = i.prevVoicing
  const voicings = segs.map((g) => (prev = voicing(g.chord, prev)))
  // The left hand: low octaves when there is no bass player, one note above the bass's register when there is.
  const leftHand = (c: Chord): number[] => (i.bassOn ? [inRange(c.bass, 48)] : intensity >= 3 ? [inRange(c.bass, 36), inRange(c.bass, 36) + 12] : [inRange(c.bass, 36)])

  // Pads and strings: a bed under each chord.
  const bed = (voice: KeysVoice, level: number, swell: boolean): void => {
    segs.forEach((g, n) => {
      const v = voicings[n]
      const notes = voice === 'strings' ? [...v.map((m) => m + 12), inRange(g.chord.bass, i.bassOn ? 48 : 43)] : [...v, inRange(g.chord.bass, i.bassOn ? 48 : 41)]
      if (voice === 'strings' && intensity >= 4) notes.push(v[v.length - 1] + 24)
      for (const midi of [...new Set(notes)]) out.push({ at: g.s, midi, length: g.e - g.s, velocity: level, voice, swell: swell || undefined })
    })
  }

  if (i.part === 'break') {
    // The drums drop out: the keys hold the chord softly and keep the song going.
    if (keyboard) {
      for (const midi of voicings[0]) out.push({ at: 0, midi, length: bpb, velocity: 0.35, voice: i.sound })
      if (i.padUnder) bed('pad', 0.3, false)
    } else bed(i.sound, 0.32, false)
    return { notes: out, voicing: voicings[voicings.length - 1], pushed: false }
  }

  if (i.part === 'ending') {
    const c = segs[0].chord
    const v = voicings[0]
    if (keyboard) {
      for (const midi of [...v, ...leftHand(c), v[v.length - 1] + 12]) out.push({ at: 0, midi, length: bpb, velocity: vel(true), voice: i.sound })
      if (i.padUnder) for (const midi of v) out.push({ at: 0, midi, length: bpb, velocity: 0.35, voice: 'pad' })
    } else for (const midi of [...v, inRange(c.bass, 41)]) out.push({ at: 0, midi, length: bpb, velocity: vel(true), voice: i.sound })
    return { notes: out, voicing: v, pushed: false }
  }

  const fill = i.part === 'fill' || i.part === 'fillLong'

  if (!keyboard) {
    bed(i.sound, vel(false, 0.3), fill)
    return { notes: out, voicing: voicings[voicings.length - 1], pushed: false }
  }
  if (i.padUnder) bed('pad', 0.22 + 0.04 * intensity, fill)

  // Where the right hand plays, by intensity.
  const beats = Array.from({ length: bpb }, (_, b) => b)
  const eighths = Array.from({ length: bpb * 2 }, (_, k) => k / 2)
  let hits: { at: number; accent: boolean; length?: number; single?: number; octave?: boolean }[]
  if (intensity <= 1) hits = segs.map((g) => ({ at: g.s, accent: true, length: g.e - g.s }))
  else if (intensity === 2) {
    // Chords on the changes, broken chords (arpeggios) between them, pedal held.
    hits = eighths.map((at, k) => (segs.some((g) => g.s === at) ? { at, accent: true, length: 2 } : { at, accent: false, single: k, length: 1.5 }))
  } else if (intensity === 3) {
    hits =
      i.sound === 'epiano'
        ? eighths.filter((at) => at % 2 === 0 || at % 2 === 1.5 || segs.some((g) => g.s === at)).map((at) => ({ at, accent: at % 2 === 0, length: at % 1 ? 0.4 : 0.9 }))
        : beats.map((at) => ({ at, accent: at % 2 === 0, length: 0.9 }))
  } else {
    const pattern = i.sound === 'epiano' ? eighths.filter((at) => at % 1 === 0 || (at * 2) % 4 === 3) : eighths
    hits = pattern.map((at) => ({ at, accent: at % 1 === 0, length: at % 1 ? 0.35 : 0.45, octave: intensity >= 5 && at % 1 === 0 }))
  }
  for (const g of segs) if (!hits.some((h) => h.at === g.s)) hits.push({ at: g.s, accent: true, length: 0.9 })
  hits.sort((a, b) => a.at - b.at)

  // Transitions: a run up into the next section, or a push of the next chord.
  const runStart = i.part === 'fillLong' ? bpb - 1.5 : bpb - 1
  const runs = fill && i.nextChord !== null
  const lastChord = segs[segs.length - 1].chord
  const push = !fill && intensity >= 4 && i.nextChord !== null && i.nextChord.symbol !== lastChord.symbol && rand() < 0.75
  const cut = runs ? runStart : push ? bpb - 0.5 : bpb
  hits = hits.filter((h) => h.at < cut - 1e-6 && !(i.pushedIn && h.at === 0))

  for (const h of hits) {
    const n = segs.findIndex((g) => h.at >= g.s - 1e-6 && h.at < g.e - 1e-6)
    const g = segs[n]
    const v = voicings[n]
    const length = Math.min(h.length ?? 0.9, cut - h.at)
    if (h.single !== undefined) {
      // Up through the chord to the octave and back down.
      const a = [...v, v[0] + 12]
      const period = 2 * (a.length - 1)
      const idx = h.single % period
      out.push({ at: h.at, midi: a[idx < a.length ? idx : period - idx], length, velocity: vel(false) - 0.08, voice: i.sound })
      continue
    }
    const v2 = h.octave ? [...v, v[v.length - 1] + 12] : v
    for (const midi of v2) out.push({ at: h.at, midi, length, velocity: vel(h.accent), voice: i.sound })
    if (h.at === g.s || (intensity >= 3 && h.at % 2 === 0 && h.accent)) {
      for (const midi of leftHand(g.chord)) out.push({ at: h.at, midi, length: Math.min(g.e - h.at, intensity <= 2 ? g.e - h.at : 1.5), velocity: vel(h.accent) - 0.05, voice: i.sound })
    }
  }

  let last = voicings[voicings.length - 1]
  if (runs) {
    // Up the next chord's tones from below, landing just before the downbeat.
    const next = voicing(i.nextChord!, last)
    const tones = chordTones(i.nextChord!)
    const count = i.part === 'fillLong' ? 9 : 6
    const startNote = next[0] - 12
    const run: number[] = []
    for (let n = startNote; run.length < count; n++) if (tones.includes(((n % 12) + 12) % 12)) run.push(n)
    const each = (bpb - runStart) / count
    run.forEach((midi, k) => out.push({ at: runStart + k * each, midi, length: each * 1.6, velocity: vel(false) - 0.1 + (k / count) * 0.2, voice: i.sound }))
  } else if (push) {
    const next = voicing(i.nextChord!, last)
    for (const midi of next) out.push({ at: bpb - 0.5, midi, length: 1.5, velocity: vel(true), voice: i.sound })
    for (const midi of leftHand(i.nextChord!)) out.push({ at: bpb - 0.5, midi, length: 1.5, velocity: vel(true) - 0.05, voice: i.sound })
    last = next
  }
  return { notes: out, voicing: last, pushed: push }
}
