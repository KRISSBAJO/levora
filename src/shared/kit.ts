/**
 * Drum kit model, shared by main (storage, import/export) and renderer
 * (Drum Studio, audio engine). Pure data and validation only.
 */

export const INSTRUMENTS = [
  { id: 'kick', name: 'Kick', group: 'drums' },
  { id: 'snare', name: 'Snare', group: 'drums' },
  { id: 'rim', name: 'Cross-stick', group: 'drums' },
  { id: 'hatClosed', name: 'Hi-hat closed', group: 'hihat' },
  { id: 'hatOpen', name: 'Hi-hat open', group: 'hihat' },
  { id: 'hatPedal', name: 'Hi-hat pedal', group: 'hihat' },
  { id: 'tomHigh', name: 'High tom', group: 'drums' },
  { id: 'tomMid', name: 'Middle tom', group: 'drums' },
  { id: 'tomFloor', name: 'Floor tom', group: 'drums' },
  { id: 'crash', name: 'Crash 1', group: 'cymbals' },
  { id: 'crash2', name: 'Crash 2', group: 'cymbals' },
  { id: 'ride', name: 'Ride', group: 'cymbals' },
  { id: 'splash', name: 'Splash', group: 'cymbals' },
  { id: 'cowbell', name: 'Cowbell', group: 'percussion' },
  { id: 'tambourine', name: 'Tambourine', group: 'percussion' },
  { id: 'shaker', name: 'Shaker', group: 'percussion' }
] as const

export type InstrumentId = (typeof INSTRUMENTS)[number]['id']
export const INSTRUMENT_IDS: readonly InstrumentId[] = INSTRUMENTS.map((i) => i.id)

/** Instruments that cut each other off. Closed and pedal hi-hat stop an open hi-hat. */
export const CHOKE_GROUPS: Partial<Record<InstrumentId, { group: string; chokes: boolean }>> = {
  hatOpen: { group: 'hihat', chokes: false },
  hatClosed: { group: 'hihat', chokes: true },
  hatPedal: { group: 'hihat', chokes: true }
}

export const TUNE_RANGE = 12 // semitones either way

export interface SampleRef {
  /** Content hash of the WAV file. */
  sampleId: string
  name: string
}

export interface VelocityLayer {
  /** This layer plays for velocities up to and including this value (0–1). */
  maxVelocity: number
  /** Played in turn (round-robin) so repeated hits never sound identical. */
  samples: SampleRef[]
}

export interface InstrumentSettings {
  /** Semitones, −12 to +12. */
  tune: number
  /** 0–1. */
  volume: number
  /** −1 (left) to 1 (right). */
  pan: number
  /** 0.1–1: 1 lets the sample ring naturally, lower values shorten it. */
  decay: number
  /** Empty: the built-in sound is used. */
  layers: VelocityLayer[]
}

export interface Kit {
  id: string
  name: string
  instruments: Record<InstrumentId, InstrumentSettings>
  updatedAt?: string
}

export interface SampleInfo {
  id: string
  name: string
  bytes: number
  durationSeconds: number
  sampleRate: number
  channels: number
}

export const BUILT_IN_KIT_ID = 'builtin:levora-studio'

/** Default stereo image, from the drummer's seat as heard by the congregation. */
const DEFAULT_PAN: Partial<Record<InstrumentId, number>> = {
  hatClosed: -0.35,
  hatOpen: -0.35,
  hatPedal: -0.35,
  tomHigh: -0.15,
  tomMid: 0.1,
  tomFloor: 0.35,
  crash: -0.45,
  crash2: 0.5,
  ride: 0.45,
  splash: -0.25,
  cowbell: 0.2,
  tambourine: -0.3,
  shaker: 0.3
}

export function defaultInstrument(id: InstrumentId): InstrumentSettings {
  return { tune: 0, volume: 0.85, pan: DEFAULT_PAN[id] ?? 0, decay: 1, layers: [] }
}

