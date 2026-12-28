/** The virtual band's settings (Phase 11). Every musician is off until the operator selects them. */
import { signatureSound, type SignatureId } from './signature'

export type BassStyle = 'follow' | 'finger' | 'slap' | 'gospel' | 'african'

export const BASS_STYLES: { id: BassStyle; name: string; description: string }[] = [
  { id: 'follow', name: 'Follow the feel', description: 'Fingerstyle in worship, gospel runs in praise' },
  { id: 'finger', name: 'Fingerstyle', description: 'Warm, round notes that lock with the kick drum' },
  { id: 'slap', name: 'Slap', description: 'Thumb on the kick, octave pops on the off-beats' },
  { id: 'gospel', name: 'Gospel runs', description: 'Locks with the kick and walks up into each new chord' },
  { id: 'african', name: 'African', description: 'A highlife and afrobeat line that moves around the kick' }
]

export type KeysSound = 'follow' | 'piano' | 'epiano' | 'pad' | 'strings'

export const KEYS_SOUNDS: { id: KeysSound; name: string; description: string }[] = [
  { id: 'follow', name: 'Follow the feel', description: 'Grand piano in worship, electric piano in praise' },
  { id: 'piano', name: 'Grand piano', description: 'Held chords when quiet, broken chords and comping as it builds' },
  { id: 'epiano', name: 'Electric piano', description: 'A soft bell-like tine sound; syncopated comping in praise' },
  { id: 'pad', name: 'Worship pad', description: 'A warm bed that holds each chord and swells into the next' },
  { id: 'strings', name: 'Strings', description: 'A string section that holds the chords and rises in fills' }
]

export interface KeysSettings {
  on: boolean
  sound: KeysSound
  /** A soft worship pad under the piano or electric piano. */
  padUnder: boolean
}

export type OrganStyle = 'follow' | 'worship' | 'gospel'
export type RotaryMode = 'auto' | 'slow' | 'fast' | 'off'

export const ORGAN_STYLES: { id: OrganStyle; name: string; description: string }[] = [
  { id: 'follow', name: 'Follow the feel', description: 'Worship swells in worship, gospel comping in praise' },
  { id: 'worship', name: 'Worship swells', description: 'Held chords that breathe with the volume pedal and rise into each section' },
  { id: 'gospel', name: 'Gospel', description: 'Rich gospel voicings, stabs on the backbeat, slides and runs' }
]

export const ROTARY_MODES: { id: RotaryMode; name: string; description: string }[] = [
  { id: 'auto', name: 'Auto', description: 'Slow, speeding up when the band builds' },
  { id: 'slow', name: 'Slow', description: 'Gentle chorale swirl' },
  { id: 'fast', name: 'Fast', description: 'Full tremolo' },
  { id: 'off', name: 'Off', description: 'Stationary speaker, no swirl' }
]

/** The nine drawbars, longest pipe first: 16′ 5⅓′ 8′ 4′ 2⅔′ 2′ 1⅗′ 1⅓′ 1′. */
export const DRAWBAR_NAMES = ['16′', '5⅓′', '8′', '4′', '2⅔′', '2′', '1⅗′', '1⅓′', '1′'] as const

export const DRAWBAR_PRESETS: { id: string; name: string; bars: number[] }[] = [
  { id: 'worship', name: 'Soft worship', bars: [0, 0, 8, 6, 0, 0, 0, 0, 0] },
  { id: 'ballad', name: 'Ballad', bars: [8, 3, 8, 0, 0, 0, 0, 0, 0] },
  { id: 'gospel', name: 'Gospel', bars: [8, 8, 8, 0, 0, 0, 0, 0, 0] },
  { id: 'shout', name: 'Shout', bars: [8, 8, 8, 8, 0, 0, 0, 0, 8] },
  { id: 'full', name: 'Full organ', bars: [8, 8, 8, 8, 8, 8, 8, 8, 8] }
]

export interface OrganSettings {
  on: boolean
  style: OrganStyle
  /** 0–8 each, the nine drawbars. */
  drawbars: number[]
  rotary: RotaryMode
}

export type HandDrum = 'talking' | 'congas' | 'bongos' | 'shekere' | 'djembe' | 'dundun' | 'bata' | 'agogo' | 'ogene'
export type Ensemble = 'worship' | 'gospel' | 'highlife' | 'afrobeat' | 'full' | 'nigerian'

export const HAND_DRUMS: { id: HandDrum; name: string }[] = [
  { id: 'talking', name: 'Gángan · Talking drum' },
  { id: 'dundun', name: 'Dùndún' },
  { id: 'bata', name: 'Bàtá' },
  { id: 'agogo', name: 'Agogo' },
  { id: 'ogene', name: 'Ogene' },
  { id: 'congas', name: 'Congas' },
  { id: 'bongos', name: 'Bongos' },
  { id: 'shekere', name: 'Ṣẹ̀kẹ̀rẹ̀' },
  { id: 'djembe', name: 'Djembe' }
]

