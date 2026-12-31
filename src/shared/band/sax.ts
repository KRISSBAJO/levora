/**
 * The Sax Studio's music, and what the Trumpet Studio shares with it: what each saxophone can reach, its fingerings, the
 * notes that fit, and the phrases Levora plays when it takes a turn. Pure data
 * and rules; the audio and the picture are elsewhere.
 */
import type { Chord } from './harmony'

export type SaxId = 'alto' | 'tenor' | 'soprano'
/** One trumpet, and what is in its bell. */
export type TrumpetId = 'open' | 'straight' | 'harmon'
/** Any horn with one breath and one note at a time. */
export type WindId = SaxId | TrumpetId
interface Wind<I> { id: I; name: string; lo: number; hi: number; up: number }
/** `up`: how far above the sounding note a player reads it. */
export const SAXES: Wind<SaxId>[] = [
  { id: 'alto', name: 'Alto', lo: 49, hi: 80, up: 9 },
  { id: 'tenor', name: 'Tenor', lo: 44, hi: 75, up: 14 },
  { id: 'soprano', name: 'Soprano', lo: 56, hi: 87, up: 2 }
]
export const TRUMPETS: Wind<TrumpetId>[] = [
  { id: 'open', name: 'Open', lo: 52, hi: 84, up: 2 },
  { id: 'straight', name: 'Straight mute', lo: 54, hi: 82, up: 2 },
  { id: 'harmon', name: 'Harmon mute', lo: 54, hi: 82, up: 2 }
]
const WINDS: Wind<WindId>[] = [...SAXES, ...TRUMPETS]
export const saxOf = (id: WindId): Wind<WindId> => WINDS.find((s) => s.id === id)!
export const isTrumpet = (id: WindId): id is TrumpetId => TRUMPETS.some((t) => t.id === id)
const mod12 = (n: number): number => ((n % 12) + 12) % 12

/* ---------- fingers ---------- */

/** Holes along the tube, from the first below the neck to low B flat at the bell. */
export const CUPS = 15
export interface Fingering {
  /** How many holes are covered, counted from the mouthpiece. */
  closed: number
  octave: boolean
  /** The palm keys that open for the highest notes, 0–4. */
  palm: number
}
/** How the note is held on that saxophone: each hole covered is a semitone lower, and the octave key starts again above. */
export function fingering(id: SaxId, midi: number): Fingering {
  const written = midi + saxOf(id).up
  if (written <= 73) return { closed: Math.max(0, Math.min(CUPS, 73 - written)), octave: false, palm: 0 }
  if (written <= 85) return { closed: 85 - written, octave: true, palm: 0 }
  return { closed: 0, octave: true, palm: Math.min(4, written - 85) }
}

/* ---------- notes that fit ---------- */

/** Steps of the key that fit over all of its chords. */
export const SAFE = [0, 2, 4, 7, 9] as const
export interface SaxZone { midi: number; root: boolean }
/** The notes to touch along the horn: those that fit, or every one. */
export function zones(id: WindId, tonic: number, safe: boolean): SaxZone[] {
  const { lo, hi } = saxOf(id)
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
    .filter((m) => !safe || (SAFE as readonly number[]).includes(mod12(m - tonic)))
    .map((midi) => ({ midi, root: mod12(midi - tonic) === 0 }))
}
const nearest = (list: number[], to: number): number => list.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a), list[0])
/** The note of the chord closest to one that is wanted, within reach. */
export function onChord(id: WindId, chord: Chord | null, midi: number): number {
  const { lo, hi } = saxOf(id)
  if (!chord) return Math.max(lo, Math.min(hi, midi))
  const tones = new Set(chord.intervals.map((i) => mod12(chord.root + i)))
  const all = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((m) => tones.has(mod12(m)))
  return all.length ? nearest(all, midi) : midi
}
/** What the other saxophones play under the tune: notes of the chord, a third or more apart. */
export function under(id: WindId, chord: Chord | null, tonic: number, midi: number, many: number): number[] {
  const { lo } = saxOf(id)
  // Off the chord the others move with the tune, in the key.
  const tones = new Set(chord ? chord.intervals.map((i) => mod12(chord.root + i)) : [0, 4, 7].map((i) => mod12(tonic + i)))
  const key = new Set([0, 2, 4, 5, 7, 9, 11].map((i) => mod12(tonic + i)))
  const from = tones.has(mod12(midi)) ? tones : key
  const out: number[] = []
  let m = midi
  while (out.length < many && m > lo) {
    m--
    const above = out.at(-1) ?? midi
    if (from.has(mod12(m)) && above - m >= 3) out.push(m)
  }
  return out
}

/* ---------- phrases ---------- */

