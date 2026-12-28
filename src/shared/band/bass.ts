/**
 * The virtual bass guitarist: what to play in one bar, from the section's
 * chords, the drummer's kick pattern for that bar, the style and intensity.
 * Pure and seeded, so the same bar always plays the same way in tests.
 */
import { seeded } from '../ai/random'
import type { Feel } from '../groove'
import { chordAt, type Chord } from './harmony'
import type { BassStyle } from './settings'

export type BassTone = 'finger' | 'slap' | 'pick'
export type PlayedStyle = Exclude<BassStyle, 'follow'>

export interface BassNote {
  /** Beats from the start of the bar. */
  at: number
  midi: number
  /** Beats held. */
  length: number
  velocity: number
  tone: BassTone
  /** Slide up into the note from this many semitones below. */
  slideFrom?: number
}

export interface BassBarInput {
  /** The section's chords, one array per bar (parseChordLine). */
  chords: Chord[][]
  /** Bar within the section, 0-based. */
  barIndex: number
  beatsPerBar: number
  stepsPerBeat: number
  swing: number
  /** Steps in this bar where the kick drum plays, with its velocity. */
  kick: { step: number; velocity: number }[]
  style: PlayedStyle
  intensity: number
  /** What the drummer plays this bar. */
  part: 'intro' | 'mainA' | 'mainB' | 'fill' | 'fillLong' | 'break' | 'ending'
  /** The chord on the next downbeat (next bar or next section), for runs into it. */
  nextChord: Chord | null
  seed: number
}

/** Low E (MIDI 28) up to D#2: the register a bass player lives in. */
export const bassMidi = (pitchClass: number): number => 28 + ((pitchClass - 4 + 12) % 12)

export const styleFor = (style: BassStyle, feel: Feel): PlayedStyle => (style !== 'follow' ? style : feel === 'praise' ? 'gospel' : 'finger')

const TONE: Record<PlayedStyle, BassTone> = { finger: 'finger', gospel: 'finger', slap: 'slap', african: 'pick' }

