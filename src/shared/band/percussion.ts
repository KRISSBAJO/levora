/**
 * The virtual percussionist: what the hand drums play in one bar. Pure and
 * seeded. Unlike the other musicians it needs no chords.
 *
 * Patterns are written on a grid of pulses: sixteenth notes in simple meters
 * (a 16-pulse, four-beat cycle) and eighth notes in 6/8 and 12/8 (the
 * 12-pulse cycle of the West African bell pattern, carried across bars).
 * Letters are strokes; an upper-case letter is accented; "." is a rest.
 */
import { seeded } from '../ai/random'
import type { Ensemble, HandDrum } from './settings'

export type PercSound =
  | 'congaOpen'
  | 'congaSlap'
  | 'congaMute'
  | 'tumba'
  | 'bongoHigh'
  | 'bongoLow'
  | 'shekere'
  | 'djembeBass'
  | 'djembeTone'
  | 'djembeSlap'
  | 'talking'
  | 'dundun'
  | 'bataLow' | 'bataSlap'
  | 'agogoHigh' | 'agogoLow'
  | 'ogeneOpen' | 'ogeneMute'

export function drumFor(sound: PercSound): HandDrum {
  if (sound === 'tumba' || sound.startsWith('conga')) return 'congas'
  if (sound.startsWith('bongo')) return 'bongos'
  if (sound.startsWith('bata')) return 'bata'
  if (sound.startsWith('agogo')) return 'agogo'
  if (sound.startsWith('ogene')) return 'ogene'
  if (sound.startsWith('djembe')) return 'djembe'
  return sound === 'talking' || sound === 'dundun' ? sound : 'shekere'
}

export interface PercHit {
  /** Beats from the start of the bar. */
  at: number
  sound: PercSound
  velocity: number
  /** Talking drum: how hard the strings are squeezed, 0 (low) to 1 (high). */
  pitch?: number
  /** Talking drum: semitones the note glides by. */
  bend?: number
}

export interface PercBarInput {
  barIndex: number
  beatsPerBar: number
  compound: boolean
  swing: number
  ensemble: Ensemble
  drums: Partial<Record<HandDrum, boolean>>
  levels?: Partial<Record<HandDrum, number>>
  intensity: number
  part: 'intro' | 'mainA' | 'mainB' | 'fill' | 'fillLong' | 'break' | 'ending'
  seed: number
}

type Strokes = Record<string, PercSound>

const CONGA: Strokes = { m: 'congaMute', s: 'congaSlap', o: 'congaOpen', l: 'tumba' }
const BONGO: Strokes = { h: 'bongoHigh', l: 'bongoLow' }
const DJEMBE: Strokes = { b: 'djembeBass', t: 'djembeTone', s: 'djembeSlap' }
const SHEKERE: Strokes = { s: 'shekere' }

/** Patterns by meter, by the lowest intensity they are used at. */
const SIMPLE = {
  shekere: [
    [1, 'S...s...S...s...'],
    [2, 's.S.s.S.s.S.s.S.'],
    [4, 'ssSsssSsssSsssSs']
  ],
  tumbao: [
    [1, '............o.o.'],
    [2, 'm.m.s.m.m.m.o.o.'],
    [3, 'm.m.S.m.m.m.o.ol']
  ],
  africanCongas: [
    [1, 'o.......o.......'],
    [2, '..S.o.oo..S.o.oo']
  ],
  bongos: [
    [2, 'H.h.h.l.H.h.h.l.'],
    [5, 'Hhh.hhl.Hhh.hhl.']
  ],
  djembe: [
    [2, 'b.......b...s...'],
    [3, 'b..tt.s.b.t.s.ss']
  ]
} as const

const COMPOUND = {
  shekere: [
    [1, 'S.....S.....'],
    [2, 'S.s.ss.s.s.s']
  ],
  tumbao: [
    [1, 'o.....o.....'],
    [2, 'o..s.oo..s.o']
  ],
  africanCongas: [
    [1, 'o.....o.....'],
    [2, 'o..s.oo..s.o']
  ],
  bongos: [[2, 'h.hl.hh.hl.h']],
  djembe: [
    [2, 'b.....b.....'],
    [3, 'b.ts.tb.ts.t']
  ]
} as const