export const ENSEMBLES: { id: Ensemble; name: string; description: string; drums: HandDrum[] }[] = [
  { id: 'worship', name: 'Worship', description: 'Soft congas and shekere under slow songs', drums: ['congas', 'shekere'] },
  { id: 'gospel', name: 'Gospel', description: 'Conga tumbao, bongo martillo and shekere', drums: ['congas', 'bongos', 'shekere'] },
  { id: 'highlife', name: 'Highlife', description: 'Bright congas and bongos with the talking drum answering', drums: ['talking', 'congas', 'bongos', 'shekere'] },
  { id: 'afrobeat', name: 'Afrobeat', description: 'Djembe and congas, the talking drum calling', drums: ['talking', 'congas', 'shekere', 'djembe'] },
  { id: 'nigerian', name: 'Nigerian Praise', description: 'Gángan and Dùndún trade phrases over Bàtá, Agogo and Ṣẹ̀kẹ̀rẹ̀', drums: ['talking','dundun','bata','agogo','shekere'] },
  { id: 'full', name: 'Full African ensemble', description: 'All nine percussion voices', drums: HAND_DRUMS.map(d => d.id) }
]

export interface PercussionSettings {
  levels?: Partial<Record<HandDrum, number>>
  on: boolean
  ensemble: Ensemble
  /** Which hand drums play (choosing an ensemble sets these). */
  drums: Record<HandDrum, boolean>
}

export const drumsFor = (ensemble: Ensemble): Record<HandDrum, boolean> => {
  const set = ENSEMBLES.find((e) => e.id === ensemble)!.drums
  return Object.fromEntries(HAND_DRUMS.map((d) => [d.id, set.includes(d.id)])) as Record<HandDrum, boolean>
}

export interface BassSettings {
  on: boolean
  style: BassStyle
}

export interface BandSettings {
  production?: boolean
  /** Levora's own instruments over the band (see signature.ts). Absent: none. */
  signature?: SignatureId
  bass: BassSettings
  keys: KeysSettings
  organ: OrganSettings
  percussion: PercussionSettings
  /** "build": the band grows with intensity (keys first, then bass, then percussion); "everyone": all selected musicians always play. */
  arrangement: 'build' | 'everyone'
  /** Semitones the whole band moves from the written chords (−11 to 11). */
  transpose: number
  /** Play the chords heard from the live input instead of the written ones. */
  followLive: boolean
  /** Chords for free play (no song loaded), e.g. "G | C | Em | D". */
  vamp: string
}

export const DEFAULT_BAND: BandSettings = {
  bass: { on: false, style: 'follow' },
  keys: { on: false, sound: 'follow', padUnder: false },
  organ: { on: false, style: 'follow', drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 0], rotary: 'auto' },
  percussion: { on: false, ensemble: 'gospel', drums: drumsFor('gospel') },
  arrangement: 'build',
  transpose: 0,
  followLive: false,
  vamp: ''
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

export function sanitizeBand(input: unknown): BandSettings {
  const s = obj(input)
  const b = obj(s.bass)
  const k = obj(s.keys)
  const o = obj(s.organ)
  const p = obj(s.percussion)
  const ensemble: Ensemble = ENSEMBLES.some((e) => e.id === p.ensemble) ? (p.ensemble as Ensemble) : 'gospel'
  const drums = obj(p.drums)
  const levels = obj(p.levels)
  const mix: Partial<Record<HandDrum, number>> = {}
  for (const {id} of HAND_DRUMS) {
    const v = levels[id]
    if (typeof v === 'number' && Number.isFinite(v)) mix[id] = Math.max(0, Math.min(1, v))
  }
  const bars = Array.isArray(o.drawbars) && o.drawbars.length === 9 ? o.drawbars : DEFAULT_BAND.organ.drawbars
  return {
    ...(s.production===true?{production:true}:{}),
    ...(signatureSound(s.signature) ? { signature: s.signature as SignatureId } : {}),
    bass: {
      on: b.on === true,
      style: BASS_STYLES.some((x) => x.id === b.style) ? (b.style as BassStyle) : DEFAULT_BAND.bass.style
    },
    keys: {
      on: k.on === true,
      sound: KEYS_SOUNDS.some((x) => x.id === k.sound) ? (k.sound as KeysSound) : DEFAULT_BAND.keys.sound,
      padUnder: k.padUnder === true
    },
    organ: {
      on: o.on === true,
      style: ORGAN_STYLES.some((x) => x.id === o.style) ? (o.style as OrganStyle) : DEFAULT_BAND.organ.style,
      drawbars: bars.map((b: unknown) => (typeof b === 'number' && Number.isFinite(b) ? Math.max(0, Math.min(8, Math.round(b))) : 0)),
      rotary: ROTARY_MODES.some((x) => x.id === o.rotary) ? (o.rotary as RotaryMode) : DEFAULT_BAND.organ.rotary
    },
    percussion: {
      ...(Object.keys(mix).length ? {levels:mix} : {}),
      on: p.on === true,
      ensemble,
      drums: p.drums && typeof p.drums === 'object'
        ? (Object.fromEntries(HAND_DRUMS.map((d) => [d.id, drums[d.id] === true])) as Record<HandDrum, boolean>)
        : drumsFor(ensemble)
    },
    arrangement: s.arrangement === 'everyone' ? 'everyone' : 'build',
    transpose: typeof s.transpose === 'number' && Number.isFinite(s.transpose) ? Math.max(-11, Math.min(11, Math.round(s.transpose))) : 0,
    followLive: s.followLive === true,
    vamp: typeof s.vamp === 'string' ? s.vamp.slice(0, 400) : ''
  }
}