export function bassBar(i: BassBarInput): BassNote[] {
  if (!i.chords.length || i.part === 'break') return []
  const bpb = i.beatsPerBar
  const rand = seeded(i.seed)
  const tone = TONE[i.style]
  const vel = (accent: boolean): number => Math.min(1, 0.5 + 0.07 * i.intensity + (accent ? 0.12 : 0))
  const chordAtBeat = (beat: number): Chord => chordAt(i.chords, i.barIndex, Math.min(bpb - 1e-6, beat), bpb)!
  const rootOf = (c: Chord): number => bassMidi(c.bass)
  const posOf = (step: number): number => {
    const s = step % i.stepsPerBeat
    const swung = i.stepsPerBeat % 2 === 0 && s % 2 === 1 ? i.swing : 0
    return (step + swung) / i.stepsPerBeat
  }

  // The ending: one long root under the drummer's final hit.
  if (i.part === 'ending') return [{ at: 0, midi: rootOf(chordAtBeat(0)), length: bpb, velocity: vel(true), tone }]

  // Where the chord changes inside the bar: the bass always states a new chord.
  const bar = i.chords[((i.barIndex % i.chords.length) + i.chords.length) % i.chords.length]
  const changes = bar.map((_, n) => (n * bpb) / bar.length)

  let notes: { at: number; accent: boolean; interval?: number; length?: number; v?: number }[] = []

  if (i.style === 'african') {
    // A moving ostinato: root, fifth and octave around the beat; the kick's "one" is shared.
    // Answer the two-bar motif with a shorter syncopation, then leave room for fills.
    const phrase=bpb===4 && bar.length===1 && i.intensity>=3 ? i.barIndex%4 : 0
    const shape4 = phrase===1 ? [
      {at:0,interval:0},{at:.75,interval:12},{at:1.5,interval:7},{at:2.5,interval:0},{at:3.25,interval:7}
    ] : phrase===2 ? [
      {at:0,interval:0},{at:1,interval:7},{at:1.75,interval:12},{at:2.5,interval:7},{at:3.5,interval:0}
    ] : phrase===3 ? [
      {at:0,interval:0},{at:1.5,interval:7},{at:2.25,interval:12},{at:3,interval:0}
    ] : [
      { at: 0, interval: 0 },
      { at: 1.5, interval: 7 },
      { at: 2, interval: 12 },
      { at: 3, interval: 7 },
      { at: 3.5, interval: 0 }
    ]
    const shape3 = [
      { at: 0, interval: 0 },
      { at: 1.5, interval: 7 },
      { at: 2, interval: 12 },
      { at: 2.5, interval: 7 }
    ]
    const shape = (bpb % 3 === 0 ? shape3 : shape4).map((n) => ({ ...n, at: n.at * (bpb % 3 === 0 ? bpb / 3 : bpb / 4) }))
    notes = shape.filter((n) => n.at < bpb).map((n) => ({ ...n, accent: n.at === 0 }))
    if (i.intensity >= 4) notes.push({ at: bpb - 0.25, accent: false, interval: 0 })
    if (i.intensity <= 1) notes = notes.filter((n) => n.at === 0 || changes.includes(n.at))
  } else {
    // Kick and bass together: a note on every kick, and on every chord change.
    const kicks = i.kick.map((k) => ({ at: posOf(k.step), v: k.velocity }))
    const lockToKick = i.intensity >= 2 || i.part === 'fill' || i.part === 'fillLong'
    const points = new Map<number, { at: number; accent: boolean; v?: number }>()
    points.set(0, { at: 0, accent: true })
    for (const at of changes) points.set(at, { at, accent: at === 0 })
    if (lockToKick) for (const k of kicks) points.set(k.at, { at: k.at, accent: k.at === 0, v: k.v })
    notes = [...points.values()]

    if (i.style === 'slap') {
      // Thumb on the kick and chord changes, pops on the off-beats of 2 and 4 (an octave up).
      for (let b = 1; b < bpb; b += 2) if (i.intensity >= 2) notes.push({ at: b + 0.5, accent: false, interval: 12, length: 0.25 })
      if (i.intensity >= 4) for (let b = 0; b < bpb; b += 2) notes.push({ at: b + 0.75, accent: false, interval: 12, length: 0.2 })
    }
    if (i.intensity >= 4 && i.style !== 'slap') {
      // More drive: the fifth or octave on beats with no note.
      for (let b = 1; b < bpb; b++) if (!notes.some((n) => Math.floor(n.at) === b)) notes.push({ at: b, accent: false, interval: rand() < 0.5 ? 7 : 12 })
    }
  }

  // Resolve pitches and lengths.
  notes.sort((a, b) => a.at - b.at)
  const unique = notes.filter((n, k) => k === 0 || Math.abs(n.at - notes[k - 1].at) > 1e-6)
  let out: BassNote[] = unique.map((n, k) => {
    const chord = chordAtBeat(n.at)
    const root = rootOf(chord)
    const interval = n.interval ?? 0
    let midi = root + interval
    // A fifth or octave from a chord that has none (e.g. a diminished chord) uses the chord's own tones.
    if (interval === 7 && !chord.intervals.includes(7)) midi = root + (chord.intervals.find((x) => x >= 6 && x <= 8) ?? 0)
    if (midi > 52) midi -= 12
    const nextAt = unique[k + 1]?.at ?? bpb
    const gap = nextAt - n.at
    const sustain = i.intensity <= 2 && tone === 'finger' ? 0.97 : tone === 'slap' ? 0.55 : 0.85
    return {
      at: n.at,
      midi,
      length: n.length ?? Math.max(0.15, gap * sustain),
      velocity: Math.min(1, n.v !== undefined ? 0.55 * vel(n.accent) + 0.45 * n.v : vel(n.accent)),
      tone
    }
  })

  if(i.style==='african' && bpb===4 && i.intensity>=3){
    for(const note of out){
      if(note.at===0)continue
      const strong=i.kick.some(k=>Math.abs(posOf(k.step)-note.at)<.04)
      note.velocity*=strong?.96:.78+rand()*.12
      note.length*=strong?.96:.64+rand()*.21
    }
    const pickup=out[out.length-1]
    if(bar.length===1 && i.nextChord && pickup && pickup.at>=3 && i.barIndex%4===3 && i.part!=='fill' && i.part!=='fillLong'){
      pickup.midi=bassMidi(i.nextChord.bass)+1
      pickup.at=3.5
      pickup.length=.37
    }
  }
  // Gospel runs: walk up into the next chord in the last beat when it changes.
  const lastChord = chordAtBeat(bpb - 0.01)
  const runs = i.style === 'gospel' || i.part === 'fill' || i.part === 'fillLong'
  if (runs && i.nextChord && i.intensity >= 2 && i.nextChord.bass !== lastChord.bass) {
    const target = bassMidi(i.nextChord.bass)
    const long = i.part === 'fillLong'
    const steps = long ? [-7, -5, -4, -3, -2, -1] : i.intensity >= 4 ? [-5, -3, -2, -1] : [-5, -3, -1]
    const start = bpb - (long ? 1.5 : 1)
    const each = (bpb - start) / steps.length
    out = out.filter((n) => n.at < start - 1e-6)
    if (out.length) out[out.length - 1].length = Math.min(out[out.length - 1].length, start - out[out.length - 1].at)
    steps.forEach((d, k) => {
      let midi = target + d
      if (midi < 28) midi += 12
      out.push({ at: start + k * each, midi, length: each * 0.9, velocity: vel(false) - 0.05 + k * 0.02, tone })
    })
  } else if (i.style === 'gospel' && out.length && i.intensity >= 3 && rand() < 0.35) {
    out[0].slideFrom = 2
  }
  return out
}

/** The kick steps of a pattern bar at an intensity: what the bass locks to. */
export function kickSteps(
  pattern: { bars: number; tracks: { instrument: string; minIntensity: number; maxIntensity: number; steps: number[] }[] } | undefined,
  patternBar: number,
  stepsPerBar: number,
  intensity: number
): { step: number; velocity: number }[] {
  if (!pattern) return []
  const bar = ((patternBar % pattern.bars) + pattern.bars) % pattern.bars
  const out = new Map<number, number>()
  for (const t of pattern.tracks) {
    if (t.instrument !== 'kick' || intensity < t.minIntensity || intensity > t.maxIntensity) continue
    for (let s = 0; s < stepsPerBar; s++) {
      const v = t.steps[bar * stepsPerBar + s]
      if (v > 0) out.set(s, Math.max(out.get(s) ?? 0, v))
    }
  }
  return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([step, velocity]) => ({ step, velocity }))
}