/** Talking drum calls: [pulse, pitch, bend]. */
const TALK_SIMPLE: [number, number, number][][] = [
  [[0,.28,8],[2,.86,-2],[3,.52,0],[5,.76,-8],[8,.23,6],[10,.74,0],[11,.42,0],[13,.86,-6]],
  [[0,.78,-7],[3,.35,5],[5,.76,0],[6,.55,0],[8,.22,9],[12,.85,-4],[14,.27,4]],
  [[0,.34,6],[2,.81,0],[4,.78,-9],[7,.24,0],[8,.38,5],[10,.85,-3],[13,.5,4],[15,.36,0]],
  [[0, 0.9, 0], [3, 0.2, 0], [6, 0.9, -5], [10, 0.25, 0], [12, 0.85, 0], [14, 0.55, 4]],
  [[2, 0.5, 0], [4, 0.95, -4], [8, 0.2, 0], [9, 0.2, 0], [11, 0.85, 0], [14, 0.9, -7]],
  [[0, 0.2, 5], [8, 0.85, -3]]
]
const TALK_COMPOUND: [number, number, number][][] = [
  [[0, 0.9, 0], [3, 0.25, 4], [6, 0.9, 0], [8, 0.2, 0], [10, 0.85, -5]],
  [[0, 0.2, 5], [6, 0.85, -3]]
]

function pick(levels: readonly (readonly [number, string])[], intensity: number): string | null {
  let out: string | null = null
  for (const [min, p] of levels) if (intensity >= min) out = p
  return out
}

export function percussionBar(i: PercBarInput): PercHit[] {
  const hits = strokesForBar(i)
  if (!i.levels) return hits
  return hits.filter(hit => {
    const gain = i.levels?.[drumFor(hit.sound)] ?? 1
    hit.velocity *= Math.sqrt(gain)
    return gain > 0
  })
}