export const FEELS = [
  { id: 'worship', name: 'Worship' },
  { id: 'smooth', name: 'Smooth' },
  { id: 'gospel', name: 'Gospel' },
  { id: 'highlife', name: 'Highlife' },
  { id: 'praise', name: 'Praise' }
] as const
export type FeelId = (typeof FEELS)[number]['id']

export const PHRASES = [
  { id: 'answer', name: 'Answer' },
  { id: 'rise', name: 'Rise' },
  { id: 'fall', name: 'Fall' },
  { id: 'swell', name: 'Swell' },
  { id: 'run', name: 'Run' },
  { id: 'riff', name: 'Riff' },
  { id: 'shout', name: 'Shout' },
  { id: 'ending', name: 'Ending' }
] as const
/** Fanfare is the trumpet's own. */
export type PhraseId = (typeof PHRASES)[number]['id'] | 'fanfare'

export interface SaxStep {
  /** Beats from the start of the phrase. */
  at: number
  /** Beats it lasts. */
  len: number
  midi: number
  velocity: number
  /** Joined to the note before without a new tongue. */
  slur: boolean
  /** Lands on the chord that sounds at that moment. */
  strong: boolean
  /** `shake`: the lips throw the note up and back, fast. */
  how?: 'scoop' | 'fall' | 'grace' | 'shake'
}
export interface Phrase { beats: number; steps: SaxStep[] }

/** [when, how long, steps along the scale from the note before]. In quarters; a bar in threes stretches them. */
type Line = [number, number, number][]
const LINES: Record<PhraseId, Line[]> = {
  answer: [
    [[0.5, 0.5, 0], [1, 0.5, 1], [1.5, 0.5, 1], [2, 2, -1]],
    [[0.5, 0.5, 0], [1, 1, 2], [2, 0.5, -1], [2.5, 1.5, -1]],
    [[1, 0.5, 0], [1.5, 0.5, -1], [2, 0.5, 1], [2.5, 1.5, 1]]
  ],
  rise: [
    [[0, 0.5, 0], [0.5, 0.5, 1], [1, 0.5, 1], [1.5, 0.5, 1], [2, 2, 1]],
    [[0, 1, 0], [1, 0.5, 1], [1.5, 0.5, 1], [2, 0.5, -1], [2.5, 0.5, 2], [3, 3, 1]]
  ],
  fall: [
    [[0, 1, 0], [1, 0.5, -1], [1.5, 0.5, -1], [2, 0.5, -1], [2.5, 1.5, -1]],
    [[0, 0.75, 0], [0.75, 0.25, -1], [1, 0.75, -1], [1.75, 0.25, 1], [2, 2, -2]]
  ],
  swell: [[[0, 4, 0]], [[0, 2, 0], [2, 4, 1]]],
  run: [
    [[0, 0.25, 0], [0.25, 0.25, 1], [0.5, 0.25, 1], [0.75, 0.25, 1], [1, 0.25, -1], [1.25, 0.25, 1], [1.5, 0.25, 1], [1.75, 0.25, 1], [2, 2, 0]],
    [[0, 0.25, 0], [0.25, 0.25, 1], [0.5, 0.25, -1], [0.75, 0.25, 2], [1, 0.25, -1], [1.25, 0.25, 2], [1.5, 0.25, -1], [1.75, 0.25, 2], [2, 0.5, 1], [2.5, 1.5, -1]]
  ],
  riff: [
    [[0, 0.5, 0], [0.75, 0.25, 1], [1.5, 0.5, 1], [2.5, 0.5, -1], [3, 0.5, -1], [4, 0.5, 0], [4.75, 0.25, 1], [5.5, 0.5, 1], [6.5, 0.5, 1], [7, 0.75, -1]],
    [[0.5, 0.5, 0], [1, 0.5, 1], [1.5, 0.5, -1], [2.5, 0.5, 2], [3, 0.5, -1], [4.5, 0.5, -1], [5, 0.5, 1], [5.5, 0.5, -1], [6, 1, 1]]
  ],
  shout: [
    [[0, 0.75, 0], [1, 0.75, 0], [2, 1.5, 1]],
    [[0, 0.5, 0], [0.5, 0.5, 0], [1.5, 0.5, 1], [2, 1.75, 1]]
  ],
  fanfare: [
    [[0, 0.5, 0], [0.5, 0.25, 0], [0.75, 0.25, 0], [1, 0.5, 2], [1.5, 0.5, -1], [2, 2, 2]],
    [[0, 0.75, 0], [0.75, 0.25, 0], [1, 0.5, 1], [1.5, 0.5, 1], [2, 0.5, 1], [2.5, 0.25, 0], [2.75, 0.25, 0], [3, 2, 1]]
  ],
  ending: [[[0, 1, 0], [1, 1, -1], [2, 1, -1], [3, 1, 1], [4, 4, -1]]]
}
/** Where in its reach a phrase begins, 0 low – 1 high. */
const START: Record<PhraseId, number> = { answer: 0.45, rise: 0.3, fall: 0.74, swell: 0.55, run: 0.36, riff: 0.5, fanfare: 0.42, shout: 0.76, ending: 0.6 }
const TOUCH: Record<FeelId, { length: number; loud: number; slur: boolean; late: number }> = {
  worship: { length: 1, loud: 0.58, slur: true, late: 0 },
  smooth: { length: 0.98, loud: 0.55, slur: true, late: 0.05 },
  gospel: { length: 0.92, loud: 0.76, slur: true, late: 0.02 },
  highlife: { length: 0.62, loud: 0.7, slur: false, late: 0 },
  praise: { length: 0.55, loud: 0.86, slur: false, late: 0 }
}

