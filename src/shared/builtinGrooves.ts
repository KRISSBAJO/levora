/**
 * Built-in grooves: a Worship and a Praise groove for every supported time
 * signature, so the drummer can play anything out of the box. Phase 6
 * replaces these with the curated, recorded library; these are written for
 * Levora and are free to use and edit.
 *
 * Notation (see parseSteps): one character per step, '.' rest, '1'–'9'
 * velocity, 'X' full. Groups of characters are one counted beat.
 */
import type { InstrumentId } from './kit'
import type { TimeSignature } from './types'
import {
  BUILT_IN_PREFIX,
  beatsInBar,
  isCompound,
  parseSteps,
  stepsPerBar,
  type Feel,
  type Groove,
  type Pattern,
  type StepsPerBeat,
  type Track
} from './groove'

type Row = [InstrumentId, string, number?, number?]

const t = (g: GrooveBase, [instrument, notes, min = 1, max = 5]: Row, bars: number): Track => {
  const steps = parseSteps(notes)
  if (steps.length === 0 || steps.length % stepsPerBar(g) !== 0) {
    throw new Error(`Built-in groove row for ${instrument} has ${steps.length} steps; a bar has ${stepsPerBar(g)}`)
  }
  const need = stepsPerBar(g) * bars
  // A one-bar row in a longer pattern repeats.
  const full = Array.from({ length: need }, (_, i) => steps[i % steps.length] ?? 0)
  return { instrument, minIntensity: min, maxIntensity: max, steps: full }
}

type GrooveBase = Pick<Groove, 'timeSignature' | 'stepsPerBeat'>

const pattern = (g: GrooveBase, rows: Row[], bars = 1): Pattern => ({ bars, tracks: rows.map((r) => t(g, r, bars)) })

const CYMBALS: InstrumentId[] = ['hatClosed', 'hatOpen', 'hatPedal', 'ride']

/** Notes per "pulse": the counted beat in simple meters, the dotted beat (three eighths) in compound ones. */
const pulseSteps = (g: GrooveBase): number => (isCompound(g.timeSignature) ? 3 : 1) * g.stepsPerBeat

/** Intro: the cymbal part of the groove with a kick on one and a snare pickup into the groove. */
function makeIntro(g: GrooveBase, main: Pattern): Pattern {
  const per = stepsPerBar(g)
  const tracks: Track[] = main.tracks
    .filter((tr) => CYMBALS.includes(tr.instrument))
    .map((tr) => ({ ...tr, steps: tr.steps.slice(0, per) }))
  const kick = new Array(per).fill(0)
  kick[0] = 0.8
  const snare = new Array(per).fill(0)
  const pickup = pulseSteps(g)
  const every = isCompound(g.timeSignature) ? 2 : 1
  for (let i = per - pickup, n = 0; i < per; i += every, n++) snare[i] = Math.round(Math.min(1, 0.4 + n * (0.5 / (pickup / every))) * 100) / 100
  tracks.push({ instrument: 'kick', minIntensity: 1, maxIntensity: 5, steps: kick })
  tracks.push({ instrument: 'snare', minIntensity: 1, maxIntensity: 5, steps: snare })
  return { bars: 1, tracks }
}

/** Fill: the groove for the first half of the bar, then a run down the toms that gets louder. */
function makeFill(g: GrooveBase, main: Pattern): Pattern {
  const per = stepsPerBar(g)
  const runStart = Math.floor(beatsInBar(g.timeSignature) / 2) * g.stepsPerBeat
  const tracks: Track[] = main.tracks.map((tr) => ({
    ...tr,
    steps: tr.steps.slice(0, per).map((v, i) => (i < runStart ? v : 0))
  }))
  const voices: InstrumentId[] = ['snare', 'tomHigh', 'tomMid', 'tomFloor']
  const rows = Object.fromEntries(voices.map((v) => [v, new Array(per).fill(0)])) as Record<string, number[]>
  const kick = new Array(per).fill(0)
  // Sixteenths in simple meters, eighths in compound ones.
  const every = isCompound(g.timeSignature) && g.stepsPerBeat === 2 ? 2 : 1
  const runLength = per - runStart
  for (let i = runStart; i < per; i += every) {
    const progress = (i - runStart) / runLength
    rows[voices[Math.min(3, Math.floor(progress * 4))]][i] = Math.round((0.55 + progress * 0.4) * 100) / 100
  }
  for (let i = runStart; i < per; i += pulseSteps(g)) kick[i] = 0.6
  for (const v of voices) tracks.push({ instrument: v, minIntensity: 1, maxIntensity: 5, steps: rows[v] })
  tracks.push({ instrument: 'kick', minIntensity: 1, maxIntensity: 5, steps: kick })
  return { bars: 1, tracks }
}

