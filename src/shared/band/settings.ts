/** The virtual band's settings (Phase 11). Every musician is off until the operator selects them. */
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

export interface BassSettings {
  on: boolean
  style: BassStyle
}

export interface BandSettings {
  bass: BassSettings
  keys: KeysSettings
  /** Chords for free play (no song loaded), e.g. "G | C | Em | D". */
  vamp: string
}

export const DEFAULT_BAND: BandSettings = {
  bass: { on: false, style: 'follow' },
  keys: { on: false, sound: 'follow', padUnder: false },
  vamp: ''
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

export function sanitizeBand(input: unknown): BandSettings {
  const s = obj(input)
  const b = obj(s.bass)
  const k = obj(s.keys)
  return {
    bass: {
      on: b.on === true,
      style: BASS_STYLES.some((x) => x.id === b.style) ? (b.style as BassStyle) : DEFAULT_BAND.bass.style
    },
    keys: {
      on: k.on === true,
      sound: KEYS_SOUNDS.some((x) => x.id === k.sound) ? (k.sound as KeysSound) : DEFAULT_BAND.keys.sound,
      padUnder: k.padUnder === true
    },
    vamp: typeof s.vamp === 'string' ? s.vamp.slice(0, 400) : ''
  }
}