/** A short original phrase in the key. The same turn always gives the same one. */
export function phrase(kind: PhraseId, feel: FeelId, o: { sax: WindId; tonic: number; turn: number; from?: number | null; compound?: boolean }): Phrase {
  const { lo, hi } = saxOf(o.sax)
  const scale = zones(o.sax, o.tonic, true).map((z) => z.midi).filter((m) => m >= lo + 3 && m <= hi - 1)
  const lines = LINES[kind]
  const line = lines[o.turn % lines.length]
  // A fanfare is tongued in every style.
  const touch = kind === 'fanfare' ? { ...TOUCH[feel], slur: false, length: Math.min(0.8, TOUCH[feel].length) } : TOUCH[feel]
  const want = lo + START[kind] * (hi - lo)
  // Follows on from the last note where that is near where it would begin.
  const begin = o.from != null && Math.abs(o.from - want) < 6 ? o.from : want + ((o.turn * 5) % 3) * 2 - 2
  let i = scale.indexOf(nearest(scale, begin))
  const stretch = (v: number): number => (o.compound ? Math.round(v * 3) / 2 : v)
  const steps = line.map(([at, len, move], n): SaxStep => {
    i += move
    if (i < 0) i = -i
    if (i > scale.length - 1) i = 2 * (scale.length - 1) - i
    const start = stretch(at), long = len >= 1
    const lasting = Math.max(o.compound ? 0.5 : 0.25, stretch(at + len) - start)
    const last = n === line.length - 1
    let midi = scale[i]
    if (kind === 'ending' && last) midi = nearest(scale.filter((m) => mod12(m - o.tonic) === 0), midi)
    return {
      at: start + (start > 0 ? touch.late : 0),
      // Long notes sing in every style; short ones are as short as the style likes.
      len: lasting * (long ? Math.max(0.86, touch.length) : touch.length),
      midi,
      velocity: Math.min(1, touch.loud * (kind === 'shout' || kind === 'fanfare' ? 1.2 : 1) * (long ? 1.06 : n % 2 ? 0.92 : 1)),
      slur: touch.slur && n > 0,
      strong: long && !(kind === 'ending' && last),
      ...(feel === 'gospel' && long ? { how: last && kind === 'shout' ? 'fall' as const : 'scoop' as const } : {}),
      ...(feel === 'praise' && kind === 'shout' && last ? { how: 'fall' as const } : {}),
      ...(isTrumpet(o.sax) && last && long && ((feel === 'gospel' && kind !== 'shout') || (feel === 'praise' && kind === 'fanfare')) ? { how: 'shake' as const } : {}),
      ...(feel === 'smooth' && long && n > 0 ? { how: 'grace' as const } : {})
    }
  })
  return { beats: Math.max(...steps.map((s) => s.at + s.len)), steps }
}

/** What Levora does in each bar of a solo; '' leaves room for the singers. */
const SOLO: Record<FeelId, (PhraseId | '')[]> = {
  worship: ['answer', '', 'rise', '', 'swell', '', 'fall', ''],
  smooth: ['answer', 'fall', '', 'run', 'swell', '', 'rise', 'fall'],
  gospel: ['rise', 'shout', '', 'run', 'answer', 'fall', 'shout', ''],
  highlife: ['riff', '', 'riff', '', 'run', 'answer', 'riff', ''],
  praise: ['shout', 'answer', 'riff', '', 'run', 'shout', 'answer', '']
}
export function soloBar(feel: FeelId, bar: number, id: WindId = 'alto'): PhraseId | null {
  const kind = SOLO[feel][((bar % 8) + 8) % 8] || null
  // Where a saxophone runs, a loud trumpet calls.
  return kind === 'run' && isTrumpet(id) && (feel === 'praise' || feel === 'gospel') ? 'fanfare' : kind
}

/* ---------- sounds ---------- */

