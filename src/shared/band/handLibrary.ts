/** Sounds ready to play in the Keys Studio, each a set of layers made for a moment in a service. */
import type { HandSound } from './handKeys'
import { LAYERS, newLayer, type HandLayer, type HandScene } from './handPanel'

export const SHELVES = ['Prayer', 'Worship', 'Praise', 'African', 'Big', 'Synth'] as const
export type Shelf = (typeof SHELVES)[number]
export interface ReadySound {
  id: string
  name: string
  shelf: Shelf
  scene: HandScene
}

type Part = [HandSound, number, Partial<HandLayer>?]
const make = (shelf: Shelf, name: string, knob: number, ...parts: Part[]): ReadySound => ({
  id: name.toLowerCase().replace(/[^a-z]+/g, '-'),
  name,
  shelf,
  scene: { name, knob, layers: Array.from({ length: LAYERS }, (_, i) => (parts[i] ? newLayer(parts[i][0], { level: parts[i][1], ...parts[i][2] }) : null)) }
})

export const READY: ReadySound[] = [
  // First, so the piano on its own is one tap away.
  make('Worship', 'Just the Grand', 0.6, ['concert', 1, { space: 0.2 }]),

  make('Prayer', 'Still Waters', 0.35, ['pad', 0.85, { space: 0.6, width: 0.6, move: 'breathe' }], ['concert', 0.6, { space: 0.55 }], ['softChoir', 0.6, { space: 0.6, rise: true }]),
  make('Prayer', 'Upper Room', 0.4, ['softChoir', 0.9, { space: 0.7, width: 0.4 }], ['pad', 0.8, { space: 0.4 }], ['bells', 0.35, { space: 0.7, echo: 0.4, zone: 'high', rise: true }]),
  make('Prayer', 'Morning Mercy', 0.45, ['epiano', 0.8, { space: 0.45, width: 0.5, warmth: 0.3 }], ['pad', 0.6, { space: 0.5 }], ['glass', 0.4, { space: 0.6, rise: true, octave: 1 }]),
  make('Prayer', 'Secret Place', 0.3, ['concert', 0.75, { space: 0.6, warmth: 0.35 }], ['strings', 0.5, { space: 0.5, move: 'breathe' }]),
  make('Prayer', 'Falling Rain', 0.45, ['kalimba', 0.6, { space: 0.6, echo: 0.55, pattern: 'sparkle' }], ['pad', 0.8, { space: 0.55, width: 0.5 }], ['softChoir', 0.5, { space: 0.6, rise: true }]),
  make('Prayer', 'Candlelight', 0.35, ['dream', 0.7, { space: 0.55, echo: 0.3 }], ['pad', 0.7, { space: 0.5, move: 'sway' }], ['sub', 0.4, { zone: 'low' }]),

  make('Worship', 'Piano and Pad', 0.55, ['concert', 0.95, { space: 0.3 }], ['pad', 0.55, { space: 0.45, width: 0.5, rise: true }]),
  make('Worship', 'Holy Ground', 0.55, ['concert', 0.85, { space: 0.4 }], ['strings', 0.6, { space: 0.4 }], ['choir', 0.5, { space: 0.5, rise: true }]),
  make('Worship', 'Rolling River', 0.55, ['concert', 0.8, { space: 0.35, pattern: 'roll' }], ['pad', 0.7, { space: 0.4, width: 0.5 }], ['strings', 0.5, { space: 0.4, rise: true }]),
  make('Worship', 'Lifted Hands', 0.65, ['epiano', 0.8, { space: 0.3, width: 0.6 }], ['strings', 0.55, { space: 0.4 }], ['shimmer', 0.45, { space: 0.6, rise: true }]),
  make('Worship', 'Echoes of Grace', 0.6, ['concert', 0.7, { space: 0.35, echo: 0.6 }], ['pad', 0.75, { space: 0.5, move: 'open' }], ['sub', 0.5, { zone: 'low' }]),
  make('Worship', 'Chapel Organ', 0.5, ['organ', 0.75, { space: 0.45 }], ['softChoir', 0.5, { space: 0.5, rise: true }]),
  make('Worship', 'Glass Sea', 0.55, ['glass', 0.85, { space: 0.55, echo: 0.35, width: 0.5 }], ['pad', 0.8, { space: 0.45 }], ['bells', 0.35, { space: 0.6, pattern: 'sparkle', rise: true }]),
  make('Worship', 'Living Water', 0.6, ['dream', 0.85, { space: 0.45, echo: 0.45, pattern: 'wave' }], ['strings', 0.75, { space: 0.4, width: 0.3 }], ['sub', 0.65, { zone: 'low' }]),

  make('Praise', 'Joyful Noise', 0.75, ['concert', 1, { space: 0.15 }], ['organ', 0.55, { space: 0.2 }], ['brass', 0.5, { zone: 'high', space: 0.2, rise: true }]),
  make('Praise', 'Praise Drive', 0.75, ['concert', 0.95, { space: 0.15, pattern: 'drive' }], ['organ', 0.5, { space: 0.2 }], ['sub', 0.6, { zone: 'low', pattern: 'octaves' }]),
  make('Praise', 'Dance Again', 0.75, ['pad', 0.8, { space: 0.25, width: 0.5, move: 'pulse' }], ['lead', 0.45, { echo: 0.4, space: 0.2, zone: 'high', pattern: 'ripple' }], ['sub', 0.65, { zone: 'low', pattern: 'octaves' }]),
  make('Praise', 'Off the Beat', 0.65, ['organ', 1, { space: 0.2, pattern: 'bounce' }], ['concert', 0.85, { space: 0.15, pattern: 'bounce' }], ['sub', 0.75, { zone: 'low' }]),
  make('Praise', 'Brass Shout', 0.8, ['brass', 0.85, { space: 0.25, warmth: 0.25 }], ['concert', 0.7, { space: 0.15 }], ['sub', 0.55, { zone: 'low' }]),
  make('Praise', 'Eighty-Eight', 0.7, ['epiano', 0.9, { width: 0.8, warmth: 0.45, space: 0.2 }], ['lead', 0.4, { zone: 'high', echo: 0.35, space: 0.25, rise: true }]),

  make('African', 'Kora Garden', 0.6, ['kora', 1, { space: 0.35, echo: 0.25, pattern: 'highlife' }], ['pad', 0.68, { space: 0.4, width: 0.4 }], ['choir', 0.4, { space: 0.4, rise: true }]),
  make('African', 'Highlife Sunday', 0.7, ['epiano', 1, { space: 0.2, width: 0.4, pattern: 'highlife' }], ['organ', 0.6, { space: 0.2 }], ['sub', 0.7, { zone: 'low', pattern: 'octaves' }]),
  make('African', 'Village Dawn', 0.5, ['kalimba', 0.8, { space: 0.4, echo: 0.3 }], ['softChoir', 0.6, { space: 0.5 }], ['kora', 0.4, { space: 0.4, pattern: 'sparkle', rise: true }]),
  make('African', 'Township Choir', 0.65, ['choir', 0.85, { space: 0.35, width: 0.3 }], ['organ', 0.45, { space: 0.25 }], ['sub', 0.5, { zone: 'low' }]),
  make('African', 'Thumb Dance', 0.7, ['kalimba', 0.8, { space: 0.25, echo: 0.3, pattern: 'highlife' }], ['kora', 0.6, { space: 0.25, pattern: 'octaves' }], ['pad', 0.5, { space: 0.35, move: 'pulse' }]),

  make('Big', 'Heaven Opens', 0.85, ['choir', 0.8, { space: 0.55, width: 0.4 }], ['strings', 0.7, { space: 0.45 }], ['shimmer', 0.55, { space: 0.6, rise: true }], ['sub', 0.6, { zone: 'low' }]),
  make('Big', 'King of Glory', 0.9, ['concert', 1, { space: 0.3 }], ['brass', 0.6, { space: 0.35, rise: true }], ['choir', 0.65, { space: 0.45 }], ['sub', 0.65, { zone: 'low' }]),
  make('Big', 'Cathedral', 0.8, ['pipes', 1, { space: 0.65 }], ['choir', 0.7, { space: 0.6, rise: true }]),
  make('Big', 'Wall of Praise', 0.9, ['pad', 1, { width: 0.8, warmth: 0.4, space: 0.35, move: 'pulse' }], ['strings', 0.8, { space: 0.4 }], ['lead', 0.55, { pattern: 'ripple', echo: 0.4, space: 0.3, zone: 'high', rise: true }], ['sub', 0.85, { zone: 'low' }]),
  make('Big', 'Final Amen', 0.85, ['pipes', 0.7, { space: 0.55 }], ['concert', 0.8, { space: 0.35 }], ['strings', 0.6, { space: 0.45 }], ['bells', 0.4, { space: 0.55, zone: 'high', rise: true }]),

  make('Synth', 'Eighties Ballad', 0.6, ['ballad', 1, { space: 0.35, width: 0.2 }], ['analog', 0.5, { space: 0.4 }], ['velvet', 0.4, { space: 0.4, rise: true }]),
  make('Synth', 'Nineties Worship', 0.6, ['bright', 0.95, { space: 0.35 }], ['concert', 0.55, { space: 0.3 }], ['air', 0.6, { space: 0.45, rise: true }]),
  make('Synth', 'Crystal River', 0.55, ['crystal', 0.8, { space: 0.55, echo: 0.4 }], ['air', 0.8, { space: 0.5 }], ['pulse', 0.35, { zone: 'low', octave: -1, bright: 0.35 }]),
  make('Synth', 'Slow Sunrise', 0.5, ['analog', 1, { space: 0.45, attack: 0.72, release: 0.7 }], ['air', 0.6, { space: 0.5, octave: 1, rise: true }], ['sub', 0.45, { zone: 'low' }]),
  make('Synth', 'Trumpet Call', 0.75, ['fanfare', 0.95, { space: 0.3 }], ['analog', 0.5, { space: 0.3 }], ['pulse', 0.55, { zone: 'low' }]),
  make('Synth', 'Soaring', 0.7, ['glide', 0.8, { zone: 'high', space: 0.35, echo: 0.4 }], ['velvet', 0.75, { space: 0.4 }], ['pulse', 0.5, { zone: 'low' }]),
  make('Synth', 'Velvet Night', 0.5, ['velvet', 0.95, { space: 0.5, move: 'breathe' }], ['ballad', 0.7, { space: 0.45 }]),
  make('Synth', 'Neon Praise', 0.75, ['bright', 0.8, { space: 0.2, pattern: 'bounce' }], ['analog', 0.7, { space: 0.25, move: 'pulse' }], ['pulse', 0.75, { zone: 'low', pattern: 'octaves' }], ['fanfare', 0.45, { zone: 'high', space: 0.25, rise: true }])
]
