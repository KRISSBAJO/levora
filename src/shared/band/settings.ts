/** The virtual band's settings (Phase 11). Every musician is off until the operator selects them. */
export type BassStyle = 'follow' | 'finger' | 'slap' | 'gospel' | 'african'

export const BASS_STYLES: { id: BassStyle; name: string; description: string }[] = [
  { id: 'follow', name: 'Follow the feel', description: 'Fingerstyle in worship, gospel runs in praise' },
  { id: 'finger', name: 'Fingerstyle', description: 'Warm, round notes that lock with the kick drum' },
  { id: 'slap', name: 'Slap', description: 'Thumb on the kick, octave pops on the off-beats' },
  { id: 'gospel', name: 'Gospel runs', description: 'Locks with the kick and walks up into each new chord' },
  { id: 'african', name: 'African', description: 'A highlife and afrobeat line that moves around the kick' }
]

export interface BassSettings {
  on: boolean
  style: BassStyle
}

export interface BandSettings {
  bass: BassSettings
  /** Chords for free play (no song loaded), e.g. "G | C | Em | D". */
  vamp: string
}

export const DEFAULT_BAND: BandSettings = { bass: { on: false, style: 'follow' }, vamp: '' }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

export function sanitizeBand(input: unknown): BandSettings {
  const s = obj(input)
  const b = obj(s.bass)
  return {
    bass: {
      on: b.on === true,
      style: BASS_STYLES.some((x) => x.id === b.style) ? (b.style as BassStyle) : DEFAULT_BAND.bass.style
    },
    vamp: typeof s.vamp === 'string' ? s.vamp.slice(0, 400) : ''
  }
}