/** Break: one big hit on one, then the band drops out (a "stop"). */
function makeBreak(g: GrooveBase): Pattern {
  const one = (v: string): string => v + '.'.repeat(stepsPerBar(g) - 1)
  return pattern(g, [
    ['crash', one('X')],
    ['kick', one('X')]
  ])
}

/** Ending: crash, kick and floor tom together on one, left to ring. */
function makeEnding(g: GrooveBase): Pattern {
  const one = (v: string): string => v + '.'.repeat(stepsPerBar(g) - 1)
  return pattern(g, [
    ['crash', one('X')],
    ['kick', one('X')],
    ['tomFloor', one('7')]
  ])
}

function groove(
  sig: TimeSignature,
  feel: Feel,
  name: string,
  bpm: number,
  stepsPerBeat: StepsPerBeat,
  mainA: Row[],
  mainB: Row[],
  opts: { mainABars?: number; swing?: number } = {}
): Groove {
  const base: GrooveBase = { timeSignature: sig, stepsPerBeat }
  const a = pattern(base, mainA, opts.mainABars ?? 1)
  return {
    id: builtInGrooveId(sig, feel),
    name,
    timeSignature: sig,
    feel,
    bpm,
    stepsPerBeat,
    swing: opts.swing ?? 0,
    humanizeMs: 6,
    humanizeVelocity: 0.06,
    parts: {
      intro: makeIntro(base, a),
      mainA: a,
      mainB: pattern(base, mainB),
      fill: makeFill(base, a),
      break: makeBreak(base),
      ending: makeEnding(base)
    }
  }
}

export const builtInGrooveId = (sig: TimeSignature, feel: Feel): string => `${BUILT_IN_PREFIX}${sig.replace('/', '-')}-${feel}`