export function createKit(id: string, name: string): Kit {
  const instruments = {} as Record<InstrumentId, InstrumentSettings>
  for (const i of INSTRUMENT_IDS) instruments[i] = defaultInstrument(i)
  return { id, name, instruments }
}

export function builtInKit(): Kit {
  return createKit(BUILT_IN_KIT_ID, 'Levora Studio (built-in)')
}

export const isBuiltIn = (kit: Pick<Kit, 'id'>): boolean => kit.id.startsWith('builtin:')

/* ---------- playback resolution ---------- */

/** Picks the velocity layer for a hit: the first layer whose ceiling is at or above it. */
export function pickLayer(layers: VelocityLayer[], velocity: number): VelocityLayer | null {
  const usable = layers.filter((l) => l.samples.length > 0).sort((a, b) => a.maxVelocity - b.maxVelocity)
  if (usable.length === 0) return null
  return usable.find((l) => velocity <= l.maxVelocity + 1e-9) ?? usable[usable.length - 1]
}

/** Spreads layer ceilings evenly: 1 layer → [1], 3 layers → [0.33, 0.67, 1]. */
export function evenLayerCeilings(count: number): number[] {
  return Array.from({ length: count }, (_, i) => Math.round(((i + 1) / count) * 100) / 100)
}

export const semitonesToRate = (semitones: number): number => Math.pow(2, semitones / 12)

/** Every sample a kit uses. */
export function kitSampleIds(kit: Kit): string[] {
  const ids = new Set<string>()
  for (const inst of Object.values(kit.instruments)) for (const l of inst.layers) for (const s of l.samples) ids.add(s.sampleId)
  return [...ids]
}

/* ---------- validation ---------- */

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

const SAMPLE_ID = /^[a-f0-9]{64}$/

export function isSampleId(v: unknown): v is string {
  return typeof v === 'string' && SAMPLE_ID.test(v)
}

/**
 * Turns untrusted data (a file someone sent, an old database row) into a
 * valid Kit. Unknown instruments and fields are dropped; bad values get
 * defaults. Never throws for malformed content, only for a missing id/name.
 */
export function sanitizeKit(input: unknown): Kit {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const id = typeof src.id === 'string' && src.id.length > 0 && src.id.length <= 100 ? src.id : null
  if (!id) throw new Error('Kit has no id')
  const name = typeof src.name === 'string' ? src.name.trim().slice(0, 80) : ''
  const kit = createKit(id, name || 'Untitled kit')
  const instruments = (src.instruments && typeof src.instruments === 'object' ? src.instruments : {}) as Record<
    string,
    unknown
  >
  for (const iid of INSTRUMENT_IDS) {
    const raw = instruments[iid] as Record<string, unknown> | undefined
    if (!raw || typeof raw !== 'object') continue
    const base = defaultInstrument(iid)
    kit.instruments[iid] = {
      tune: Math.round(clamp(raw.tune, -TUNE_RANGE, TUNE_RANGE, 0) * 10) / 10,
      volume: clamp(raw.volume, 0, 1, base.volume),
      pan: clamp(raw.pan, -1, 1, base.pan),
      decay: clamp(raw.decay, 0.1, 1, 1),
      layers: sanitizeLayers(raw.layers)
    }
  }
  if (typeof src.updatedAt === 'string') kit.updatedAt = src.updatedAt
  return kit
}

function sanitizeLayers(raw: unknown): VelocityLayer[] {
  if (!Array.isArray(raw)) return []
  return raw
    .slice(0, 8)
    .map((l) => {
      const layer = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>
      const samples = Array.isArray(layer.samples)
        ? layer.samples
            .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object' && isSampleId((s as SampleRef).sampleId))
            .slice(0, 16)
            .map((s) => ({ sampleId: s.sampleId as string, name: String(s.name ?? 'Sample').slice(0, 120) }))
        : []
      return { maxVelocity: clamp(layer.maxVelocity, 0.01, 1, 1), samples }
    })
    .sort((a, b) => a.maxVelocity - b.maxVelocity)
}