function strokesForBar(i: PercBarInput): PercHit[] {
  const out: PercHit[] = []
  const on = i.drums
  if (!Object.values(on).some(Boolean)) return out
  const rand = seeded(i.seed)
  const bpb = i.beatsPerBar
  const perBeat = i.compound ? 1 : 4
  const cycle = i.compound ? 12 : 16
  const pulses = bpb * perBeat
  const offset = i.compound ? (i.barIndex * pulses) % cycle : 0
  const atOf = (p: number): number => (i.compound ? p : (p + (p % 2 === 1 ? i.swing : 0)) / perBeat)
  const soft = i.ensemble === 'worship' ? 0.8 : 1
  const intensity = i.part === 'intro' ? Math.min(2, i.intensity) : i.part === 'break' ? 2 : i.intensity
  const vel = (accent: boolean, scale = 1): number =>
    Math.max(0.1, Math.min(1, (0.45 + 0.08 * intensity + (accent ? 0.15 : 0) + (rand() - 0.5) * 0.1) * scale * soft))
  const patterns = i.compound ? COMPOUND : SIMPLE
  const african = i.ensemble === 'highlife' || i.ensemble === 'afrobeat' || i.ensemble === 'full'

  if (i.part === 'ending') {
    if (on.dundun) out.push({at:0,sound:'dundun',velocity:vel(true),pitch:.75,bend:-8})
    if (on.bata) out.push({at:0,sound:'bataLow',velocity:vel(true)})
    if (on.agogo) out.push({at:0,sound:'agogoHigh',velocity:vel(true)})
    if (on.ogene) out.push({at:0,sound:'ogeneOpen',velocity:vel(true)})
    if (on.congas) out.push({ at: 0, sound: 'congaOpen', velocity: vel(true) }, { at: 0, sound: 'tumba', velocity: vel(true) })
    if (on.shekere) out.push({ at: 0, sound: 'shekere', velocity: vel(true) })
    if (on.djembe) out.push({ at: 0, sound: 'djembeBass', velocity: vel(true) })
    if (on.talking) out.push({ at: 0, sound: 'talking', velocity: vel(true), pitch: 0.2, bend: 7 })
    return out
  }

  const fill = i.part === 'fill' || i.part === 'fillLong'
  const fillFrom = fill ? pulses - (i.part === 'fillLong' ? 2 : 1) * perBeat : pulses
  const play = (pattern: string | null, strokes: Strokes, scale = 1): void => {
    if (!pattern) return
    for (let p = 0; p < Math.min(pulses, fillFrom); p++) {
      const ch = pattern[(p + offset) % cycle]
      if (!ch || ch === '.') continue
      const sound = strokes[ch.toLowerCase()]
      if (!sound) continue
      const accent = ch !== ch.toLowerCase()
      out.push({ at: atOf(p), sound, velocity: vel(accent, sound === 'congaMute' ? 0.6 * scale : scale) })
    }
  }

  if (on.shekere) play(pick(patterns.shekere, intensity), SHEKERE, 0.8)
  if (on.congas) play(pick(african ? patterns.africanCongas : patterns.tumbao, intensity), CONGA)
  if (on.bongos && i.part !== 'break') play(pick(patterns.bongos, i.ensemble === 'gospel' ? intensity : intensity - 1), BONGO, 0.9)
  if (on.djembe && i.part !== 'break') play(pick(patterns.djembe, intensity), DJEMBE)

  const praise = i.ensemble === 'nigerian'
  const response = Math.floor((i.compound ? i.barIndex * pulses : i.barIndex * cycle) / cycle) % 2 === 1
  if (i.part !== 'break') {
    const busy = intensity >= 3
    if (on.agogo) play(i.compound ? 'L.h.lH.l.h.l' : busy ? 'L..h..H...l.H..h' : 'L.....h...l.H...', {l:'agogoLow',h:'agogoHigh'}, .78)
    if (on.ogene) play(i.compound ? '..O.m..O..m.' : busy ? '..O.m..o.M....o.' : '..O......m....o.', {o:'ogeneOpen',m:'ogeneMute'}, .83)
    if (on.bata) play(i.compound ? 'B.s..b.S.b.s' : busy ? 'B..s.b.S..b.s..s' : 'B....s..b...S...', {b:'bataLow',s:'bataSlap'}, .85)
    if (on.dundun) {
      const answer = response || !on.talking
      const phrase = answer ? [[0,.3,5],[3,.85,-6],[6,.45,3],[9,.2,-3],[11,.7,-5]] : [[0,.2,-2],[8,.35,3]]
      for (const [pulse,pitch,bend] of phrase) {
        const q = pulse - offset
        if (q >= 0 && q < fillFrom && (intensity > 1 || pulse % 2 === 0))
          out.push({at:atOf(q),sound:'dundun',velocity:vel(pulse===0,answer ? 1 : .75),pitch,bend})
      }
    }
  }

  if (on.talking && i.part !== 'break' && (praise || intensity >= 3)) {
    const calls = i.compound ? TALK_COMPOUND : TALK_SIMPLE
    const phrase = praise && !on.dundun && !i.compound ? calls[i.barIndex % (calls.length-1)]
      : intensity >= 4 || (praise && intensity >= 2) ? calls[Math.floor(rand() * (calls.length - 1))] : calls[calls.length - 1]
    // Every other bar, so it calls and leaves room for the answer.
    if (!response || intensity >= 5 || (praise && !on.dundun)) {
      for (const [p, pitch, bend] of phrase) {
        const q = p - offset
        if (q >= 0 && q < Math.min(pulses, fillFrom)) out.push({ at: atOf(q), sound: 'talking', velocity: vel(pitch > 0.7), pitch, bend: bend || undefined })
      }
    }
  }

  if (fill) {
    // The fill: the talking drum climbs into the next section, or the congas and bongos roll.
    const count = pulses - fillFrom
    for (let k = 0; k < count; k++) {
      const p = fillFrom + k
      const rise = k / Math.max(1, count - 1)
      if (on.talking) out.push({ at: atOf(p), sound: 'talking', velocity: Math.min(1, 0.55 + 0.4 * rise), pitch: 0.2 + 0.75 * rise, bend: k === count - 1 ? 3 : undefined })
      else if (on.dundun) out.push({at:atOf(p),sound:'dundun',velocity:vel(true),pitch:rise,bend:4})
      else if (on.bata) out.push({at:atOf(p),sound:k%2?'bataSlap':'bataLow',velocity:vel(true)})
      else if (on.congas || on.bongos || on.djembe) {
        const sound: PercSound = on.bongos && k % 2 ? 'bongoHigh' : on.congas ? (k % 2 ? 'congaSlap' : 'congaOpen') : k % 2 ? 'djembeSlap' : 'djembeTone'
        out.push({ at: atOf(p), sound, velocity: Math.min(1, 0.5 + 0.45 * rise) })
      }
    }
    if (on.shekere) out.push({ at: atOf(fillFrom), sound: 'shekere', velocity: vel(true) })
  }
  return out.sort((a, b) => a.at - b.at)
}