export function builtInGrooves(): Groove[] {
  return [
    // 4/4 — contemporary worship and praise
    groove('4/4', 'worship', 'Soft Worship 4/4', 68, 4,
      [
        ['hatClosed', '6... 6... 6... 6...'],
        ['hatClosed', '..4. ..4. ..4. ..4.', 2],
        ['kick', '8... .... 7... ....'],
        ['kick', '.... .... ..5. ....', 3],
        ['rim', '.... 6... .... 6...', 1, 2],
        ['snare', '.... 7... .... 7...', 3]
      ],
      [
        ['ride', '7.4. 6.4. 7.4. 6.4.'],
        ['hatPedal', '.... 5... .... 5...'],
        ['kick', '9... ..5. 8... ....'],
        ['snare', '.... 8... .... 8...'],
        ['snare', '.... .... .... ..3.', 5]
      ]),
    groove('4/4', 'praise', 'Driving Praise 4/4', 118, 4,
      [
        ['hatClosed', '7.5. 7.5. 7.5. 7.5.'],
        ['hatClosed', '.3.3 .3.3 .3.3 .3.3', 3],
        ['kick', '9... ..7. 9... ....'],
        ['kick', '.... .... .... ..6.', 2],
        ['snare', '.... 9... .... 9...'],
        ['snare', '.... .... .3.. ....', 4]
      ],
      [
        ['hatPedal', '6... 6... 6... 6...'],
        ['hatOpen', '..7. ..7. ..7. ..7.'],
        ['kick', '9... 8... 9... 8...'],
        ['snare', '.... X... .... X...'],
        ['snare', '.... .... .... ..5.', 5],
        ['tambourine', '.... 7... .... 7...', 4]
      ]),

    // 3/4 — hymns and traditional worship
    groove('3/4', 'worship', 'Hymn 3/4', 76, 4,
      [
        ['hatClosed', '6... 4... 4...'],
        ['hatClosed', '..3. ..3. ..3.', 2],
        ['kick', '8... .... ....'],
        ['kick', '.... .... ..4.', 3],
        ['rim', '.... 5... 5...', 1, 2],
        ['snare', '.... 6... 6...', 3]
      ],
      [
        ['ride', '7.4. 6.4. 6.4.'],
        ['hatPedal', '.... 5... 5...'],
        ['kick', '9... .... 5...'],
        ['snare', '.... 7... 7...']
      ]),
    groove('3/4', 'praise', 'Celebration 3/4', 132, 4,
      [
        ['hatClosed', '7.5. 7.5. 7.5.'],
        ['kick', '9... .... ....'],
        ['kick', '.... .... 6...', 2],
        ['snare', '.... 8... 8...']
      ],
      [
        ['hatPedal', '6... 6... 6...'],
        ['hatOpen', '..6. ..6. ..6.'],
        ['kick', '9... ..5. 7...'],
        ['snare', '.... 9... 9...'],
        ['tambourine', '.... 7... 7...', 4]
      ]),

    // 2/4 — march and traditional praise
    groove('2/4', 'worship', 'Hymn March 2/4', 96, 4,
      [
        ['hatClosed', '6.4. 6.4.'],
        ['kick', '8... ....'],
        ['kick', '.... ..4.', 3],
        ['snare', '.... 6...']
      ],
      [
        ['ride', '7.5. 7.5.'],
        ['kick', '9... 6...'],
        ['snare', '.... 8.4.']
      ]),
    groove('2/4', 'praise', 'Praise March 2/4', 120, 4,
      [
        ['hatClosed', '7.5. 7.5.'],
        ['hatClosed', '.3.3 .3.3', 3],
        ['kick', '9... ..6.'],
        ['snare', '.... 9...']
      ],
      [
        ['hatPedal', '6... 6...'],
        ['hatOpen', '..7. ..7.'],
        ['kick', '9... 8...'],
        ['snare', '.... X.5.'],
        ['tambourine', '.... 7...', 4]
      ]),

    // 6/8 — African worship and gospel. Each character group is one eighth note.
    groove('6/8', 'worship', 'African Worship 6/8', 56, 2,
      [
        ['hatClosed', '6. 4. 4. 6. 4. 4.'],
        ['kick', '8. .. .. .. .. ..'],
        ['kick', '.. .. .. .. .. 4.', 3],
        ['rim', '.. .. .. 6. .. ..', 1, 2],
        ['snare', '.. .. .. 7. .. ..', 3]
      ],
      [
        ['ride', '7. 4. 5. 6. 4. 5.'],
        ['hatPedal', '.. .. .. 5. .. ..'],
        ['kick', '9. .. 5. .. .. ..'],
        ['snare', '.. .. .. 8. .. ..'],
        ['shaker', '43 43 43 43 43 43', 4]
      ]),
    groove('6/8', 'praise', 'Afro-Gospel 6/8', 100, 2,
      [
        ['hatClosed', '7. 5. 5. 7. 5. 5.'],
        ['kick', '9. .. 6. 8. .. ..'],
        ['snare', '.. .. .. 9. .. ..'],
        // The two-bar bell pattern heard all over West African gospel.
        ['cowbell', '7. .. 6. .. 6. 7.  .. 6. .. 6. .. 6.', 3]
      ],
      [
        ['ride', '8. 6. 6. 8. 6. 6.'],
        ['kick', '9. .. 6. 9. .. 6.'],
        ['snare', '.. .. .. X. .. 5.'],
        ['tambourine', '.. .. .. 8. .. ..', 4],
        ['shaker', '54 54 54 54 54 54']
      ],
      { mainABars: 2 }),

    // 12/8 — gospel ballads and blues. Each character group is one eighth note.
    groove('12/8', 'worship', 'Gospel Ballad 12/8', 58, 2,
      [
        ['hatClosed', '6. 4. 4. 6. 4. 4. 6. 4. 4. 6. 4. 4.'],
        ['kick', '8. .. .. .. .. .. 7. .. .. .. .. ..'],
        ['kick', '.. .. .. .. .. 4. .. .. .. .. .. ..', 3],
        ['rim', '.. .. .. 6. .. .. .. .. .. 6. .. ..', 1, 2],
        ['snare', '.. .. .. 7. .. .. .. .. .. 7. .. ..', 3]
      ],
      [
        ['ride', '7. 4. 5. 6. 4. 5. 7. 4. 5. 6. 4. 5.'],
        ['hatPedal', '.. .. .. 5. .. .. .. .. .. 5. .. ..'],
        ['kick', '9. .. .. .. .. 5. 8. .. .. .. .. ..'],
        ['snare', '.. .. .. 8. .. .. .. .. .. 8. .. ..'],
        ['snare', '.. .. .. .. .. .. .. .. .. .. .. 3.', 5]
      ]),
    groove('12/8', 'praise', 'Gospel Shuffle 12/8', 96, 2,
      [
        ['hatClosed', '7. 5. 6. 7. 5. 6. 7. 5. 6. 7. 5. 6.'],
        ['kick', '9. .. 6. .. .. .. 9. .. 6. .. .. ..'],
        ['snare', '.. .. .. 9. .. .. .. .. .. 9. .. ..'],
        ['snare', '.. .. .. .. .. 3. .. .. .. .. .. 3.', 4]
      ],
      [
        ['ride', '8. 5. 6. 8. 5. 6. 8. 5. 6. 8. 5. 6.'],
        ['kick', '9. .. 7. 8. .. .. 9. .. 7. 8. .. ..'],
        ['snare', '.. .. .. X. .. .. .. .. .. X. .. 6.'],
        ['tambourine', '.. .. .. 8. .. .. .. .. .. 8. .. ..', 4]
      ])
  ]
}
