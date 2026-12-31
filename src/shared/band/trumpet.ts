/**
 * The Trumpet Studio's music: its valves, its sounds, and the phrases that suit
 * it. What it shares with the saxophones is in sax.ts.
 */
import { EFFECTS, PHRASES, saxOf, set, type Effect, type PhraseId, type SaxSound, type TrumpetId } from './sax'

/** The open notes of the tube, as written. */
const OPEN = [60, 67, 72, 76, 79, 84, 88]
/** Which valves lower it by so many semitones. */
const DOWN = [[], [2], [1], [1, 2], [2, 3], [1, 3], [1, 2, 3]]
/** The valves pressed for a note, as a player is taught. */
export function valves(id: TrumpetId, midi: number): number[] {
  const written = midi + saxOf(id).up
  const from = OPEN.find((o) => o >= written) ?? OPEN.at(-1)!
  return DOWN[Math.max(0, Math.min(6, from - written))]
}

export const TRUMPET_PHRASES: { id: PhraseId; name: string }[] = PHRASES.map((p) => (p.id === 'run' ? { id: 'fanfare', name: 'Fanfare' } : p))
export const TRUMPET_EFFECTS: Effect[] = [EFFECTS[0], { id: 'wah', name: 'Wah', color: '#ff6a48' }, EFFECTS[2], EFFECTS[3]]

export const TRUMPET_SOUNDS: SaxSound[] = [
  { id: 'glory', name: 'Glory', tint: '#ffc56a', feel: 'worship', setup: set('open', 0.45, { vibrato: 0.35, echo: 0.24, reverb: 0.62 }) },
  { id: 'jubilee', name: 'Praise horns', tint: '#ff9a4a', feel: 'praise', setup: set('open', 0.66, { vibrato: 0.18, reverb: 0.28 }, 3) },
  { id: 'highlife', name: 'Highlife', tint: '#5fe0b0', feel: 'highlife', setup: set('open', 0.58, { vibrato: 0.25, reverb: 0.26 }, 2) },
  { id: 'gospel', name: 'Gospel', tint: '#ff7a55', feel: 'gospel', setup: set('open', 0.6, { vibrato: 0.4, reverb: 0.36 }) },
  { id: 'silver', name: 'Silver', tint: '#a9d8ff', feel: 'highlife', setup: set('straight', 0.5, { vibrato: 0.25, reverb: 0.4 }) },
  { id: 'parade', name: 'Parade', tint: '#8fb4ff', feel: 'praise', setup: set('straight', 0.6, { vibrato: 0.15, reverb: 0.26 }, 3) },
  { id: 'prayer', name: 'Prayer', tint: '#c9e6ff', feel: 'worship', setup: set('straight', 0.34, { vibrato: 0.35, echo: 0.34, reverb: 0.7 }) },
  { id: 'midnight', name: 'Midnight', tint: '#b48bff', feel: 'smooth', setup: set('harmon', 0.4, { vibrato: 0.3, echo: 0.3, reverb: 0.55 }) },
  { id: 'wah', name: 'Wah', tint: '#ff7ac8', feel: 'gospel', setup: set('harmon', 0.55, { vibrato: 0.3, wah: 0.75, reverb: 0.34 }) },
  { id: 'dusk', name: 'Dusk duet', tint: '#8f9bff', feel: 'smooth', setup: set('harmon', 0.36, { vibrato: 0.35, reverb: 0.6 }, 2) }
]
