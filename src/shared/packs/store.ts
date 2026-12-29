/**
 * The packs that come with Levora. All of it is original: kits shaped from
 * Levora's own drums, programmed grooves and layered keys sounds.
 *
 * As in grooveLibrary.ts, the patterns are written in the spirit of each
 * style. They are not recordings of anyone's playing, and players of each
 * tradition should still review them.
 *
 * Notation: see grooveLibrary.ts. Never change the short name of a part that
 * has shipped; raise the pack's version when its parts change.
 */
import type { HandSound } from '../band/handKeys'
import { LAYERS, newLayer, type HandLayer } from '../band/handPanel'
import { grooveFromSpec, type Row } from '../builtinGrooves'
import type { GenreId, Groove, StepsPerBeat } from '../groove'
import { createKit, type InstrumentId, type Kit } from '../kit'
import type { TimeSignature } from '../types'
import { STORE_PREFIX, sanitizePack, type Mood, type Pack, type PackSound } from './pack'

/** Tune in semitones, then loudness, ring and place where they differ from the built-in kit. */
type Shape = Partial<Record<InstrumentId, [tune: number, volume?: number, decay?: number, pan?: number]>>
function kit(name: string, shape: Shape): Kit {
  const k = createKit(short(name), name)
  for (const [id, [tune, volume, decay, pan]] of Object.entries(shape) as [InstrumentId, [number, number?, number?, number?]][]) {
    const i = k.instruments[id]
    k.instruments[id] = { ...i, tune, volume: volume ?? i.volume, decay: decay ?? i.decay, pan: pan ?? i.pan }
  }
  return k
}
const short = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

function groove(name: string, genre: GenreId, meter: TimeSignature, bpm: number, description: string, mainA: Row[], mainB: Row[], more: { swing?: number; steps?: StepsPerBeat; bars?: number } = {}): Groove {
  const compound = meter === '6/8' || meter === '12/8'
  return {
    ...grooveFromSpec({
      key: short(name), name, genre, timeSignature: meter, feel: bpm >= (compound ? 80 : 90) ? 'praise' : 'worship', bpm,
      stepsPerBeat: more.steps ?? (compound ? 2 : 4), swing: more.swing, description, mainABars: more.bars, mainA, mainB
    }),
    id: short(name)
  }
}

type Part = [HandSound, number, Partial<HandLayer>?]
const sound = (name: string, knob: number, ...parts: Part[]): PackSound => ({
  id: short(name), name,
  scene: { name, knob, layers: Array.from({ length: LAYERS }, (_, i) => (parts[i] ? newLayer(parts[i][0], { level: parts[i][1], ...parts[i][2] }) : null)) }
})

const pack = (name: string, mood: Mood, cover: number, about: string, chords: string, parts: Partial<Pick<Pack, 'kits' | 'grooves' | 'sounds'>>): Pack =>
  sanitizePack({ id: STORE_PREFIX + short(name), version: 1, name, mood, cover, about, maker: 'Levora', chords, ...parts })

