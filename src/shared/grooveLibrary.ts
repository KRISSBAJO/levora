/**
 * The Levora groove library: 64 grooves in the 12 genres of the roadmap.
 *
 * Each entry gives two main variations (Main A, and Main B for intensity 4–5)
 * and the intensity range of every track, so each groove has a soft (1–2),
 * medium (3) and high (4–5) version. Intro, short fill, long fill, break and
 * ending are made from these entries (see builtinGrooves.ts).
 *
 * These are programmed patterns written for Levora, in the spirit of each
 * style; they are not recordings of anyone's playing. Before release they
 * must be reviewed (and corrected) by drummers who play each tradition in
 * church. Names say "-inspired" where a style is only suggested.
 *
 * Notation: one character per step, '.' rest, '1'–'9' velocity, 'X' full.
 * Spaces group the steps of one counted beat:
 *   4/4, 3/4, 2/4 at 4 steps a beat: sixteenths ('X... ....')
 *   4/4 at 3 steps a beat: eighth-note triplets ('X.. ...')
 *   6/8, 12/8 at 2 steps a beat: one eighth note per group ('X. ..')
 * A row: [instrument, notes, plays from intensity, plays up to intensity].
 */
import type { GrooveSpec } from './builtinGrooves'

export const GROOVE_LIBRARY: GrooveSpec[] = [
  /* ---------- Contemporary worship ---------- */
  {
    key: 'soft-worship', slotDefault: true, genre: 'contemporary',
    name: 'Soft Worship 4/4', timeSignature: '4/4', feel: 'worship', bpm: 68, stepsPerBeat: 4,
    description: 'Gentle quarter-note hi-hat and cross-stick, opening to a full backbeat on the ride.',
    mainA: [
      ['hatClosed', '6... 6... 6... 6...'],
      ['hatClosed', '..4. ..4. ..4. ..4.', 2],
      ['kick', '8... .... 7... ....'],
      ['kick', '.... .... ..5. ....', 3],
      ['rim', '.... 6... .... 6...', 1, 2],
      ['snare', '.... 7... .... 7...', 3]
    ],
    mainB: [
      ['ride', '7.4. 6.4. 7.4. 6.4.'],
      ['hatPedal', '.... 5... .... 5...'],
      ['kick', '9... ..5. 8... ....'],
      ['snare', '.... 8... .... 8...'],
      ['snare', '.... .... .... ..3.', 5]
    ]
  },
  {
    key: 'driving-praise', slotDefault: true, genre: 'contemporary',
    name: 'Driving Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 118, stepsPerBeat: 4,
    description: 'Straight eighths and a strong backbeat; open hi-hats and tambourine at the top.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['hatClosed', '.3.3 .3.3 .3.3 .3.3', 3],
      ['kick', '9... ..7. 9... ....'],
      ['kick', '.... .... .... ..6.', 2],
      ['snare', '.... 9... .... 9...'],
      ['snare', '.... .... .3.. ....', 4]
    ],
    mainB: [
      ['hatPedal', '6... 6... 6... 6...'],
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['kick', '9... 8... 9... 8...'],
      ['snare', '.... X... .... X...'],
      ['snare', '.... .... .... ..5.', 5],
      ['tambourine', '.... 7... .... 7...', 4]
    ]
  },
  {
    key: 'atmospheric-worship', genre: 'contemporary',
    name: 'Atmospheric Worship 4/4', timeSignature: '4/4', feel: 'worship', bpm: 64, stepsPerBeat: 4,
    description: 'Half-time and spacious: ride and kick only when soft, floor-tom pulse when it opens up.',
    mainA: [
      ['ride', '5... 4... 5... 4...'],
      ['kick', '7... .... .... ....'],
      ['kick', '.... .... 6... ....', 2],
      ['rim', '.... .... 6... ....', 2, 3],
      ['snare', '.... .... 7... ....', 4],
      ['shaker', '3.2. 3.2. 3.2. 3.2.', 3]
    ],
    mainB: [
      ['ride', '7.5. 6.5. 7.5. 6.5.'],
      ['tomFloor', '6... 5... 6... 5...'],
      ['kick', '9... .... ..6. ....'],
      ['snare', '.... .... 8... ....'],
      ['hatOpen', '.... .... .... ..5.', 5]
    ]
  },
  {
    key: 'powerful-worship', genre: 'contemporary',
    name: 'Powerful Worship 4/4', timeSignature: '4/4', feel: 'worship', bpm: 76, stepsPerBeat: 4,
    description: 'Big half-time groove for the bridge; floor-tom eighths and a full backbeat at the peak.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... .... .... ..6.'],
      ['rim', '.... .... 6... ....', 1, 1],
      ['snare', '.... .... 9... ....', 2],
      ['tomFloor', '5... 5... 5... 5...', 3]
    ],
    mainB: [
      ['ride', '8.6. 8.6. 8.6. 8.6.'],
      ['tomFloor', '7.6. 7.6. 7.6. 7.6.'],
      ['kick', 'X... ..7. 8... ..6.'],
      ['snare', '.... X... .... X...'],
      ['crash', 'X... .... .... ....', 5]
    ]
  },
  {
    key: 'anthem-worship', genre: 'contemporary',
    name: 'Anthem Worship 4/4', timeSignature: '4/4', feel: 'praise', bpm: 84, stepsPerBeat: 4,
    description: 'Mid-tempo anthem: steady eighths, floor tom on the beat from intensity 4.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... ..6. 8... ....'],
      ['snare', '.... 8... .... 8...'],
      ['snare', '.... .... .... .3..', 3],
      ['tomFloor', '6... 6... 6... 6...', 4]
    ],
    mainB: [
      ['ride', '8.6. 8.6. 8.6. 8.6.'],
      ['tomFloor', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', 'X... ..7. 9... ..6.'],
      ['snare', '.... X... .... X...'],
      ['tambourine', '..6. ..6. ..6. ..6.', 4]
    ]
  },

  /* ---------- Nigerian praise ---------- */
  {
    key: 'nigerian-fast-praise', genre: 'nigerian',
    name: 'Fast Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 138, stepsPerBeat: 4,
    description: 'Up-tempo Nigerian church praise: open hi-hat on the off-beats, tambourine and bell at the top.',
    mainA: [
      ['hatClosed', '7... 7... 7... 7...'],
      ['hatOpen', '..7. ..7. ..7. ..7.', 2],
      ['kick', '9... ..6. 9... ..6.'],
      ['snare', '.... 9... .... 9...'],
      ['snare', '..3. .... ..3. ....', 4],
      ['tambourine', '7.5. 7.5. 7.5. 7.5.', 3]
    ],
    mainB: [
      ['hatPedal', '6... 6... 6... 6...'],
      ['ride', '..8. ..8. ..8. ..8.'],
      ['kick', 'X... 8... X... 8...'],
      ['snare', '.... X... .... X..6'],
      ['tambourine', '7575 7575 7575 7575', 4],
      ['cowbell', '7... ..6. .6.. 6...', 5]
    ]
  },
  {
    key: 'nigerian-moderate-praise', genre: 'nigerian',
    name: 'Moderate Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 108, stepsPerBeat: 4,
    description: 'Mid-tempo Nigerian praise with a skipping kick; shaker and tambourine as it builds.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... ..7. .... ..6.'],
      ['kick', '.... .... 8... ....', 2],
      ['snare', '.... 9... .... 9...'],
      ['snare', '.... .... .3.. ..3.', 3],
      ['shaker', '4343 4343 4343 4343', 4]
    ],
    mainB: [
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['hatPedal', '6... 6... 6... 6...'],
      ['kick', '9... ..7. 8... ..6.'],
      ['snare', '.... X... .... X...'],
      ['tambourine', '.... 7... .... 7...', 4]
    ]
  },
  {
    key: 'nigerian-indigenous-praise', genre: 'nigerian',
    name: 'Indigenous Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 120, stepsPerBeat: 4,
    description: 'Bell and shaker over a tom pattern that answers like a talking drum.',
    mainA: [
      ['cowbell', '7..6 ..6. 6..6 ..6.'],
      ['shaker', '5353 5353 5353 5353'],
      ['kick', '9... ..6. 8... ..6.'],
      ['tomHigh', '.... 6.5. .... ..6.', 2],
      ['tomMid', '.... .... ..5. ....', 2],
      ['snare', '.... 8... .... 8...', 3]
    ],
    mainB: [
      ['cowbell', '8..6 ..6. 6..6 ..6.'],
      ['hatOpen', '..6. ..6. ..6. ..6.'],
      ['kick', '9... ..7. 9... ..7.'],
      ['snare', '.... X... .... X...'],
      ['tomHigh', '..5. .... ..5. .7..'],
      ['tomFloor', '.... .... .... ...7', 4],
      ['shaker', '5353 5353 5353 5353']
    ]
  },
  {
    key: 'nigerian-praise-medley', genre: 'nigerian',
    name: 'Praise Medley 2/4', timeSignature: '2/4', feel: 'praise', bpm: 140, stepsPerBeat: 4,
    description: 'Fast two-beat feel for medleys of praise choruses, with off-beat snare.',
    mainA: [
      ['hatClosed', '7.6. 7.6.'],
      ['kick', '9... 8...'],
      ['snare', '..7. ..9.'],
      ['tambourine', '7575 7575', 3]
    ],
    mainB: [
      ['hatOpen', '..8. ..8.'],
      ['hatPedal', '6... 6...'],
      ['kick', 'X... 9...'],
      ['snare', '..8. ..X.'],
      ['snare', '.... ...5', 4],
      ['cowbell', '7.6. .6.6', 4]
    ]
  },
  {
    key: 'nigerian-worship-68', genre: 'nigerian',
    name: 'Nigerian Worship 6/8', timeSignature: '6/8', feel: 'worship', bpm: 64, stepsPerBeat: 2,
    description: 'Slow 6/8 worship: soft hi-hat and cross-stick, ride and floor tom as it rises.',
    mainA: [
      ['hatClosed', '6. 4. 4. 5. 4. 4.'],
      ['kick', '8. .. .. .. .. 5.'],
      ['rim', '.. .. .. 6. .. ..', 1, 2],
      ['snare', '.. .. .. 7. .. ..', 3],
      ['shaker', '3. 3. 3. 3. 3. 3.', 2]
    ],
    mainB: [
      ['ride', '7. 5. 5. 7. 5. 5.'],
      ['kick', '9. .. 5. .. .. 6.'],
      ['snare', '.. .. .. 8. .. ..'],
      ['tomFloor', '.. .. .. .. 5. ..', 4],
      ['shaker', '43 43 43 43 43 43']
    ]
  },

  /* ---------- Yoruba gospel ---------- */
  {
    key: 'yoruba-juju-praise', genre: 'yoruba',
    name: 'Juju-Inspired Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 104, stepsPerBeat: 4,
    description: 'Light, rolling praise in the spirit of juju music; toms answer like talking drums.',
    mainA: [
      ['hatClosed', '6.4. 6.4. 6.4. 6.4.'],
      ['kick', '8... .... 7... ..5.'],
      ['rim', '.... 6... .... 6...', 1, 2],
      ['snare', '.... 7... .... 7...', 3],
      ['tomHigh', '.... ..5. .5.. ....', 2],
      ['tomMid', '.... .... .... .5.5', 3],
      ['shaker', '4343 4343 4343 4343', 3]
    ],
    mainB: [
      ['ride', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... ..5. 8... ..5.'],
      ['snare', '.... 8... .... 8...'],
      ['tomHigh', '..6. ..5. .6.. ..5.'],
      ['tomMid', '.... .5.. .... .6.6'],
      ['cowbell', '6.5. .5.5 .5.. 5.5.', 4]
    ]
  },
  {
    key: 'yoruba-traditional-128', genre: 'yoruba',
    name: 'Yoruba Traditional 12/8', timeSignature: '12/8', feel: 'praise', bpm: 110, stepsPerBeat: 2,
    description: 'Traditional 12/8 with the seven-stroke bell pattern; toms carry the drum conversation.',
    mainA: [
      ['cowbell', '7. .. 6. .. 6. 7. .. 6. .. 6. .. 6.'],
      ['kick', '9. .. .. 7. .. .. 8. .. .. 7. .. ..'],
      ['tomHigh', '.. .. .. .. 5. .. .. .. 6. .. .. 5.', 2],
      ['tomMid', '.. .. .. .. .. .. .. 5. .. .. 5. ..', 3],
      ['snare', '.. .. .. 8. .. .. .. .. .. 8. .. ..', 3],
      ['shaker', '4. 3. 3. 4. 3. 3. 4. 3. 3. 4. 3. 3.']
    ],
    mainB: [
      ['cowbell', '8. .. 7. .. 7. 8. .. 7. .. 7. .. 7.'],
      ['hatOpen', '.. .. 6. .. .. 6. .. .. 6. .. .. 6.'],
      ['kick', 'X. .. .. 8. .. .. 9. .. .. 8. .. ..'],
      ['snare', '.. .. .. 9. .. .. .. .. .. 9. .. 5.'],
      ['tomHigh', '.. 6. .. .. 6. .. .. 6. 6. .. .. ..'],
      ['tomFloor', '.. .. .. .. .. .. .. .. .. .. 7. ..', 4]
    ]
  },
  {
    key: 'yoruba-worship-68', genre: 'yoruba',
    name: 'Yoruba Worship 6/8', timeSignature: '6/8', feel: 'worship', bpm: 70, stepsPerBeat: 2,
    description: 'Gentle 6/8 worship on the ride, with a soft tom voice and the bell at the top.',
    mainA: [
      ['ride', '6. 4. 4. 5. 4. 4.'],
      ['kick', '8. .. .. 5. .. ..'],
      ['tomHigh', '.. .. 4. .. .. 4.', 2],
      ['rim', '.. .. .. 6. .. ..', 1, 3],
      ['snare', '.. .. .. 7. .. ..', 4],
      ['shaker', '3. 3. 3. 3. 3. 3.', 3]
    ],
    mainB: [
      ['ride', '7. 5. 5. 6. 5. 5.'],
      ['cowbell', '6. .. 5. .. 5. 6.', 4],
      ['kick', '9. .. 5. 7. .. ..'],
      ['snare', '.. .. .. 8. .. ..'],
      ['tomMid', '.. 5. .. .. 5. ..']
    ]
  },

  /* ---------- Igbo gospel ---------- */
  {
    key: 'igbo-highlife-praise', genre: 'igbo',
    name: 'Igbo Highlife Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 116, stepsPerBeat: 4,
    description: 'Highlife praise with a bell line and a kick that pushes the "and" of two.',
    mainA: [
      ['hatClosed', '6.5. 6.5. 6.5. 6.5.'],
      ['kick', '9... ..7. .... ..6.'],
      ['rim', '.... 6... .... 6..5', 1, 2],
      ['snare', '.... 8... .... 8...', 3],
      ['cowbell', '7..6 ..6. 7..6 ..6.', 2],
      ['shaker', '4343 4343 4343 4343', 4]
    ],
    mainB: [
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['hatPedal', '6... 6... 6... 6...'],
      ['kick', '9... ..7. 8... ..6.'],
      ['snare', '.... X... .... X...'],
      ['cowbell', '8..7 ..7. 8..7 ..7.'],
      ['tomHigh', '.... .... .... .6.6', 5]
    ]
  },
  {
    key: 'igbo-celebration', genre: 'igbo',
    name: 'Igbo Celebration 4/4', timeSignature: '4/4', feel: 'praise', bpm: 132, stepsPerBeat: 4,
    description: 'Fast celebration led by an ogene-style bell; tambourine and toms join as it builds.',
    mainA: [
      ['cowbell', '8.7. 8... 8.7. 8...'],
      ['hatClosed', '6... 6... 6... 6...'],
      ['kick', '9... ..7. 9... ..7.'],
      ['snare', '.... 9... .... 9...'],
      ['tambourine', '6.4. 6.4. 6.4. 6.4.', 3],
      ['tomHigh', '..5. .... ..5. ....', 4]
    ],
    mainB: [
      ['cowbell', '8.7. 8..7 .7.. 8...'],
      ['hatOpen', '..8. ..8. ..8. ..8.'],
      ['kick', 'X... 8... X... 8...'],
      ['snare', '.... X... .... X.6.'],
      ['tambourine', '7575 7575 7575 7575']
    ]
  },
  {
    key: 'igbo-worship-68', genre: 'igbo',
    name: 'Igbo Worship 6/8', timeSignature: '6/8', feel: 'worship', bpm: 68, stepsPerBeat: 2,
    description: 'Unhurried 6/8 worship with a quiet bell from intensity 3.',
    mainA: [
      ['hatClosed', '6. 4. 5. 6. 4. 5.'],
      ['kick', '8. .. .. .. 4. ..'],
      ['rim', '.. .. .. 6. .. ..', 1, 2],
      ['snare', '.. .. .. 7. .. ..', 3],
      ['cowbell', '5. .. 4. .. 4. 5.', 3]
    ],
    mainB: [
      ['ride', '7. 5. 6. 7. 5. 6.'],
      ['kick', '9. .. 5. .. 6. ..'],
      ['snare', '.. .. .. 8. .. ..'],
      ['cowbell', '6. .. 5. .. 5. 6.'],
      ['shaker', '43 43 43 43 43 43', 4]
    ]
  },

  /* ---------- African gospel ---------- */
  {
    key: 'african-worship-68', slotDefault: true, genre: 'african',
    name: 'African Worship 6/8', timeSignature: '6/8', feel: 'worship', bpm: 56, stepsPerBeat: 2,
    description: 'Slow 6/8 worship heard across African churches; ride and shaker at the top.',
    mainA: [
      ['hatClosed', '6. 4. 4. 6. 4. 4.'],
      ['kick', '8. .. .. .. .. ..'],
      ['kick', '.. .. .. .. .. 4.', 3],
      ['rim', '.. .. .. 6. .. ..', 1, 2],
      ['snare', '.. .. .. 7. .. ..', 3]
    ],
    mainB: [
      ['ride', '7. 4. 5. 6. 4. 5.'],
      ['hatPedal', '.. .. .. 5. .. ..'],
      ['kick', '9. .. 5. .. .. ..'],
      ['snare', '.. .. .. 8. .. ..'],
      ['shaker', '43 43 43 43 43 43', 4]
    ]
  },
  {
    key: 'afro-gospel-68', slotDefault: true, genre: 'african',
    name: 'Afro-Gospel 6/8', timeSignature: '6/8', feel: 'praise', bpm: 100, stepsPerBeat: 2,
    description: 'West African gospel 6/8 with the two-bar bell pattern from intensity 3.',
    mainABars: 2,
    mainA: [
      ['hatClosed', '7. 5. 5. 7. 5. 5.'],
      ['kick', '9. .. 6. 8. .. ..'],
      ['snare', '.. .. .. 9. .. ..'],
      ['cowbell', '7. .. 6. .. 6. 7.  .. 6. .. 6. .. 6.', 3]
    ],
    mainB: [
      ['ride', '8. 6. 6. 8. 6. 6.'],
      ['kick', '9. .. 6. 9. .. 6.'],
      ['snare', '.. .. .. X. .. 5.'],
      ['tambourine', '.. .. .. 8. .. ..', 4],
      ['shaker', '54 54 54 54 54 54']
    ]
  },
  {
    key: 'makossa-praise', genre: 'african',
    name: 'Makossa Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 124, stepsPerBeat: 4,
    description: 'Makossa-inspired praise: busy sixteenth hi-hats over a kick on every beat.',
    mainA: [
      ['hatClosed', '7575 7575 7575 7575'],
      ['kick', '9... 8... 9... 8...'],
      ['snare', '.... 9... .... 9...'],
      ['snare', '..3. .... ..3. .3..', 3],
      ['tambourine', '..6. ..6. ..6. ..6.', 4]
    ],
    mainB: [
      ['hatOpen', '..8. ..8. ..8. ..8.'],
      ['hatClosed', '75.5 75.5 75.5 75.5'],
      ['kick', 'X... 8... X... 8...'],
      ['snare', '.... X... .... X...'],
      ['tomHigh', '.... .... .... ..6.', 4],
      ['shaker', '4343 4343 4343 4343']
    ]
  },
  {
    key: 'soukous-praise', genre: 'african',
    name: 'Soukous Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 140, stepsPerBeat: 4,
    description: 'Soukous-inspired: fast and light, with the snare on the off-beats.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... 8... 9... 8...'],
      ['snare', '..7. ..9. ..7. ..9.'],
      ['shaker', '5353 5353 5353 5353', 3]
    ],
    mainB: [
      ['ride', '8.6. 8.6. 8.6. 8.6.'],
      ['kick', 'X... 9... X... 9...'],
      ['snare', '..8. ..X. ..8. ..X5'],
      ['tambourine', '7575 7575 7575 7575', 4],
      ['cowbell', '7... .6.. 7... .6..', 5]
    ]
  },
  {
    key: 'afro-gospel-44', genre: 'african',
    name: 'Afro-Gospel 4/4', timeSignature: '4/4', feel: 'praise', bpm: 102, stepsPerBeat: 4,
    description: 'Laid-back Afro-gospel in four with a syncopated kick; bell from intensity 4.',
    mainA: [
      ['hatClosed', '6.56 6.56 6.56 6.56'],
      ['kick', '9... ..7. .... ..6.'],
      ['kick', '.... .... ..6. ....', 3],
      ['snare', '.... 8... .... 8...'],
      ['rim', '..4. .... ..4. ....', 2],
      ['shaker', '4343 4343 4343 4343', 3]
    ],
    mainB: [
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['hatPedal', '6... 6... 6... 6...'],
      ['kick', '9... ..7. ..6. ..6.'],
      ['snare', '.... 9... .... 9...'],
      ['cowbell', '7..6 ..6. ..6. 6...', 4]
    ]
  },

  /* ---------- Ghanaian gospel ---------- */
  {
    key: 'ghana-highlife-praise', genre: 'ghanaian',
    name: 'Ghana Highlife Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 120, stepsPerBeat: 4,
    description: 'Ghanaian highlife praise with a bell line and a kick that lands on the "a" of three.',
    mainA: [
      ['hatClosed', '6.5. 6.5. 6.5. 6.5.'],
      ['kick', '9... .... 8..6 ....'],
      ['rim', '.... 6... .... 6...', 1, 2],
      ['snare', '.... 8... .... 8...', 3],
      ['cowbell', '7.6. .6.6 .6.6 .6..', 2],
      ['shaker', '4343 4343 4343 4343', 4]
    ],
    mainB: [
      ['ride', '8.6. 8.6. 8.6. 8.6.'],
      ['kick', '9... ..6. 8..6 ....'],
      ['snare', '.... X... .... X...'],
      ['cowbell', '8.7. .7.7 .7.7 .7..'],
      ['tomHigh', '.... .... .... ..6.', 4]
    ]
  },
  {
    key: 'ghana-traditional-128', genre: 'ghanaian',
    name: 'Ghana Traditional Praise 12/8', timeSignature: '12/8', feel: 'praise', bpm: 112, stepsPerBeat: 2,
    description: 'Traditional 12/8 praise led by a gankogui-style bell, toms in conversation.',
    mainA: [
      ['cowbell', '7. .. 6. .. 6. 6. .. 6. .. 6. .. 6.'],
      ['shaker', '5. 3. 4. 5. 3. 4. 5. 3. 4. 5. 3. 4.'],
      ['kick', '9. .. .. .. .. .. 8. .. .. .. .. ..'],
      ['kick', '.. .. .. 6. .. .. .. .. .. 6. .. ..', 3],
      ['tomMid', '.. .. .. .. 6. 5. .. .. .. .. 6. 5.', 2],
      ['snare', '.. .. .. 8. .. .. .. .. .. 8. .. ..', 3]
    ],
    mainB: [
      ['cowbell', '8. .. 7. .. 7. 7. .. 7. .. 7. .. 7.'],
      ['hatOpen', '.. .. 6. .. .. 6. .. .. 6. .. .. 6.'],
      ['kick', 'X. .. .. 7. .. .. 9. .. .. 7. .. ..'],
      ['snare', '.. .. .. 9. .. .. .. .. .. 9. .. ..'],
      ['tomHigh', '.. 6. .. .. 6. .. .. 6. .. .. 6. ..'],
      ['tomFloor', '.. .. .. .. .. .. .. .. .. .. .. 7.', 4]
    ]
  },
  {
    key: 'ghana-worship-68', genre: 'ghanaian',
    name: 'Ghana Worship 6/8', timeSignature: '6/8', feel: 'worship', bpm: 60, stepsPerBeat: 2,
    description: 'Slow, devotional 6/8; the bell appears only at the top.',
    mainA: [
      ['hatClosed', '6. 4. 4. 6. 4. 4.'],
      ['kick', '8. .. .. .. .. ..'],
      ['kick', '.. .. .. .. 4. ..', 2],
      ['rim', '.. .. .. 6. .. ..', 1, 2],
      ['snare', '.. .. .. 7. .. ..', 3],
      ['shaker', '3. 3. 3. 3. 3. 3.', 3]
    ],
    mainB: [
      ['ride', '7. 4. 5. 6. 4. 5.'],
      ['kick', '9. .. .. .. 5. ..'],
      ['snare', '.. .. .. 8. .. ..'],
      ['cowbell', '6. .. 5. .. 5. 5.', 4]
    ]
  },

  /* ---------- South African gospel ---------- */
  {
    key: 'sa-traditional-gospel', genre: 'southAfrican',
    name: 'SA Traditional Gospel 4/4', timeSignature: '4/4', feel: 'praise', bpm: 100, stepsPerBeat: 4, swing: 0.15,
    description: 'South African choir gospel: a kick on every beat and a lightly swung hi-hat.',
    mainA: [
      ['hatClosed', '6.4. 6.4. 6.4. 6.4.'],
      ['kick', '9... 7... 9... 7...'],
      ['snare', '.... 8... .... 8...'],
      ['snare', '.... .... .... ..4.', 3],
      ['tambourine', '.... 6... .... 6...', 3]
    ],
    mainB: [
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['hatPedal', '6... 6... 6... 6...'],
      ['kick', 'X... 8... X... 8...'],
      ['snare', '.... X... .... X...'],
      ['tambourine', '6.5. 7.5. 6.5. 7.5.']
    ]
  },
  {
    key: 'sa-contemporary-praise', genre: 'southAfrican',
    name: 'SA Contemporary Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 116, stepsPerBeat: 4,
    description: 'Contemporary South African praise: four on the floor with open hi-hats between.',
    mainA: [
      ['kick', '9... 9... 9... 9...'],
      ['hatOpen', '..6. ..6. ..6. ..6.'],
      ['hatClosed', '5... 5... 5... 5...', 3],
      ['snare', '.... 8... .... 8...'],
      ['shaker', '4343 4343 4343 4343', 2],
      ['rim', '.... .... .... ..5.', 4]
    ],
    mainB: [
      ['kick', 'X... 9... X... 9...'],
      ['hatOpen', '..8. ..8. ..8. ..8.'],
      ['snare', '.... X... .... X...'],
      ['tambourine', '7575 7575 7575 7575'],
      ['tomHigh', '.... .... .... .6.6', 5]
    ]
  },
  {
    key: 'sa-worship', genre: 'southAfrican',
    name: 'SA Worship 4/4', timeSignature: '4/4', feel: 'worship', bpm: 70, stepsPerBeat: 4,
    description: 'Warm, slow worship for South African choral songs.',
    mainA: [
      ['hatClosed', '6... 5... 6... 5...'],
      ['kick', '8... .... 7... ....'],
      ['rim', '.... 6... .... 6...', 1, 2],
      ['snare', '.... 7... .... 7...', 3],
      ['shaker', '3.3. 3.3. 3.3. 3.3.', 2]
    ],
    mainB: [
      ['ride', '7.4. 6.4. 7.4. 6.4.'],
      ['kick', '9... ..5. 8... ....'],
      ['snare', '.... 8... .... 8...'],
      ['tambourine', '.... 6... .... 6...', 4]
    ]
  },

  /* ---------- American gospel ---------- */
  {
    key: 'gospel-ballad-128', slotDefault: true, genre: 'american',
    name: 'Gospel Ballad 12/8', timeSignature: '12/8', feel: 'worship', bpm: 58, stepsPerBeat: 2,
    description: 'Slow 12/8 gospel ballad; ride and a pickup on the last eighth at the peak.',
    mainA: [
      ['hatClosed', '6. 4. 4. 6. 4. 4. 6. 4. 4. 6. 4. 4.'],
      ['kick', '8. .. .. .. .. .. 7. .. .. .. .. ..'],
      ['kick', '.. .. .. .. .. 4. .. .. .. .. .. ..', 3],
      ['rim', '.. .. .. 6. .. .. .. .. .. 6. .. ..', 1, 2],
      ['snare', '.. .. .. 7. .. .. .. .. .. 7. .. ..', 3]
    ],
    mainB: [
      ['ride', '7. 4. 5. 6. 4. 5. 7. 4. 5. 6. 4. 5.'],
      ['hatPedal', '.. .. .. 5. .. .. .. .. .. 5. .. ..'],
      ['kick', '9. .. .. .. .. 5. 8. .. .. .. .. ..'],
      ['snare', '.. .. .. 8. .. .. .. .. .. 8. .. ..'],
      ['snare', '.. .. .. .. .. .. .. .. .. .. .. 3.', 5]
    ]
  },
  {
    key: 'gospel-shuffle-128', slotDefault: true, genre: 'american',
    name: 'Gospel Shuffle 12/8', timeSignature: '12/8', feel: 'praise', bpm: 96, stepsPerBeat: 2,
    description: 'Church shuffle in 12/8 with a strong two and four.',
    mainA: [
      ['hatClosed', '7. 5. 6. 7. 5. 6. 7. 5. 6. 7. 5. 6.'],
      ['kick', '9. .. 6. .. .. .. 9. .. 6. .. .. ..'],
      ['snare', '.. .. .. 9. .. .. .. .. .. 9. .. ..'],
      ['snare', '.. .. .. .. .. 3. .. .. .. .. .. 3.', 3],
      ['tambourine', '.. .. .. 7. .. .. .. .. .. 7. .. ..', 4]
    ],
    mainB: [
      ['ride', '8. 5. 6. 8. 5. 6. 8. 5. 6. 8. 5. 6.'],
      ['kick', '9. .. 7. 8. .. .. 9. .. 7. 8. .. ..'],
      ['snare', '.. .. .. X. .. .. .. .. .. X. .. 6.'],
      ['tambourine', '.. .. .. 8. .. .. .. .. .. 8. .. ..', 4]
    ]
  },
  {
    key: 'church-drive', genre: 'american',
    name: 'Church Drive 4/4', timeSignature: '4/4', feel: 'praise', bpm: 112, stepsPerBeat: 4,
    description: 'Straight-ahead church drive: eighths, a hard backbeat, tambourine on two and four.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... .... 9..6 ....'],
      ['snare', '.... X... .... X...'],
      ['snare', '.... ..3. .... .3..', 3],
      ['tambourine', '.... 7... .... 7...', 4]
    ],
    mainB: [
      ['ride', '8.6. 8.6. 8.6. 8.6.'],
      ['kick', 'X... ..7. 9..6 ....'],
      ['snare', '.... X... .... X...'],
      ['tambourine', '7.6. 7.6. 7.6. 7.6.']
    ]
  },
  {
    key: 'gospel-shout', genre: 'american',
    name: 'Gospel Shout 4/4', timeSignature: '4/4', feel: 'praise', bpm: 150, stepsPerBeat: 4, swing: 0.2,
    description: 'Shout music: kick on every beat, snare on every "and", for dancing praise.',
    mainA: [
      ['hatClosed', '7... 7... 7... 7...'],
      ['kick', '9... 9... 9... 9...'],
      ['snare', '..8. ..8. ..8. ..8.'],
      ['snare', '...4 ...4 ...4 ...4', 4],
      ['tambourine', '..7. ..7. ..7. ..7.', 3]
    ],
    mainB: [
      ['hatOpen', '..8. ..8. ..8. ..8.'],
      ['hatPedal', '7... 7... 7... 7...'],
      ['kick', 'X... X... X... X...'],
      ['snare', '..X. ..X. ..X. ..X.'],
      ['crash', 'X... .... .... ....', 5]
    ]
  },
  {
    key: 'gospel-shuffle-44', genre: 'american',
    name: 'Gospel Shuffle 4/4', timeSignature: '4/4', feel: 'praise', bpm: 92, stepsPerBeat: 3,
    description: 'Shuffle written on a triplet grid, for songs counted in four.',
    mainA: [
      ['hatClosed', '7.5 7.5 7.5 7.5'],
      ['kick', '9.. ..6 8.. ...'],
      ['snare', '... 9.. ... 9..'],
      ['snare', '..3 ... ..3 ...', 3],
      ['tambourine', '... 7.. ... 7..', 4]
    ],
    mainB: [
      ['ride', '8.6 8.6 8.6 8.6'],
      ['kick', '9.. ..7 9.. ..6'],
      ['snare', '... X.. ... X.5'],
      ['hatPedal', '... 6.. ... 6..']
    ]
  },
  {
    key: 'sunday-groove', genre: 'american',
    name: 'Sunday Groove 4/4', timeSignature: '4/4', feel: 'worship', bpm: 84, stepsPerBeat: 4, swing: 0.25,
    description: 'Laid-back, lightly swung modern gospel groove with ghost notes.',
    mainA: [
      ['hatClosed', '6.4. 6.4. 6.4. 6.4.'],
      ['kick', '9... ...6 ..7. ....'],
      ['rim', '.... 5... .... 5...', 1, 1],
      ['snare', '.... 8... .... 8...', 2],
      ['snare', '..3. ...3 .3.. ..3.', 3]
    ],
    mainB: [
      ['hatClosed', '7.5. 7.5. 7.5. 7...'],
      ['hatOpen', '.... .... .... ..6.'],
      ['kick', '9... ..6. ..8. ...6'],
      ['snare', '.... 9... .... 9...'],
      ['snare', '..3. ...3 .3.. ....', 3]
    ]
  },

  /* ---------- Caribbean gospel ---------- */
  {
    key: 'gospel-one-drop', genre: 'caribbean',
    name: 'Gospel One Drop 4/4', timeSignature: '4/4', feel: 'worship', bpm: 74, stepsPerBeat: 3,
    description: 'Reggae one drop: kick and cross-stick together on three, triplet hi-hat.',
    mainA: [
      ['hatClosed', '6.4 6.4 6.4 6.4'],
      ['kick', '... ... 8.. ...'],
      ['rim', '... ... 7.. ...', 1, 3],
      ['snare', '... ... 8.. ...', 4],
      ['shaker', '3.3 3.3 3.3 3.3', 3]
    ],
    mainB: [
      ['hatClosed', '6.5 6.5 6.5 6.5'],
      ['kick', '... ... 9.. ...'],
      ['snare', '... ... X.. ..4'],
      ['tomHigh', '... ... ... .6.', 5],
      ['shaker', '4.3 4.3 4.3 4.3']
    ]
  },
  {
    key: 'gospel-steppers', genre: 'caribbean',
    name: 'Gospel Steppers 4/4', timeSignature: '4/4', feel: 'praise', bpm: 84, stepsPerBeat: 4,
    description: 'Reggae steppers: kick on every beat, off-beat hi-hat, snare or cross-stick on three.',
    mainA: [
      ['kick', '9... 9... 9... 9...'],
      ['hatClosed', '..6. ..6. ..6. ..6.'],
      ['rim', '.... .... 7... ....', 1, 3],
      ['snare', '.... .... 9... ....', 4],
      ['shaker', '4.3. 4.3. 4.3. 4.3.', 2]
    ],
    mainB: [
      ['kick', 'X... 9... X... 9...'],
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['snare', '.... .... X... ....'],
      ['rim', '.... 6... .... 6..5'],
      ['tambourine', '.... 6... .... 6...', 4]
    ]
  },
  {
    key: 'calypso-praise', genre: 'caribbean',
    name: 'Calypso Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 118, stepsPerBeat: 4,
    description: 'Calypso-inspired praise with a bell and a kick that anticipates each half bar.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... ...7 9... ...7'],
      ['snare', '.... 8... ..6. 8...'],
      ['cowbell', '7.6. .6.6 7.6. .6.6', 3],
      ['tambourine', '..6. ..6. ..6. ..6.', 4]
    ],
    mainB: [
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['hatPedal', '6... 6... 6... 6...'],
      ['kick', '9... ...8 9... ...8'],
      ['snare', '.... 9... ..7. 9...'],
      ['cowbell', '8.7. .7.7 8.7. .7.7']
    ]
  },
  {
    key: 'soca-praise', genre: 'caribbean',
    name: 'Soca Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 134, stepsPerBeat: 4,
    description: 'Soca-inspired celebration: four on the floor, open hi-hats, bell at the top.',
    mainA: [
      ['kick', '9... 9... 9... 9...'],
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['snare', '.... 8... .... 8...'],
      ['snare', '...5 .... ...5 ....', 3],
      ['cowbell', '7.6. 7.6. 7.6. 7.6.', 4]
    ],
    mainB: [
      ['kick', 'X... X... X... X...'],
      ['hatOpen', '..8. ..8. ..8. ..8.'],
      ['snare', '...6 X... ...6 X...'],
      ['tambourine', '7575 7575 7575 7575'],
      ['cowbell', '8.7. 8.7. 8.7. 8.7.']
    ]
  },

  /* ---------- Hymns ---------- */
  {
    key: 'hymn-34', slotDefault: true, genre: 'hymns',
    name: 'Hymn 3/4', timeSignature: '3/4', feel: 'worship', bpm: 76, stepsPerBeat: 4,
    description: 'Traditional hymn in three: a kick on one and soft strokes on two and three.',
    mainA: [
      ['hatClosed', '6... 4... 4...'],
      ['hatClosed', '..3. ..3. ..3.', 2],
      ['kick', '8... .... ....'],
      ['kick', '.... .... ..4.', 3],
      ['rim', '.... 5... 5...', 1, 2],
      ['snare', '.... 6... 6...', 3]
    ],
    mainB: [
      ['ride', '7.4. 6.4. 6.4.'],
      ['hatPedal', '.... 5... 5...'],
      ['kick', '9... .... 5...'],
      ['snare', '.... 7... 7...']
    ]
  },
  {
    key: 'hymn-march-24', slotDefault: true, genre: 'hymns',
    name: 'Hymn March 2/4', timeSignature: '2/4', feel: 'worship', bpm: 96, stepsPerBeat: 4,
    description: 'Processional hymn in two.',
    mainA: [
      ['hatClosed', '6.4. 6.4.'],
      ['kick', '8... ....'],
      ['kick', '.... ..4.', 3],
      ['snare', '.... 6...']
    ],
    mainB: [
      ['ride', '7.5. 7.5.'],
      ['kick', '9... 6...'],
      ['snare', '.... 8.4.']
    ]
  },
  {
    key: 'hymn-march-44', genre: 'hymns',
    name: 'Hymn March 4/4', timeSignature: '4/4', feel: 'worship', bpm: 104, stepsPerBeat: 4,
    description: 'Marching hymn in four with snare drags; floor tom joins at the top.',
    mainA: [
      ['hatClosed', '6.4. 6.4. 6.4. 6.4.'],
      ['kick', '8... .... 8... ....'],
      ['snare', '.... 7... .... 7...'],
      ['snare', '..4. .... ..4. ..44', 3]
    ],
    mainB: [
      ['ride', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... .... 9... ....'],
      ['snare', '.... 9..5 .... 9.55'],
      ['tomFloor', '.... .... .... ..6.', 5]
    ]
  },
  {
    key: 'hymn-ballad-44', genre: 'hymns',
    name: 'Hymn Ballad 4/4', timeSignature: '4/4', feel: 'worship', bpm: 66, stepsPerBeat: 4,
    description: 'Soft hymn ballad: quarter-note hi-hat and cross-stick, snare only near the top.',
    mainA: [
      ['hatClosed', '5... 4... 5... 4...'],
      ['hatClosed', '..3. ..3. ..3. ..3.', 2],
      ['kick', '7... .... 6... ....'],
      ['rim', '.... 5... .... 5...', 1, 3],
      ['snare', '.... 7... .... 7...', 4]
    ],
    mainB: [
      ['ride', '6.4. 5.4. 6.4. 5.4.'],
      ['kick', '8... .... 7..4 ....'],
      ['snare', '.... 8... .... 8...']
    ]
  },
  {
    key: 'hymn-ballad-128', genre: 'hymns',
    name: 'Hymn Ballad 12/8', timeSignature: '12/8', feel: 'worship', bpm: 60, stepsPerBeat: 2,
    description: 'Hymns sung in a slow twelve: ride throughout, snare on two and four only at the top.',
    mainA: [
      ['ride', '5. 3. 3. 4. 3. 3. 5. 3. 3. 4. 3. 3.'],
      ['kick', '7. .. .. .. .. .. 6. .. .. .. .. ..'],
      ['rim', '.. .. .. 5. .. .. .. .. .. 5. .. ..', 1, 3],
      ['hatPedal', '.. .. .. 4. .. .. .. .. .. 4. .. ..', 3],
      ['snare', '.. .. .. 7. .. .. .. .. .. 7. .. ..', 4]
    ],
    mainB: [
      ['ride', '6. 4. 4. 5. 4. 4. 6. 4. 4. 5. 4. 4.'],
      ['kick', '8. .. .. .. .. 4. 7. .. .. .. .. ..'],
      ['snare', '.. .. .. 8. .. .. .. .. .. 8. .. ..'],
      ['hatPedal', '.. .. .. 4. .. .. .. .. .. 4. .. ..']
    ]
  },

  /* ---------- Prophetic worship ---------- */
  {
    key: 'gentle-build', genre: 'prophetic',
    name: 'Gentle Build 4/4', timeSignature: '4/4', feel: 'worship', bpm: 70, stepsPerBeat: 4,
    description: 'Made for Build: ride alone at 1, kick at 2, cross-stick at 3, snare at 4, floor tom at 5.',
    mainA: [
      ['ride', '5... 4... 5... 4...'],
      ['shaker', '3.2. 3.2. 3.2. 3.2.', 1, 3],
      ['kick', '6... .... .... ....', 2],
      ['kick', '.... .... 6... ....', 3],
      ['rim', '.... .... 6... ....', 3, 3],
      ['snare', '.... .... 8... ....', 4],
      ['tomFloor', '6.5. 6.5. 6.5. 6.5.', 5]
    ],
    mainB: [
      ['ride', '7.5. 6.5. 7.5. 6.5.'],
      ['tomFloor', '7.6. 7.6. 7.6. 7.6.'],
      ['kick', '9... ..6. 8... ....'],
      ['snare', '.... 9... .... 9...']
    ]
  },
  {
    key: 'spontaneous-worship', genre: 'prophetic',
    name: 'Spontaneous Worship 4/4', timeSignature: '4/4', feel: 'worship', bpm: 72, stepsPerBeat: 4,
    description: 'Floor-tom pulse for free worship and spontaneous songs; swells when you build.',
    mainA: [
      ['tomFloor', '5... 4... 5... 4...'],
      ['kick', '7... .... .... ....'],
      ['ride', '4.3. 4.3. 4.3. 4.3.', 2],
      ['tomHigh', '.... .... .... ..4.', 3],
      ['rim', '.... .... 6... ....', 3],
      ['shaker', '3333 3333 3333 3333', 4]
    ],
    mainB: [
      ['ride', '6.5. 6.5. 6.5. 6.5.'],
      ['tomFloor', '7.6. 7.6. 7.6. 7.6.'],
      ['kick', '8... .... 8... ....'],
      ['snare', '.... .... 9... ....']
    ]
  },
  {
    key: 'prophetic-flow-68', genre: 'prophetic',
    name: 'Prophetic Flow 6/8', timeSignature: '6/8', feel: 'worship', bpm: 60, stepsPerBeat: 2,
    description: 'Flowing 6/8 on the ride, floor tom answering, for extended worship.',
    mainA: [
      ['ride', '5. 3. 3. 4. 3. 3.'],
      ['kick', '6. .. .. .. .. ..'],
      ['tomFloor', '.. .. .. 5. .. ..', 2, 3],
      ['snare', '.. .. .. 7. .. ..', 4],
      ['shaker', '3. 2. 2. 3. 2. 2.', 3]
    ],
    mainB: [
      ['ride', '7. 5. 5. 6. 5. 5.'],
      ['tomFloor', '6. .. 5. 6. .. 5.'],
      ['kick', '9. .. .. .. .. 5.'],
      ['snare', '.. .. .. 9. .. ..']
    ]
  },

  /* ---------- Celebration ---------- */
  {
    key: 'celebration-34', slotDefault: true, genre: 'celebration',
    name: 'Celebration 3/4', timeSignature: '3/4', feel: 'praise', bpm: 132, stepsPerBeat: 4,
    description: 'Joyful praise in three.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5.'],
      ['kick', '9... .... ....'],
      ['kick', '.... .... 6...', 2],
      ['snare', '.... 8... 8...']
    ],
    mainB: [
      ['hatPedal', '6... 6... 6...'],
      ['hatOpen', '..6. ..6. ..6.'],
      ['kick', '9... ..5. 7...'],
      ['snare', '.... 9... 9...'],
      ['tambourine', '.... 7... 7...', 4]
    ]
  },
  {
    key: 'praise-march-24', slotDefault: true, genre: 'celebration',
    name: 'Praise March 2/4', timeSignature: '2/4', feel: 'praise', bpm: 120, stepsPerBeat: 4,
    description: 'Praise march in two for processions and offering songs.',
    mainA: [
      ['hatClosed', '7.5. 7.5.'],
      ['hatClosed', '.3.3 .3.3', 3],
      ['kick', '9... ..6.'],
      ['snare', '.... 9...']
    ],
    mainB: [
      ['hatPedal', '6... 6...'],
      ['hatOpen', '..7. ..7.'],
      ['kick', '9... 8...'],
      ['snare', '.... X.5.'],
      ['tambourine', '.... 7...', 4]
    ]
  },
  {
    key: 'thanksgiving-praise', genre: 'celebration',
    name: 'Thanksgiving Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 124, stepsPerBeat: 4,
    description: 'Thanksgiving dance: tambourine from intensity 2, bell from 4.',
    mainA: [
      ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... ..7. 9... ....'],
      ['snare', '.... 9... .... 9...'],
      ['tambourine', '.... 7... .... 7...', 2],
      ['cowbell', '7... 6... 7... 6...', 4]
    ],
    mainB: [
      ['hatOpen', '..8. ..8. ..8. ..8.'],
      ['hatPedal', '6... 6... 6... 6...'],
      ['kick', 'X... ..8. X... ..7.'],
      ['snare', '.... X... .... X...'],
      ['tambourine', '7575 7575 7575 7575']
    ]
  },
  {
    key: 'victory-praise', genre: 'celebration',
    name: 'Victory Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 144, stepsPerBeat: 4,
    description: 'High-energy victory praise; a crash on every bar at full intensity.',
    mainA: [
      ['hatClosed', '8... 8... 8... 8...'],
      ['hatOpen', '..7. ..7. ..7. ..7.', 3],
      ['kick', 'X... 9... X... 9...'],
      ['snare', '.... X... .... X...'],
      ['tambourine', '7.6. 7.6. 7.6. 7.6.', 2]
    ],
    mainB: [
      ['ride', '9.7. 9.7. 9.7. 9.7.'],
      ['kick', 'X... X... X... X...'],
      ['snare', '..6. X... ..6. X.6.'],
      ['tambourine', '8686 8686 8686 8686'],
      ['crash', 'X... .... .... ....', 5]
    ]
  },
  {
    key: 'victory-march-24', genre: 'celebration',
    name: 'Victory March 2/4', timeSignature: '2/4', feel: 'praise', bpm: 132, stepsPerBeat: 4,
    description: 'Fast march for victory songs, with snare drags from intensity 3.',
    mainA: [
      ['hatClosed', '7.5. 7.5.'],
      ['kick', '9... 8...'],
      ['snare', '.... 9...'],
      ['snare', '..4. ..44', 3]
    ],
    mainB: [
      ['ride', '8.6. 8.6.'],
      ['kick', 'X... 9...'],
      ['snare', '..6. X.6.'],
      ['tambourine', '7575 7575', 4]
    ]
  },
  /* ---------- Signature sounds (see band/signature.ts) ---------- */
  {
    key: 'township-log-praise', genre: 'southAfrican',
    name: 'Township Log-Drum Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 112, stepsPerBeat: 4,
    description: 'Amapiano-inspired: soft four-on-the-floor kick and rolling shaker, with space for the log drum.',
    mainA: [
      ['kick', '8... 7... 8... 7...'],
      ['shaker', '5364 5364 5364 5364'],
      ['rim', '.... ..6. .... 6..5'],
      ['hatOpen', '..5. ..5. ..5. ..5.', 2],
      ['snare', '.... 6... .... 6...', 3]
    ],
    mainB: [
      ['kick', '9... 8... 9... 8...'],
      ['shaker', '6475 6475 6475 6475'],
      ['rim', '...6 ..6. .6.. 7..6'],
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['snare', '.... 8... .... 8...'],
      ['snare', '.... .... .... .4.6', 5],
      ['tambourine', '.... 6... .... 6...', 4]
    ]
  },
  {
    key: 'zulu-stomp-praise', genre: 'southAfrican',
    name: 'Zulu-Inspired Stomp 4/4', timeSignature: '4/4', feel: 'praise', bpm: 104, stepsPerBeat: 4,
    description: 'Toms and kick stamp together like dancing feet; the cymbals stay out until the choir is full.',
    mainA: [
      ['kick', '9... .... 9... ..7.'],
      ['tomFloor', '8... ..6. 8... ....'],
      ['tomMid', '.... .5.. .... .5.5', 2],
      ['snare', '.... 7... .... 7...', 3],
      ['shaker', '5.4. 5.4. 5.4. 5.4.', 2]
    ],
    mainB: [
      ['kick', 'X... ..7. X... ..8.'],
      ['tomFloor', '9..6 ..7. 9... 7...'],
      ['tomMid', '.... .6.6 .... .6.7'],
      ['snare', '.... 9... .... 9...'],
      ['tambourine', '7.5. 7.5. 7.5. 7.5.', 4],
      ['crash', '8... .... .... ....', 5]
    ]
  },
  {
    key: 'afro-fusion-praise', genre: 'nigerian',
    name: 'Afro-Fusion Praise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 102, stepsPerBeat: 4,
    description: 'Relaxed modern Afro groove: a three-three-two kick and rim answer, with shaker sixteenths.',
    mainA: [
      ['kick', '9... ..7. .... ....'],
      ['kick', '.... .... ..6. ....', 2],
      ['rim', '...6 ..6. ...6 ..6.'],
      ['shaker', '5353 5353 5353 5353'],
      ['hatClosed', '..5. ..5. ..5. ..5.', 3]
    ],
    mainB: [
      ['kick', '9... ..8. ..7. ....'],
      ['rim', '...7 ..7. ...7 ..7.'],
      ['snare', '...4 ..8. .... ..8.'],
      ['shaker', '6464 6464 6464 6464'],
      ['hatOpen', '..6. .... ..6. ....'],
      ['tomHigh', '.... .... .... .5.6', 5]
    ]
  },
  {
    key: 'highlife-sunrise', genre: 'ghanaian',
    name: 'Highlife Sunrise 4/4', timeSignature: '4/4', feel: 'praise', bpm: 116, stepsPerBeat: 4,
    description: 'Bright highlife: bell timeline and skipping hi-hat over a light, dancing kick.',
    mainA: [
      ['cowbell', '6..5 ..5. ..5. 5...'],
      ['hatClosed', '5.6. 5.6. 5.6. 5.6.'],
      ['kick', '8... ..6. 7... ..5.'],
      ['rim', '.... 6... .... 6...', 1, 2],
      ['snare', '.... 7... .... 7...', 3],
      ['shaker', '4353 4353 4353 4353', 3]
    ],
    mainB: [
      ['cowbell', '7..6 ..6. ..6. 6...'],
      ['hatOpen', '..7. ..7. ..7. ..7.'],
      ['hatPedal', '5... 5... 5... 5...'],
      ['kick', '9... ..7. 9... .7..'],
      ['snare', '.... 8... .... 8..5'],
      ['tomHigh', '.... .... ..5. .6..', 5]
    ]
  },
  {
    key: 'ogene-victory', genre: 'igbo',
    name: 'Ogene-Inspired Victory 4/4', timeSignature: '4/4', feel: 'praise', bpm: 126, stepsPerBeat: 4,
    description: 'A talking gong pattern leads; the kick and floor tom drive beneath it.',
    mainA: [
      ['cowbell', '8.6. .6.8 ..6. 6.6.'],
      ['kick', '9... ..6. 9... ....'],
      ['tomFloor', '.... 6... .... 6..5', 2],
      ['snare', '.... 7... .... 7...', 3],
      ['shaker', '5.5. 5.5. 5.5. 5.5.']
    ],
    mainB: [
      ['cowbell', '9.7. .7.9 ..7. 7.77'],
      ['kick', 'X... ..8. X... ..6.'],
      ['tomFloor', '...6 7... ...6 7..6'],
      ['snare', '.... 9... .... 9...'],
      ['tambourine', '7575 7575 7575 7575', 4]
    ]
  },
  {
    key: 'congo-celebration', genre: 'african',
    name: 'Congo Celebration 4/4', timeSignature: '4/4', feel: 'praise', bpm: 132, stepsPerBeat: 4,
    description: 'Fast sebene-inspired dance: running hi-hat, snare chatter and a kick that never sits down.',
    mainA: [
      ['hatClosed', '7464 7464 7464 7464'],
      ['kick', '8... 7... 8... 7...'],
      ['rim', '6..6 ..6. ..6. 6...'],
      ['snare', '.... ..5. .... ..6.', 3]
    ],
    mainB: [
      ['hatOpen', '..6. ..6. ..6. ..6.'],
      ['ride', '7.5. 7.5. 7.5. 7.5.'],
      ['kick', '9... 9... 9... 9...'],
      ['snare', '7..7 ..7. ..7. 7..4'],
      ['tomHigh', '.... .... .... ..66', 5],
      ['cowbell', '6... 6... 6... 6...', 4]
    ]
  },
  {
    key: 'sahel-dance-128', genre: 'african',
    name: 'Sahel Dance 12/8', timeSignature: '12/8', feel: 'praise', bpm: 104, stepsPerBeat: 2,
    description: 'Mande-inspired 12/8: rolling toms and shaker against the dotted beat.',
    mainA: [
      ['shaker', '6. 4. 5. 6. 4. 5. 6. 4. 5. 6. 4. 5.'],
      ['kick', '8. .. .. .. .. 6. 8. .. .. .. .. ..'],
      ['tomHigh', '.. .. 5. .. 5. .. .. .. 5. .. 5. 5.', 2],
      ['rim', '.. .. .. 7. .. .. .. .. .. 7. .. ..', 1, 2],
      ['snare', '.. .. .. 7. .. .. .. .. .. 7. .. ..', 3]
    ],
    mainB: [
      ['cowbell', '7. .. 6. .. 6. 6. .. 6. .. 6. .. 6.'],
      ['shaker', '7. 5. 6. 7. 5. 6. 7. 5. 6. 7. 5. 6.'],
      ['kick', '9. .. .. .. .. 7. 9. .. .. 7. .. ..'],
      ['snare', '.. .. .. 9. .. .. .. .. .. 9. .. 5.'],
      ['tomHigh', '.. .. 6. .. 6. .. .. .. 6. .. 6. 6.'],
      ['crash', '8. .. .. .. .. .. .. .. .. .. .. ..', 5]
    ]
  },
  {
    key: 'kora-river-68', genre: 'african',
    name: 'Kora River 6/8', timeSignature: '6/8', feel: 'worship', bpm: 58, stepsPerBeat: 2,
    description: 'A quiet, flowing 6/8 that leaves the melody instruments in front.',
    mainA: [
      ['shaker', '5. 3. 3. 4. 3. 3.'],
      ['kick', '7. .. .. .. .. ..'],
      ['rim', '.. .. .. 6. .. ..', 2, 3],
      ['kick', '.. .. .. .. .. 4.', 3],
      ['snare', '.. .. .. 7. .. ..', 4]
    ],
    mainB: [
      ['ride', '7. 4. 4. 6. 4. 4.'],
      ['kick', '8. .. .. .. .. 6.'],
      ['snare', '.. .. .. 8. .. ..'],
      ['tomFloor', '.. .. .. .. 5. 6.', 5],
      ['shaker', '5. 4. 4. 5. 4. 4.']
    ]
  },
  {
    key: 'savannah-dawn', genre: 'african',
    name: 'Savannah Dawn 4/4', timeSignature: '4/4', feel: 'worship', bpm: 72, stepsPerBeat: 4,
    description: 'Soft shaker and cross-stick with a heartbeat kick, opening to toms and ride.',
    mainA: [
      ['shaker', '4... 3... 4... 3...'],
      ['kick', '7... .... ..5. ....'],
      ['shaker', '..3. ..3. ..3. ..3.', 2],
      ['rim', '.... 6... .... 6...', 2, 3],
      ['snare', '.... 7... .... 7...', 4]
    ],
    mainB: [
      ['ride', '6.4. 6.4. 6.4. 6.4.'],
      ['kick', '8... ..5. ..7. ....'],
      ['snare', '.... 8... .... 8...'],
      ['tomFloor', '.... .... .... .5.6', 5],
      ['shaker', '5353 5353 5353 5353']
    ]
  },
  {
    key: 'throne-room', genre: 'contemporary',
    name: 'Throne Room 4/4', timeSignature: '4/4', feel: 'worship', bpm: 70, stepsPerBeat: 4,
    description: 'Majestic half-time: wide spaces at first, thundering toms at full height.',
    mainA: [
      ['ride', '5... 4... 5... 4...'],
      ['kick', '8... .... .... ....'],
      ['kick', '.... .... ..5. ....', 2],
      ['rim', '.... .... 6... ....', 2, 3],
      ['snare', '.... .... 8... ....', 4]
    ],
    mainB: [
      ['crash', '8... .... .... ....', 5],
      ['ride', '8... 7... 8... 7...'],
      ['kick', 'X... ...6 ..8. ....'],
      ['snare', '.... .... X... ....'],
      ['tomFloor', '.... 7.7. .... 7.77'],
      ['tomMid', '.... .... .... .6..', 4]
    ]
  },
  {
    key: 'lagos-fire', genre: 'nigerian',
    name: 'Lagos Fire 4/4', timeSignature: '4/4', feel: 'praise', bpm: 136, stepsPerBeat: 4,
    description: 'Fast street-praise drive: a bouncing kick, rim timeline and shaker that never rests.',
    mainA: [
      ['shaker', '7474 7474 7474 7474'],
      ['kick', '9... ..7. .7.. 8...'],
      ['rim', '7..6 ..6. ..6. 6...'],
      ['snare', '.... 8... .... 8...', 3],
      ['hatOpen', '..6. ..6. ..6. ..6.', 2]
    ],
    mainB: [
      ['shaker', '8585 8585 8585 8585'],
      ['kick', 'X... ..8. .8.. 9..7'],
      ['cowbell', '8..7 ..7. ..7. 7...'],
      ['snare', '.... X... .... X.5.'],
      ['hatOpen', '..8. ..8. ..8. ..8.'],
      ['tomFloor', '.... .... .... .6.7', 5]
    ]
  },
  {
    key: 'upper-room', genre: 'prophetic',
    name: 'Upper Room 4/4', timeSignature: '4/4', feel: 'worship', bpm: 64, stepsPerBeat: 4,
    description: 'Almost silence: a felt heartbeat and a breath of cymbal, for prayer.',
    mainA: [
      ['kick', '6... .... .... ....'],
      ['ride', '.... 3... .... 3...'],
      ['kick', '...4 .... .... ....', 2],
      ['rim', '.... .... .... 5...', 3, 3],
      ['snare', '.... .... .... 6...', 4]
    ],
    mainB: [
      ['ride', '6... 5... 6... 5...'],
      ['kick', '8..5 .... 7... ....'],
      ['snare', '.... .... 7... ....'],
      ['tomFloor', '.... .... .... 5.6.', 4]
    ]
  },
  {
    key: 'healing-rain-68', genre: 'african',
    name: 'Healing Rain 6/8', timeSignature: '6/8', feel: 'worship', bpm: 60, stepsPerBeat: 2,
    description: 'Raindrop hi-hat and a slow sway, filling out with toms as the choir rises.',
    mainA: [
      ['hatClosed', '5. .. 4. .. 5. ..'],
      ['kick', '7. .. .. .. .. 4.'],
      ['shaker', '.. 3. .. 3. .. 3.', 2],
      ['rim', '.. .. .. 6. .. ..', 2, 3],
      ['snare', '.. .. .. 7. .. ..', 4]
    ],
    mainB: [
      ['ride', '7. .. 5. 6. .. 5.'],
      ['kick', '8. .. 6. .. .. 5.'],
      ['snare', '.. .. .. 8. .. ..'],
      ['shaker', '5. 4. 4. 5. 4. 4.'],
      ['tomMid', '.. .. .. .. 5. ..', 5],
      ['tomFloor', '.. .. .. .. .. 6.', 4]
    ]
  },
  {
    key: 'midnight-watch', genre: 'prophetic',
    name: 'Midnight Watch 4/4', timeSignature: '4/4', feel: 'worship', bpm: 62, stepsPerBeat: 4,
    description: 'Free and patient: single low toms and long spaces for spontaneous song.',
    mainA: [
      ['tomFloor', '6... .... .... ....'],
      ['ride', '.... .... 4... ....'],
      ['tomFloor', '.... .... ..4. ....', 2],
      ['kick', '6... .... .... ....', 3],
      ['rim', '.... .... 5... ....', 3, 3],
      ['snare', '.... .... 6... ....', 4]
    ],
    mainB: [
      ['ride', '6... 4... 6... 4...'],
      ['kick', '8... .... ..6. ....'],
      ['tomFloor', '..5. .... .... .5.6'],
      ['snare', '.... .... 7... ....'],
      ['tomMid', '.... .... .... 5...', 5]
    ]
  }
]