export const EFFECTS = [
  { id: 'vibrato', name: 'Vibrato', color: '#46b7ff' },
  { id: 'growl', name: 'Growl', color: '#ff6a48' },
  { id: 'echo', name: 'Echo', color: '#b48bff' },
  { id: 'reverb', name: 'Reverb', color: '#ffc861' }
] as const
/** Wah is a hand with a rubber cup, over a trumpet's bell. */
export type EffectId = (typeof EFFECTS)[number]['id'] | 'wah'
export interface Effect { id: EffectId; name: string; color: string }
export interface Dial { on: boolean; amount: number }
export interface SaxSetup {
  sax: WindId
  /** 0 dark and warm, 1 bright. */
  tone: number
  effects: Record<EffectId, Dial>
  /** How many saxophones play, 1–3. */
  players: 1 | 2 | 3
}
export interface SaxSound { id: string; name: string; tint: string; feel: FeelId; setup: SaxSetup }
export const set = (sax: WindId, tone: number, on: Partial<Record<EffectId, number>>, players: 1 | 2 | 3 = 1): SaxSetup => ({
  sax, tone, players,
  effects: Object.fromEntries(([...EFFECTS.map((e) => e.id), 'wah'] as const).map((id) => [id, { on: on[id] !== undefined, amount: on[id] ?? 0.4 }])) as SaxSetup['effects']
})
export const SOUNDS: SaxSound[] = [
  { id: 'worship', name: 'Worship', tint: '#7fb4ff', feel: 'worship', setup: set('alto', 0.5, { vibrato: 0.45, echo: 0.28, reverb: 0.6 }) },
  { id: 'smooth', name: 'Smooth', tint: '#b79bff', feel: 'smooth', setup: set('alto', 0.4, { vibrato: 0.5, echo: 0.34, reverb: 0.45 }) },
  { id: 'highlife', name: 'Highlife', tint: '#5fe0b0', feel: 'highlife', setup: set('alto', 0.66, { vibrato: 0.28, reverb: 0.28 }, 2) },
  { id: 'praise', name: 'Praise horns', tint: '#ffc861', feel: 'praise', setup: set('alto', 0.74, { vibrato: 0.22, reverb: 0.25 }, 3) },
  { id: 'velvet', name: 'Velvet', tint: '#ffb070', feel: 'smooth', setup: set('tenor', 0.3, { vibrato: 0.5, reverb: 0.5 }) },
  { id: 'gospel', name: 'Gospel', tint: '#ff7a55', feel: 'gospel', setup: set('tenor', 0.62, { vibrato: 0.45, growl: 0.35, reverb: 0.35 }) },
  { id: 'soul', name: 'Soul section', tint: '#ffd76a', feel: 'praise', setup: set('tenor', 0.55, { vibrato: 0.3, reverb: 0.3 }, 3) },
  { id: 'dawn', name: 'Dawn', tint: '#8fe3ff', feel: 'worship', setup: set('soprano', 0.42, { vibrato: 0.4, echo: 0.36, reverb: 0.75 }) },
  { id: 'clear', name: 'Clear', tint: '#ffe3b0', feel: 'smooth', setup: set('soprano', 0.62, { vibrato: 0.4, reverb: 0.35 }) },
  { id: 'duet', name: 'Duet', tint: '#d7a8ff', feel: 'worship', setup: set('soprano', 0.5, { vibrato: 0.4, echo: 0.2, reverb: 0.55 }, 2) }
]
export interface SaxPanel {
  sound: string
  setup: SaxSetup
  feel: FeelId
  level: number
  tonic: number | null
  /** Only notes that fit are along the horn. */
  safe: boolean
}
export const freshPanel = (sounds = SOUNDS): SaxPanel => ({ sound: sounds[0].id, setup: structuredClone(sounds[0].setup), feel: sounds[0].feel, level: 1, tonic: null, safe: true })
const num = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or)
/** What was kept from last time, with anything unreadable put right. */
export function readPanel(saved: unknown, sounds = SOUNDS): SaxPanel {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<SaxPanel>
  const sound = sounds.find((x) => x.id === s.sound) ?? sounds[0]
  const was = (s.setup && typeof s.setup === 'object' ? s.setup : {}) as Partial<SaxSetup>
  const effects = structuredClone(sound.setup.effects)
  for (const id of Object.keys(effects) as EffectId[]) {
    const x = was.effects?.[id]
    if (x) effects[id] = { on: x.on === true, amount: num(x.amount, 0, 1, effects[id].amount) }
  }
  return {
    sound: sound.id,
    setup: { sax: sound.setup.sax, effects, tone: num(was.tone, 0, 1, sound.setup.tone), players: Math.round(num(was.players, 1, 3, sound.setup.players)) as 1 | 2 | 3 },
    feel: FEELS.some((f) => f.id === s.feel) ? s.feel! : sound.feel,
    level: num(s.level, 0, 1.5, 1),
    tonic: s.tonic === null || s.tonic === undefined ? null : Math.round(num(s.tonic, 0, 11, 0)),
    safe: s.safe !== false
  }
}