export const STORE: Pack[] = [
  pack('Lagos High Praise', 'High Praise', 0, 'Fast, bright and joyful. For the moment the whole church is on its feet.', 'G | C | D | G | Em | C | D | G', {
    kits: [kit('Lagos Bright', {
      kick: [2, 0.95, 0.5], snare: [4, 0.95, 0.6], rim: [3, 0.85], hatClosed: [2, 0.8, 0.8], hatOpen: [2, 0.8, 0.6], tomHigh: [4, 0.9, 0.6], tomMid: [4, 0.9, 0.6], tomFloor: [3, 0.9, 0.65],
      crash: [1, 0.8, 0.75], ride: [2, 0.75, 0.7], cowbell: [2, 0.9], tambourine: [1, 0.95], shaker: [1, 0.95]
    })],
    grooves: [
      groove('Third Mainland', 'nigerian', '4/4', 142, 'Racing praise: kick on every beat, the bell talking over the top.', [
        ['kick', '9... 8... 9... 8..6'], ['snare', '.... 9... .... 9.4.'], ['hatOpen', '..7. ..7. ..7. ..7.'], ['cowbell', '7..7 ..7. .7.7 ....', 2], ['shaker', '5353 5353 5353 5353', 3]
      ], [
        ['kick', 'X... 9..6 X... 9.7.'], ['snare', '...4 9..4 ...4 9.55'], ['hatOpen', '..8. ..8. ..8. ..8.'], ['cowbell', '8..8 ..8. .8.8 ..6.'], ['tambourine', '7575 7575 7575 7575'], ['crash', 'X... .... .... ....', 5]
      ]),
      groove('Owambe Sunday', 'yoruba', '4/4', 118, 'Party praise with rolling toms that answer the singers. Juju-inspired.', [
        ['kick', '9... ..6. 8... ....'], ['snare', '.... 8..3 .... 8...'], ['hatClosed', '7.57 .57. 7.57 .57.'], ['tomHigh', '..6. .... ...6 ....', 2], ['tomFloor', '.... ..6. .... .67.', 2], ['shaker', '6464 6464 6464 6464', 3]
      ], [
        ['kick', '9..5 ..7. 9... ..6.'], ['snare', '.... 9..4 ..4. 9..4'], ['hatClosed', '8.68 .68. 8.68 .68.'], ['tomHigh', '..7. .7.. ...7 .7..'], ['tomFloor', '.... ..7. .7.. .78.'], ['cowbell', '7.7. .7.7 .7.7 .7..'], ['tambourine', '.... 7... .... 7...']
      ]),
      groove('Jump and Shout', 'nigerian', '4/4', 132, 'Two steps and a jump: a stop-and-go kick made for dancing.', [
        ['kick', '9..9 .... 9..9 ....'], ['snare', '.... 9... .... 9..5'], ['hatClosed', '7.7. 7.7. 7.7. 7.7.'], ['hatOpen', '.... ...7 .... ....', 2], ['tambourine', '.... 7... .... 7...', 3]
      ], [
        ['kick', 'X..9 ..7. X..9 ..7.'], ['snare', '.... X... .... X.66'], ['hatOpen', '..8. ..8. ..8. ..8.'], ['tomFloor', '7..7 .... 7..7 ....'], ['tambourine', '7575 7575 7575 7575'], ['cowbell', '8... 8... 8... 8...', 5]
      ])
    ],
    sounds: [
      sound('Lagos Keys', 0.75, ['epiano', 1, { width: 0.4, space: 0.15, pattern: 'highlife' }], ['organ', 0.55, { space: 0.15 }], ['sub', 0.65, { zone: 'low' }]),
      sound('Horn Section', 0.8, ['brass', 0.9, { space: 0.2, pattern: 'drive' }], ['concert', 0.75, { space: 0.15 }], ['sub', 0.6, { zone: 'low' }]),
      sound('Hands in the Air', 0.8, ['organ', 0.9, { space: 0.2, pattern: 'bounce' }], ['choir', 0.55, { space: 0.35, rise: true }], ['concert', 0.8, { space: 0.15 }])
    ]
  }),

  pack('Midnight Prayer', 'Prayer', 1, 'Quiet and deep, for the hours when nobody wants to go home.', 'D | Bm | G | A | D/F# | G | Bm | A', {
    kits: [kit('Night Watch', {
      kick: [-3, 0.75, 0.8], snare: [-4, 0.5, 0.7], rim: [-2, 0.7], hatClosed: [-2, 0.5, 0.7], hatOpen: [-2, 0.45], hatPedal: [-2, 0.5], tomHigh: [-3, 0.65], tomMid: [-3, 0.65], tomFloor: [-4, 0.75],
      crash: [-3, 0.45], crash2: [-3, 0.45], ride: [-3, 0.6], splash: [-3, 0.4], tambourine: [-2, 0.4], shaker: [-1, 0.55]
    })],
    grooves: [
      groove('Lamp Still Burning', 'prophetic', '4/4', 58, 'Almost nothing: a soft kick and a brushed cymbal, room for prayer.', [
        ['ride', '4... 3... 4... 3...'], ['kick', '6... .... .... ....'], ['kick', '.... .... ..5. ....', 3], ['rim', '.... .... 5... ....', 2], ['shaker', '..2. ..2. ..2. ..2.', 3]
      ], [
        ['ride', '6.4. 5.4. 6.4. 5.4.'], ['kick', '8... .... ..6. ....'], ['snare', '.... .... 7... ....'], ['tomFloor', '5... .... 5... ..4.']
      ]),
      groove('Deep Calls to Deep', 'prophetic', '6/8', 54, 'A slow swell in six, floor tom like a heartbeat.', [
        ['ride', '5. 3. 4. 4. 3. 4.'], ['kick', '7. .. .. .. .. 4.'], ['rim', '.. .. .. 5. .. ..', 2, 3], ['snare', '.. .. .. 6. .. ..', 4], ['tomFloor', '5. .. .. 4. .. ..', 3]
      ], [
        ['ride', '7. 5. 5. 6. 5. 5.'], ['kick', '9. .. .. .. .. 6.'], ['snare', '.. .. .. 8. .. ..'], ['tomFloor', '7. .. 5. 6. .. 5.'], ['crash', '8. .. .. .. .. ..', 5]
      ]),
      groove('Watch Night', 'contemporary', '4/4', 66, 'Cross-stick and shaker that open slowly into a full, warm groove.', [
        ['hatClosed', '4... 3... 4... 3...'], ['shaker', '32.2 32.2 32.2 32.2', 2], ['kick', '7... ...4 6... ....'], ['rim', '.... 6... .... 6...', 1, 3], ['snare', '.... 7... .... 7...', 4]
      ], [
        ['ride', '7... 6... 7... 6...'], ['hatPedal', '.... 5... .... 5...'], ['kick', '8... ...5 7.5. ....'], ['snare', '.... 8... .... 8..3'], ['shaker', '43.3 43.3 43.3 43.3']
      ])
    ],
    sounds: [
      sound('Watchman', 0.35, ['pad', 0.9, { space: 0.65, width: 0.6, move: 'breathe' }], ['concert', 0.5, { space: 0.6, warmth: 0.4 }], ['sub', 0.4, { zone: 'low' }]),
      sound('Before Dawn', 0.35, ['softChoir', 0.75, { space: 0.7 }], ['glass', 0.45, { space: 0.6, echo: 0.3, octave: 1 }], ['pad', 0.65, { space: 0.5 }]),
      sound('Still Small Voice', 0.3, ['concert', 0.7, { space: 0.65, warmth: 0.45, echo: 0.2 }], ['softChoir', 0.4, { space: 0.7, rise: true }])
    ]
  }),

  pack('Sunday Gospel', 'High Praise', 2, 'Organ, big drums and a choir behind you. American gospel feel.', 'C | Am7 | F | G7 | C | F | Dm7 | G7', {
    kits: [kit('Gospel Room', {
      kick: [-1, 1, 0.7], snare: [2, 1, 0.8], rim: [1, 0.85], hatClosed: [0, 0.85, 0.7], hatOpen: [0, 0.8, 0.8], tomHigh: [1, 1], tomMid: [0, 1], tomFloor: [-2, 1], crash: [0, 0.95], crash2: [2, 0.95], ride: [1, 0.9], tambourine: [0, 1]
    })],
    grooves: [
      groove('Amen Corner', 'american', '4/4', 96, 'Laid-back church pocket with ghost notes between the claps.', [
        ['hatClosed', '7.57 7.5. 7.57 7.5.'], ['kick', '9... ..7. ..8. ....'], ['snare', '.... 9... .... 9...'], ['snare', '..2. ...3 .2.. ..3.', 3], ['tambourine', '.... 6... .... 6...', 3]
      ], [
        ['ride', '8.68 8.6. 8.68 8.6.'], ['kick', 'X..6 ..8. .69. ....'], ['snare', '..3. X..3 .3.. X.4.'], ['hatPedal', '.... 6... .... 6...'], ['tambourine', '6464 8464 6464 8464']
      ], { swing: 0.22 }),
      groove('Shout It Out', 'american', '4/4', 156, 'Full-speed shout music. Hold on.', [
        ['kick', '9... 9... 9... 9...'], ['snare', '..8. ..8. ..8. ..8.'], ['hatClosed', '7... 7... 7... 7...'], ['tambourine', '7575 7575 7575 7575', 2]
      ], [
        ['kick', 'X.6. X... X.6. X...'], ['snare', '..9. ..9. ..9. .59.'], ['hatOpen', '..8. ..8. ..8. ..8.'], ['ride', '8... 8... 8... 8...'], ['tambourine', '8686 8686 8686 8686'], ['crash', 'X... .... .... ....', 5]
      ]),
      groove('Slow Altar', 'american', '12/8', 62, 'A twelve-eight ballad that climbs to a shout and back.', [
        ['hatClosed', '7. 4. 5. 6. 4. 5. 7. 4. 5. 6. 4. 5.'], ['kick', '8. .. .. .. .. 5. 7. .. .. .. .. ..'], ['rim', '.. .. .. 6. .. .. .. .. .. 6. .. ..', 1, 2], ['snare', '.. .. .. 8. .. .. .. .. .. 8. .. ..', 3]
      ], [
        ['ride', '8. 5. 6. 7. 5. 6. 8. 5. 6. 7. 5. 6.'], ['kick', 'X. .. .. .. .. 7. 9. .. 6. .. .. ..'], ['snare', '.. .. .. X. .. .. .. .. .. X. .5 .6'], ['crash', '9. .. .. .. .. .. .. .. .. .. .. ..', 5], ['hatPedal', '.. .. .. 6. .. .. .. .. .. 6. .. ..']
      ])
    ],
    sounds: [
      sound('Sunday Organ', 0.7, ['organ', 1, { space: 0.25 }], ['concert', 0.6, { space: 0.15 }], ['sub', 0.45, { zone: 'low' }]),
      sound('Mass Choir', 0.75, ['choir', 0.95, { space: 0.4, width: 0.4 }], ['concert', 0.85, { space: 0.2 }], ['organ', 0.45, { space: 0.25, rise: true }]),
      sound('Altar Call', 0.45, ['epiano', 0.85, { space: 0.4, width: 0.6, warmth: 0.4 }], ['strings', 0.5, { space: 0.5, rise: true }], ['organ', 0.3, { space: 0.4 }])
    ]
  }),

  pack('Highlife Joy', 'African', 3, 'Sweet, rolling and light on its feet. For thanksgiving and dancing offerings.', 'F | Bb | C | F | Dm | Bb | C7 | F', {
    kits: [kit('Highlife Snap', {
      kick: [3, 0.85, 0.45], snare: [5, 0.8, 0.5], rim: [4, 0.95, 0.7], hatClosed: [1, 0.8, 0.6], hatOpen: [1, 0.7, 0.5], tomHigh: [5, 0.9, 0.7], tomMid: [5, 0.9, 0.7], tomFloor: [5, 0.85, 0.7], ride: [3, 0.7, 0.6], cowbell: [-1, 0.9], tambourine: [0, 0.8], shaker: [2, 1]
    })],
    grooves: [
      groove('Accra Morning', 'ghanaian', '4/4', 112, 'Easy highlife: a cross-stick clave over a walking shaker.', [
        ['rim', '7..7 ..7. ..7. 7...'], ['kick', '8... ..6. 8... ....'], ['hatClosed', '..6. ..6. ..6. ..6.'], ['shaker', '6464 6464 6464 6464', 2], ['snare', '.... .... .... ...4', 4]
      ], [
        ['rim', '8..8 ..8. ..8. 8...'], ['kick', '9... ..7. 9..5 ....'], ['hatOpen', '..7. ..7. ..7. ..7.'], ['shaker', '7575 7575 7575 7575'], ['snare', '.... 7... .... 7..5'], ['cowbell', '7... 7... 7... 7...', 5]
      ]),
      groove('Palm Wine Praise', 'igbo', '4/4', 104, 'Lazy and sweet with a little swing. Palm-wine inspired.', [
        ['kick', '8... .... 7..5 ....'], ['rim', '..7. .7.. ..7. .7..'], ['shaker', '7.47 .47. 7.47 .47.'], ['tomHigh', '.... ..5. .... ..55', 3], ['hatPedal', '.... 5... .... 5...', 2]
      ], [
        ['kick', '9... ..6. 8..6 ....'], ['snare', '.... 8... .... 8...'], ['rim', '..8. .8.. ..8. .8..'], ['shaker', '8.58 .58. 8.58 .58.'], ['tomHigh', '.... ..6. .6.. ..66'], ['cowbell', '7.7. 7.77 .7.7 .7..', 4]
      ], { swing: 0.12 }),
      groove('Dancing Offering', 'igbo', '4/4', 124, 'Bell-led and unstoppable: everybody comes forward dancing.', [
        ['cowbell', '8.8. 8.88 .8.8 .8..'], ['kick', '9... 8... 9... 8...'], ['snare', '.... ..6. .... 8...', 2], ['shaker', '6464 6464 6464 6464'], ['tomFloor', '...5 .... ...5 ..5.', 3]
      ], [
        ['cowbell', '9.9. 9.99 .9.9 .9..'], ['kick', 'X... 9... X... 9..7'], ['snare', '.... 8.7. ...5 9...'], ['tambourine', '7575 7575 7575 7575'], ['tomFloor', '...7 .... ...7 ..77'], ['hatOpen', '..7. ..7. ..7. ..7.', 5]
      ])
    ],
    sounds: [
      sound('Guitar Band', 0.7, ['kora', 1, { space: 0.2, width: 0.4, pattern: 'highlife' }], ['epiano', 0.75, { space: 0.15 }], ['sub', 0.6, { zone: 'low', pattern: 'octaves' }]),
      sound('Thumb Piano Joy', 0.65, ['kalimba', 1, { space: 0.25, echo: 0.2, pattern: 'wave' }], ['pad', 0.6, { space: 0.35 }], ['sub', 0.5, { zone: 'low' }]),
      sound('Highlife Organ', 0.7, ['organ', 0.9, { space: 0.15, pattern: 'bounce' }], ['kora', 0.6, { space: 0.25, octave: 1, pattern: 'sparkle' }], ['sub', 0.65, { zone: 'low' }])
    ]
  }),

  pack('Talking Drum', 'African', 4, 'Drums that speak. Toms tuned to call and answer like a drum family.', 'Am | G | F | G | Am | C | G | Am', {
    kits: [kit('Talking Toms', {
      kick: [-2, 0.9, 0.7], snare: [6, 0.65, 0.35], rim: [5, 0.9, 0.6], hatClosed: [3, 0.55, 0.4], tomHigh: [8, 1, 0.8, -0.45], tomMid: [4, 1, 0.8, 0.1], tomFloor: [0, 1, 0.85, 0.45], crash: [-1, 0.6, 0.6], cowbell: [4, 0.75], tambourine: [2, 0.7], shaker: [0, 1]
    })],
    grooves: [
      groove('Call and Answer', 'yoruba', '4/4', 108, 'The high drum calls, the low drum answers. Talking-drum inspired.', [
        ['kick', '8... .... 8... ....'], ['tomHigh', '7.76 .... .... ....'], ['tomMid', '.... ..6. .6.. ....'], ['tomFloor', '.... .... ..7. 7.6.'], ['shaker', '6464 6464 6464 6464', 2], ['rim', '.... 6... .... 6...', 3]
      ], [
        ['kick', '9... ..6. 9... ..6.'], ['tomHigh', '8.87 .8.. .... ....'], ['tomMid', '.... ..7. 77.. ....'], ['tomFloor', '.... .... ..8. 8.88'], ['shaker', '7575 7575 7575 7575'], ['cowbell', '7.7. .7.7 .7.7 .7..'], ['snare', '.... 8... .... 8...']
      ]),
      groove('Palace Drums', 'yoruba', '12/8', 108, 'A rolling twelve-eight with a bell pattern. Yoruba-inspired.', [
        ['cowbell', '7. .. 7. .. 7. 7. .. 7. .. 7. .. 7.'], ['kick', '8. .. .. .. .. .. 8. .. .. .. .. ..'], ['tomFloor', '.. .. .. 6. .. 6. .. .. .. 6. .. 6.'], ['tomHigh', '.. 6. 5. .. .. .. .. 6. 5. .. .. ..', 2], ['shaker', '6. 4. 4. 6. 4. 4. 6. 4. 4. 6. 4. 4.', 3]
      ], [
        ['cowbell', '8. .. 8. .. 8. 8. .. 8. .. 8. .. 8.'], ['kick', '9. .. .. 7. .. .. 9. .. .. 7. .. ..'], ['tomFloor', '.. .. .. 7. .. 7. .. .. 6. 7. .. 7.'], ['tomHigh', '.. 7. 6. .. 7. .. .. 7. 6. .. 7. ..'], ['snare', '.. .. .. 8. .. .. .. .. .. 8. .. ..'], ['tambourine', '7. 5. 5. 7. 5. 5. 7. 5. 5. 7. 5. 5.']
      ]),
      groove('Village Square', 'african', '6/8', 104, 'A circle dance in six with toms trading places.', [
        ['kick', '9. .. .. 8. .. ..'], ['tomHigh', '.. 6. .. .. 6. 6.'], ['tomMid', '.. .. 6. .. .. ..', 2], ['shaker', '64 54 54 64 54 54'], ['rim', '7. .. 7. .. 7. ..', 3]
      ], [
        ['kick', 'X. .. 6. 9. .. ..'], ['tomHigh', '.. 7. .7 .. 7. 77'], ['tomMid', '.. .. 7. .. .. 6.'], ['tomFloor', '7. .. .. 7. .. ..'], ['shaker', '75 65 65 75 65 65'], ['snare', '.. .. .. 8. .. ..'], ['cowbell', '8. .. 8. .. 8. ..', 4]
      ])
    ],
    sounds: [
      sound('Palace Kora', 0.6, ['kora', 1, { space: 0.4, echo: 0.3 }], ['softChoir', 0.5, { space: 0.5, rise: true }], ['sub', 0.45, { zone: 'low' }]),
      sound('Village Choir', 0.65, ['choir', 0.9, { space: 0.3 }], ['kalimba', 0.6, { space: 0.3, pattern: 'highlife' }], ['sub', 0.5, { zone: 'low' }]),
      sound('Dust and Gold', 0.55, ['kalimba', 0.8, { space: 0.45, echo: 0.45 }], ['pad', 0.7, { space: 0.45, move: 'sway' }], ['kora', 0.5, { space: 0.4, octave: 1, rise: true }])
    ]
  }),

  pack('Christmas Night', 'Christmas', 5, 'Bells, soft choir and gentle drums for carols by candlelight.', 'D | G | A | D | Bm | G | A7 | D', {
    kits: [kit('Snowfall', {
      kick: [-1, 0.7, 0.7], snare: [3, 0.55, 0.6], rim: [2, 0.7], hatClosed: [3, 0.55, 0.6], hatOpen: [3, 0.5, 0.7], tomHigh: [1, 0.7], tomMid: [1, 0.7], tomFloor: [0, 0.75], crash: [3, 0.6], crash2: [4, 0.55], ride: [4, 0.6], splash: [5, 0.65], cowbell: [7, 0.45], tambourine: [4, 1], shaker: [3, 0.8]
    })],
    grooves: [
      groove('Manger Waltz', 'hymns', '3/4', 92, 'A light waltz with sleigh bells on every beat.', [
        ['tambourine', '6.4. 5.4. 5.4.'], ['kick', '7... .... ....'], ['rim', '.... 5... 5...', 1, 3], ['snare', '.... 6... 6...', 4], ['ride', '5... 4... 4...', 3]
      ], [
        ['tambourine', '7.5. 6.5. 6.5.'], ['kick', '9... .... ..5.'], ['snare', '.... 7... 7...'], ['ride', '7... 6... 6.5.'], ['crash', '8... .... ....', 5]
      ]),
      groove('Sleigh Ride Praise', 'celebration', '4/4', 126, 'Bright and quick for joyful carols, bells ringing all the way.', [
        ['tambourine', '7575 7575 7575 7575'], ['kick', '8... ..6. 8... ....'], ['snare', '.... 8... .... 8...'], ['hatClosed', '6.6. 6.6. 6.6. 6.6.', 2], ['splash', '.... .... .... ..6.', 4]
      ], [
        ['tambourine', '8686 8686 8686 8686'], ['kick', '9... 8... 9..6 8...'], ['snare', '.... 9... .... 9.5.'], ['ride', '8.6. 8.6. 8.6. 8.6.'], ['crash', '9... .... .... ....', 5]
      ]),
      groove('Silent Snow', 'hymns', '6/8', 52, 'Barely there: for the quietest carol of the night.', [
        ['tambourine', '4. .. 3. 4. .. 3.'], ['ride', '5. 3. 3. 4. 3. 3.', 2], ['kick', '6. .. .. .. .. ..'], ['rim', '.. .. .. 4. .. ..', 2]
      ], [
        ['tambourine', '6. 4. 4. 6. 4. 4.'], ['ride', '6. 4. 4. 6. 4. 4.'], ['kick', '8. .. .. .. .. 5.'], ['snare', '.. .. .. 6. .. ..'], ['tomFloor', '6. .. .. .. .. ..', 4]
      ])
    ],
    sounds: [
      sound('Carol Bells', 0.5, ['bells', 0.8, { space: 0.55, echo: 0.2 }], ['concert', 0.7, { space: 0.4 }], ['softChoir', 0.5, { space: 0.6, rise: true }]),
      sound('Candle Choir', 0.45, ['softChoir', 0.95, { space: 0.65, width: 0.4 }], ['strings', 0.5, { space: 0.5 }], ['bells', 0.3, { space: 0.6, zone: 'high', octave: 1 }]),
      sound('Star of Wonder', 0.55, ['glass', 0.7, { space: 0.6, echo: 0.4, pattern: 'sparkle' }], ['pad', 0.8, { space: 0.5, width: 0.5 }], ['pipes', 0.35, { space: 0.6, rise: true }])
    ]
  }),

  pack('Open Heaven', 'Worship', 6, 'Wide, rising worship. Starts in a whisper and fills the room.', 'C | G | Am | F | C/E | F | Am | G', {
    kits: [kit('Wide Horizon', {
      kick: [-4, 1], snare: [-3, 0.95], rim: [-1, 0.8], hatClosed: [-1, 0.65], hatOpen: [-1, 0.7], tomHigh: [-3, 1, 1, -0.6], tomMid: [-4, 1, 1, 0], tomFloor: [-5, 1, 1, 0.6], crash: [-2, 0.9, 1, -0.7], crash2: [-3, 0.9, 1, 0.7], ride: [-1, 0.75], tambourine: [-1, 0.6]
    })],
    grooves: [
      groove('First Light', 'contemporary', '4/4', 68, 'Pulsing toms under a held chord, waiting to open.', [
        ['tomFloor', '6... 4... 5... 4...'], ['kick', '7... .... .... ....'], ['hatClosed', '..3. ..3. ..3. ..3.', 2], ['rim', '.... .... 6... ....', 2, 3], ['snare', '.... .... 8... ....', 4]
      ], [
        ['tomFloor', '8.5. 7.5. 8.5. 7.5.'], ['kick', 'X... ...6 ..8. ....'], ['snare', '.... .... X... ....'], ['ride', '8... 7... 8... 7...'], ['crash', '9... .... .... ....', 5]
      ]),
      groove('Rising Tide', 'contemporary', '4/4', 74, 'Sixteenths that build a little with every bar.', [
        ['hatClosed', '6343 5343 6343 5343'], ['kick', '8... .... ..7. ..5.'], ['rim', '.... 6... .... 6...', 1, 2], ['snare', '.... 8... .... 8...', 3], ['tomFloor', '.... .... .... 5.5.', 4]
      ], [
        ['hatOpen', '7... 7... 7... 7...'], ['kick', 'X... ..6. ..8. ..7.'], ['snare', '.... X... .... X...'], ['tomFloor', '6.6. 6.6. 6.6. 6.77'], ['tambourine', '..5. ..5. ..5. ..5.']
      ]),
      groove('Every Knee', 'contemporary', '6/8', 66, 'A strong six-eight for the big chorus.', [
        ['hatClosed', '7. 4. 5. 6. 4. 5.'], ['kick', '9. .. .. .. .. 6.'], ['rim', '.. .. .. 6. .. ..', 1, 2], ['snare', '.. .. .. 9. .. ..', 3], ['tomFloor', '.. .. .. .. 5. 5.', 4]
      ], [
        ['ride', '9. 6. 7. 8. 6. 7.'], ['kick', 'X. .. 6. .. .. 8.'], ['snare', '.. .. .. X. .. ..'], ['tomFloor', '7. 6. 6. 7. 6. 6.'], ['crash', 'X. .. .. .. .. ..', 5]
      ])
    ],
    sounds: [
      sound('Whisper to Glory', 0.6, ['pad', 0.8, { space: 0.5, width: 0.6 }], ['concert', 0.7, { space: 0.4 }], ['shimmer', 0.6, { space: 0.6, rise: true }], ['strings', 0.6, { space: 0.45, rise: true }]),
      sound('Cloud and Fire', 0.75, ['pad', 0.9, { space: 0.4, width: 0.7, move: 'pulse' }], ['strings', 0.6, { space: 0.45 }], ['sub', 0.7, { zone: 'low' }]),
      sound('Rolling Praise', 0.65, ['concert', 0.9, { space: 0.35, echo: 0.35, pattern: 'roll' }], ['pad', 0.6, { space: 0.45 }], ['choir', 0.45, { space: 0.5, rise: true }])
    ]
  }),

  pack('Island Praise', 'High Praise', 7, 'Sunshine and one-drops. Reggae, calypso and soca for happy churches.', 'A | D | E | A | F#m | D | E | A', {
    kits: [kit('Island Dub', {
      kick: [-2, 1, 0.55], snare: [7, 0.8, 0.45], rim: [2, 1, 0.8], hatClosed: [1, 0.85, 0.5], hatOpen: [1, 0.75, 0.6], tomHigh: [6, 0.95, 0.75], tomMid: [5, 0.95, 0.75], tomFloor: [3, 0.95, 0.8], splash: [2, 0.9], cowbell: [3, 0.85], shaker: [0, 0.9]
    })],
    grooves: [
      groove('Easy Sabbath', 'caribbean', '4/4', 78, 'A one-drop with the weight on three and plenty of air.', [
        ['hatClosed', '7.57 .57. 7.57 .57.'], ['kick', '.... .... 9... ....'], ['rim', '.... .... 8... ....'], ['hatOpen', '.... .... .... ..6.', 3], ['snare', '.... ..4. .... ....', 4]
      ], [
        ['hatClosed', '8.68 .68. 8.68 .68.'], ['kick', '6... 7... X... 7...'], ['rim', '.... .... 9... ....'], ['snare', '.... ..6. ...5 ..6.'], ['cowbell', '..6. ..6. ..6. ..6.', 4]
      ], { swing: 0.18 }),
      groove('Carnival of Praise', 'caribbean', '4/4', 128, 'Soca drive: straight kick, snare dancing round it.', [
        ['kick', '9... 9... 9... 9...'], ['snare', '...8 ..8. ...8 ..8.'], ['hatOpen', '..6. ..6. ..6. ..6.', 2], ['shaker', '6464 6464 6464 6464'], ['cowbell', '7.7. 7..7 .7.7 7...', 3]
      ], [
        ['kick', 'X... X... X... X.7.'], ['snare', '...9 ..9. ...9 ..96'], ['hatOpen', '..8. ..8. ..8. ..8.'], ['tambourine', '7575 7575 7575 7575'], ['cowbell', '8.8. 8..8 .8.8 8...'], ['tomHigh', '.... .... .... ..77', 5]
      ]),
      groove('Steel Sunrise', 'caribbean', '4/4', 110, 'Calypso-inspired and breezy for morning praise.', [
        ['kick', '8... ...6 8... ....'], ['rim', '..7. 7... ..7. 7...'], ['hatClosed', '6.6. 6.6. 6.6. 6.6.'], ['tomHigh', '.... .... ..5. .5..', 2], ['shaker', '4242 4242 4242 4242', 3]
      ], [
        ['kick', '9... ...7 9... ..6.'], ['snare', '..7. 8... ..7. 8...'], ['hatOpen', '..7. ..7. ..7. ..7.'], ['tomHigh', '.... .... ..7. .7.7'], ['shaker', '6464 6464 6464 6464'], ['cowbell', '7... 7.7. 7... 7.7.', 4]
      ])
    ],
    sounds: [
      sound('Skank Organ', 0.65, ['organ', 1, { space: 0.2, echo: 0.3, pattern: 'bounce' }], ['sub', 0.8, { zone: 'low' }], ['concert', 0.55, { space: 0.15, pattern: 'bounce' }]),
      sound('Steel Drum Sky', 0.65, ['kalimba', 0.95, { space: 0.3, octave: 1, pattern: 'highlife' }], ['bells', 0.35, { space: 0.4 }], ['sub', 0.6, { zone: 'low' }]),
      sound('Beach Baptism', 0.5, ['epiano', 0.9, { space: 0.35, width: 0.8, warmth: 0.3 }], ['pad', 0.55, { space: 0.4, move: 'sway' }], ['sub', 0.45, { zone: 'low' }])
    ]
  }),

  pack('Drum Room', 'Worship', 8, 'Five kits for five kinds of Sunday, from a small chapel to an arena.', 'G | Em | C | D', {
    kits: [
      kit('Small Chapel', { kick: [1, 0.7, 0.4], snare: [1, 0.55, 0.4], rim: [0, 0.7, 0.6], hatClosed: [0, 0.55, 0.5], hatOpen: [0, 0.5, 0.5], tomHigh: [1, 0.65, 0.5], tomMid: [1, 0.65, 0.5], tomFloor: [1, 0.65, 0.5], crash: [1, 0.45, 0.5], crash2: [1, 0.45, 0.5], ride: [0, 0.55, 0.6] }),
      kit('Arena', { kick: [-3, 1], snare: [-1, 1], rim: [-1, 0.95], hatClosed: [0, 0.75], hatOpen: [0, 0.85], tomHigh: [-2, 1, 1, -0.7], tomMid: [-3, 1, 1, 0], tomFloor: [-4, 1, 1, 0.7], crash: [-1, 1, 1, -0.8], crash2: [0, 1, 1, 0.8], ride: [0, 0.85] }),
      kit('Dry Seventies', { kick: [-1, 0.95, 0.3], snare: [-5, 0.95, 0.3], rim: [-3, 0.85, 0.5], hatClosed: [-3, 0.8, 0.4], hatOpen: [-3, 0.7, 0.4], tomHigh: [-4, 0.95, 0.35], tomMid: [-5, 0.95, 0.35], tomFloor: [-6, 0.95, 0.35], crash: [-4, 0.7, 0.6], ride: [-4, 0.75, 0.6] }),
      kit('Tight Pop', { kick: [4, 1, 0.35], snare: [6, 1, 0.4], rim: [5, 0.9, 0.5], hatClosed: [4, 0.8, 0.4], hatOpen: [4, 0.75, 0.4], tomHigh: [5, 0.9, 0.4], tomMid: [5, 0.9, 0.4], tomFloor: [5, 0.9, 0.4], crash: [3, 0.75, 0.6], ride: [4, 0.7, 0.5] }),
      kit('Thunder', { kick: [-6, 1], snare: [-6, 1, 0.9], rim: [-4, 0.9], hatClosed: [-4, 0.65], hatOpen: [-4, 0.7], tomHigh: [-7, 1], tomMid: [-7, 1], tomFloor: [-8, 1], crash: [-5, 0.95], crash2: [-6, 0.95], ride: [-5, 0.8] })
    ]
  }),

  pack('Drums of Africa', 'African', 9, 'Three kits tuned for African praise: bright, earthy and deep.', 'F | Bb | C | F', {
    kits: [
      kit('Festival', { kick: [3, 0.95, 0.4], snare: [7, 0.85, 0.35], rim: [6, 1, 0.6], hatClosed: [3, 0.8, 0.5], tomHigh: [7, 1, 0.6], tomMid: [6, 1, 0.6], tomFloor: [5, 1, 0.6], cowbell: [1, 1], tambourine: [2, 1], shaker: [2, 1] }),
      kit('Red Earth', { kick: [-1, 0.95, 0.6], snare: [-2, 0.7, 0.4], rim: [-3, 1, 0.7], hatClosed: [-3, 0.6, 0.4], hatOpen: [-3, 0.6, 0.4], tomHigh: [2, 1, 0.9], tomMid: [-1, 1, 0.9], tomFloor: [-4, 1, 0.9], cowbell: [-5, 0.9], tambourine: [-3, 0.85], shaker: [-4, 1] }),
      kit('Night Drums', { kick: [-5, 1, 0.9], snare: [3, 0.6, 0.3], rim: [1, 0.9, 0.6], hatClosed: [-1, 0.5, 0.4], tomHigh: [5, 1], tomMid: [1, 1], tomFloor: [-3, 1], crash: [-4, 0.7], cowbell: [-2, 0.7], shaker: [-2, 0.9] })
    ]
  }),

  pack('Slow Burn', 'Prayer', 10, 'Five patient grooves for the altar, communion and quiet songs.', 'E | C#m | A | B', {
    grooves: [
      groove('Bread and Wine', 'hymns', '4/4', 60, 'Communion: a soft pulse and a single cross-stick.', [
        ['hatPedal', '5... 4... 5... 4...'], ['kick', '6... .... .... ..4.'], ['rim', '.... .... 5... ....'], ['ride', '4... 3... 4... 3...', 3]
      ], [
        ['ride', '6... 5... 6... 5...'], ['kick', '8... .... ...5 ..5.'], ['snare', '.... .... 7... ....'], ['hatPedal', '.... 5... .... 5...']
      ]),
      groove('Kneeling', 'prophetic', '6/8', 48, 'The slowest groove in the shop. Leaves space for tears.', [
        ['ride', '4. .. 3. 4. .. 3.'], ['kick', '6. .. .. .. .. ..'], ['rim', '.. .. .. 4. .. ..', 3]
      ], [
        ['ride', '6. 4. 4. 5. 4. 4.'], ['kick', '8. .. .. .. .. 4.'], ['snare', '.. .. .. 6. .. ..'], ['tomFloor', '5. .. .. .. .. ..']
      ]),
      groove('Embers', 'contemporary', '4/4', 64, 'Low toms glowing under the vocal.', [
        ['tomFloor', '5..3 ..4. 5..3 ..4.'], ['kick', '7... .... 6... ....'], ['shaker', '3.2. 3.2. 3.2. 3.2.', 2], ['snare', '.... .... .... 7...', 4]
      ], [
        ['tomFloor', '7..5 ..6. 7..5 ..6.'], ['kick', '9... ..5. 8... ....'], ['snare', '.... 7... .... 8...'], ['ride', '7... 6... 7... 6...'], ['tomMid', '.... .... .... ..66', 5]
      ]),
      groove('Slow Waltz', 'hymns', '3/4', 66, 'A gentle three for old hymns.', [
        ['ride', '6... 4... 4...'], ['kick', '7... .... ....'], ['hatPedal', '.... 4... 4...'], ['rim', '.... .... 5...', 3]
      ], [
        ['ride', '7... 6.4. 6...'], ['kick', '9... .... ..5.'], ['snare', '.... .... 7...'], ['hatPedal', '.... 6... 6...'], ['tomFloor', '6... .... ....', 4]
      ]),
      groove('Long Road Home', 'american', '12/8', 54, 'A slow gospel twelve-eight for testimony songs.', [
        ['hatClosed', '5. 3. 3. 5. 3. 3. 5. 3. 3. 5. 3. 3.'], ['kick', '7. .. .. .. .. .. .. .. 5. .. .. ..'], ['rim', '.. .. .. .. .. .. 6. .. .. .. .. ..', 1, 3], ['snare', '.. .. .. .. .. .. 8. .. .. .. .. ..', 4]
      ], [
        ['ride', '7. 5. 5. 7. 5. 5. 7. 5. 5. 7. 5. 5.'], ['kick', '9. .. .. .. .. 6. .. .. 6. .. .. ..'], ['snare', '.. .. .. .. .. .. 9. .. .. .. .. .5'], ['tomFloor', '.. .. .. 5. .. .. .. .. .. 5. .. ..']
      ])
    ]
  }),

  pack('Township Party', 'African', 11, 'Five South African grooves, from log drums to stomps.', 'C | F | G | C', {
    grooves: [
      groove('Soweto Morning', 'southAfrican', '4/4', 110, 'Bouncing and bright. Mbaqanga-inspired.', [
        ['kick', '9... 8... 9... 8...'], ['hatOpen', '..6. ..6. ..6. ..6.'], ['snare', '.... 7... .... 7...'], ['shaker', '5353 5353 5353 5353', 2], ['tomMid', '..5. .... ..5. ..5.', 3]
      ], [
        ['kick', 'X... 9... X... 9...'], ['hatOpen', '..8. ..8. ..8. ..8.'], ['snare', '.... 9..5 .... 9..5'], ['tomMid', '..7. .7.. ..7. .77.'], ['tambourine', '7575 7575 7575 7575']
      ]),
      groove('Log Drum Glory', 'southAfrican', '4/4', 113, 'Deep syncopated toms over a soft four. Amapiano-inspired.', [
        ['kick', '8... 8... 8... 8...'], ['shaker', '4364 4364 4364 4364'], ['tomFloor', '..7. .7.. 7..7 ....', 2], ['rim', '.... 6... .... 6...'], ['hatOpen', '..5. ..5. ..5. ..5.', 3]
      ], [
        ['kick', '9... 9... 9... 9...'], ['shaker', '6486 6486 6486 6486'], ['tomFloor', '..8. .8.8 8..8 ..8.'], ['tomMid', '.... .... .7.. 7...'], ['snare', '.... 7... .... 7...'], ['hatOpen', '..7. ..7. ..7. ..7.']
      ]),
      groove('Stomp and Sing', 'southAfrican', '4/4', 98, 'Feet and voices: a heavy stomp with room for the choir.', [
        ['kick', '9... .... 9.7. ....'], ['tomFloor', '8... .... 8.6. ....'], ['tambourine', '.... 8... .... 8...'], ['snare', '.... 6... .... 6...', 3]
      ], [
        ['kick', 'X... ..6. X.8. ....'], ['tomFloor', '9... ..6. 9.8. ....'], ['tambourine', '6464 8464 6464 8464'], ['snare', '.... 9... .... 9...'], ['crash', '9... .... .... ....', 5]
      ]),
      groove('Rainbow Praise', 'southAfrican', '4/4', 122, 'Fast and light with a skipping kick.', [
        ['kick', '9..6 ..8. ..6. 8...'], ['snare', '.... 8... .... 8...'], ['hatClosed', '7.5. 7.5. 7.5. 7.5.'], ['cowbell', '..6. ..6. ..6. ..6.', 3]
      ], [
        ['kick', 'X..7 ..9. ..7. 9..6'], ['snare', '.... 9..4 .4.. 9...'], ['hatOpen', '..8. ..8. ..8. ..8.'], ['ride', '7... 7... 7... 7...'], ['tambourine', '7575 7575 7575 7575', 4]
      ]),
      groove('Evening Choir', 'southAfrican', '6/8', 62, 'Slow six for choir songs, warm and wide.', [
        ['shaker', '5. 3. 3. 5. 3. 3.'], ['kick', '7. .. .. .. .. 5.'], ['rim', '.. .. .. 6. .. ..', 1, 3], ['snare', '.. .. .. 7. .. ..', 4], ['tomFloor', '.. .. 4. .. .. ..', 2]
      ], [
        ['ride', '7. 5. 5. 7. 5. 5.'], ['shaker', '6. 4. 4. 6. 4. 4.'], ['kick', '9. .. .. .. 5. 7.'], ['snare', '.. .. .. 9. .. ..'], ['tomFloor', '6. .. 5. 6. .. ..']
      ])
    ]
  }),

  pack('Sacred Keys', 'Prayer', 12, 'Six keys sounds for prayer and slow worship.', 'D | G | Bm | A', {
    sounds: [
      sound('Mercy Seat', 0.4, ['concert', 0.8, { space: 0.55, warmth: 0.3 }], ['pad', 0.7, { space: 0.55, width: 0.4, move: 'breathe' }], ['glass', 0.3, { space: 0.7, octave: 1, rise: true }]),
      sound('Incense', 0.35, ['softChoir', 0.8, { space: 0.7, move: 'breathe' }], ['strings', 0.45, { space: 0.6 }], ['sub', 0.35, { zone: 'low' }]),
      sound('Holy of Holies', 0.5, ['pipes', 0.55, { space: 0.75, warmth: 0.3 }], ['softChoir', 0.7, { space: 0.7 }], ['pad', 0.5, { space: 0.5 }]),
      sound('Healing Stream', 0.45, ['dream', 0.75, { space: 0.5, echo: 0.35, pattern: 'roll' }], ['pad', 0.75, { space: 0.5, width: 0.5 }]),
      sound('Night Rain', 0.4, ['epiano', 0.7, { space: 0.55, echo: 0.5, warmth: 0.35 }], ['pad', 0.6, { space: 0.5, move: 'open' }], ['bells', 0.2, { space: 0.7, zone: 'high', pattern: 'sparkle' }]),
      sound('Surrender', 0.45, ['strings', 0.8, { space: 0.5, width: 0.4 }], ['concert', 0.65, { space: 0.45 }], ['choir', 0.4, { space: 0.55, rise: true }])
    ]
  }),

  pack('Dancing Keys', 'High Praise', 13, 'Six keys sounds that move by themselves while you hold a chord.', 'G | C | Em | D', {
    sounds: [
      sound('Party Piano', 0.8, ['concert', 1, { space: 0.1, pattern: 'bounce' }], ['brass', 0.45, { space: 0.2, zone: 'high', rise: true }], ['sub', 0.7, { zone: 'low', pattern: 'octaves' }]),
      sound('Electric Joy', 0.75, ['epiano', 0.95, { width: 0.6, pattern: 'drive' }], ['lead', 0.35, { zone: 'high', echo: 0.4, pattern: 'fall' }], ['sub', 0.65, { zone: 'low' }]),
      sound('Praise Machine', 0.8, ['pad', 0.9, { width: 0.7, move: 'chop' }], ['lead', 0.45, { echo: 0.35, space: 0.2, pattern: 'wave' }], ['sub', 0.8, { zone: 'low', pattern: 'octaves' }]),
      sound('Brass and Bells', 0.8, ['brass', 0.75, { space: 0.25, pattern: 'drive' }], ['bells', 0.4, { space: 0.35, octave: 1, pattern: 'pulse' }], ['organ', 0.5, { space: 0.15 }]),
      sound('Kora Dance', 0.7, ['kora', 1, { space: 0.2, pattern: 'wave' }], ['kalimba', 0.55, { space: 0.25, octave: 1, pattern: 'sparkle' }], ['sub', 0.65, { zone: 'low', pattern: 'drive' }]),
      sound('Hallelujah Organ', 0.85, ['organ', 1, { space: 0.2, pattern: 'pulse' }], ['choir', 0.6, { space: 0.4 }], ['concert', 0.65, { space: 0.15 }])
    ]
  })
]

/** The pack at the front of the store: Christmas in season, then a different one each week. */
export function featured(now = new Date()): Pack {
  if (now.getMonth() === 11) return STORE.find((p) => p.mood === 'Christmas')!
  const others = STORE.filter((p) => p.mood !== 'Christmas' && p.kits.length && p.grooves.length && p.sounds.length)
  return others[Math.floor(now.getTime() / 604800000) % others.length]
}
