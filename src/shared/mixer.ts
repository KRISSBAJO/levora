/**
 * The mixer: one channel per instrument group, two effects, the master and
 * the outputs. Pure data and validation; the audio engine builds the graph.
 */
import type { InstrumentId } from './kit'

export const CHANNELS = [
  { id: 'kick', name: 'Kick', instruments: ['kick'] },
  { id: 'snare', name: 'Snare', instruments: ['snare', 'rim'] },
  { id: 'hihat', name: 'Hi-hat', instruments: ['hatClosed', 'hatOpen', 'hatPedal'] },
  { id: 'toms', name: 'Toms', instruments: ['tomHigh', 'tomMid', 'tomFloor'] },
  { id: 'cymbals', name: 'Cymbals', instruments: ['crash', 'crash2', 'ride', 'splash'] },
  { id: 'percussion', name: 'Percussion', instruments: ['cowbell', 'tambourine', 'shaker'] },
  /** The virtual bass guitarist (Phase 11). */
  { id: 'bass', name: 'Bass', instruments: [] },
  /** The virtual keyboardist: piano, electric piano, pads and strings. */
  { id: 'keys', name: 'Keys', instruments: [] },
  /** The virtual organist, after its rotary speaker. */
  { id: 'organ', name: 'Organ', instruments: [] },
  /** The guitar played in the Guitar Studio. */
  { id: 'guitar', name: 'Guitar', instruments: [] },
  /** The saxophones of the Sax Studio. */
  { id: 'sax', name: 'Sax', instruments: [] },
  /** The trumpets of the Trumpet Studio. */
  { id: 'trumpet', name: 'Trumpet', instruments: [] },
  /** The virtual percussionist's hand drums (the kit's own shaker and tambourine stay on Percussion). */
  { id: 'hand', name: 'Hand drums', instruments: [] }
] as const satisfies ReadonlyArray<{ id: string; name: string; instruments: readonly InstrumentId[] }>

export type ChannelId = (typeof CHANNELS)[number]['id']
export const CHANNEL_IDS: readonly ChannelId[] = CHANNELS.map((c) => c.id)

const CHANNEL_OF = new Map<string, ChannelId>(CHANNELS.flatMap((c) => c.instruments.map((i) => [i, c.id] as const)))
/** The channel an instrument plays through. */
export const channelOf = (instrument: InstrumentId): ChannelId => CHANNEL_OF.get(instrument) ?? 'percussion'

export const FADER_MIN_DB = -60 // at or below this the fader is closed
export const FADER_MAX_DB = 6
export const EQ_RANGE_DB = 12
export const MID_FREQ_MIN = 200
export const MID_FREQ_MAX = 5000
export const EQ_LOW_HZ = 100
export const EQ_HIGH_HZ = 8000

export interface ChannelSettings {
  /** Fader, dB (FADER_MIN_DB = off). */
  volume: number
  /** -1 left … 1 right. */
  pan: number
  mute: boolean
  solo: boolean
  eq: { low: number; mid: number; midFreq: number; high: number }
  comp: { on: boolean; threshold: number; ratio: number }
  /** Post-fader effect sends, 0–1. */
  reverb: number
  delay: number
}

export const DELAY_DIVISIONS = ['1/4', '1/8.', '1/8', '1/16', 'ms'] as const
export type DelayDivision = (typeof DELAY_DIVISIONS)[number]
export const DELAY_LABEL: Record<DelayDivision, string> = {
  '1/4': 'Quarter note',
  '1/8.': 'Dotted eighth',
  '1/8': 'Eighth note',
  '1/16': 'Sixteenth',
  ms: 'Fixed time'
}

export interface MixerSettings {
  channels: Record<ChannelId, ChannelSettings>
  reverb: { size: number; tone: number; level: number }
  delay: { division: DelayDivision; ms: number; feedback: number; level: number }
  /** Highest level the master limiter lets through, dB. */
  ceiling: number
  clickMute: boolean
}

export interface MixerPreset {
  id: string
  name: string
  mixer: MixerSettings
}

/* ---------- outputs ---------- */

export const ROUTING_MODES = ['stereo', 'split', 'multi'] as const
export type RoutingMode = (typeof ROUTING_MODES)[number]

export interface RoutingSettings {
  /**
   * stereo: everything on outputs 1–2.
   * split: drums (mono) on output 1 for the house, click (and some drums) on output 2 for in-ears.
   * multi: an audio interface with more outputs: house mix and musicians' mix on separate pairs.
   */
  mode: RoutingMode
  /** Sum the house mix to mono (many church systems are mono). */
  fohMono: boolean
  /** Stereo mode only: play the click through the house. */
  clickInMain: boolean
  /** First output (0-based) of each pair in multi mode. */
  fohPair: number
  monitorPair: number
  /** How much of the drums the musicians hear with the click, 0–1. */
  monitorDrums: number
}

export const MAX_OUTPUT_CHANNELS = 32

/** Where each mix goes on the device, worked out from the settings and what the device offers. */
export interface OutputPlan {
  /** Channels the device is driven with. */
  channels: number
  /** Output indices (0-based) for the house: two for stereo, one for mono. */
  foh: number[]
  /** Output indices for the musicians' mix (empty: none). */
  monitor: number[]
  /** Whether the click is in the house mix. */
  clickInMain: boolean
  /** Set when the settings could not be met on this device. */
  warning: string | null
}

export function outputPlan(r: RoutingSettings, deviceChannels: number): OutputPlan {
  const dev = Math.max(1, Math.min(MAX_OUTPUT_CHANNELS, Math.floor(deviceChannels) || 2))
  const stereo = (warning: string | null): OutputPlan => ({
    channels: Math.min(2, dev),
    foh: dev >= 2 && !r.fohMono ? [0, 1] : [0],
    monitor: [],
    clickInMain: r.clickInMain,
    warning
  })
  if (r.mode === 'stereo') return stereo(null)
  if (r.mode === 'split') {
    if (dev < 2) return stereo('This output has one channel, so the click cannot have its own side.')
    return { channels: 2, foh: [0], monitor: [1], clickInMain: false, warning: null }
  }
  const lastNeeded = Math.max(r.fohPair, r.monitorPair) + 2
  if (dev < 4) {
    return {
      ...stereo(`This output has ${dev} channels. Separate house and musician outputs need an interface with 4 or more.`),
      clickInMain: r.clickInMain
    }
  }
  if (lastNeeded > dev || r.fohPair === r.monitorPair) {
    return {
      channels: dev,
      foh: r.fohMono ? [0] : [0, 1],
      monitor: [2, 3],
      clickInMain: false,
      warning:
        r.fohPair === r.monitorPair
          ? 'The house and musicians cannot share outputs. Using 1–2 for the house and 3–4 for the musicians.'
          : `This interface has ${dev} outputs. Using 1–2 for the house and 3–4 for the musicians.`
    }
  }
  return {
    channels: dev,
    foh: r.fohMono ? [r.fohPair] : [r.fohPair, r.fohPair + 1],
    monitor: [r.monitorPair, r.monitorPair + 1],
    clickInMain: false,
    warning: null
  }
}

export const pairLabel = (first: number): string => `${first + 1}–${first + 2}`

/* ---------- defaults and presets ---------- */

export function flatChannel(): ChannelSettings {
  return {
    volume: 0,
    pan: 0,
    mute: false,
    solo: false,
    eq: { low: 0, mid: 0, midFreq: 1000, high: 0 },
    comp: { on: false, threshold: -18, ratio: 3 },
    reverb: 0,
    delay: 0
  }
}

/** A sensible starting mix: drummer's-view panning, light room. */
export function defaultMixer(): MixerSettings {
  const ch = (patch: Partial<ChannelSettings>): ChannelSettings => ({ ...flatChannel(), ...patch })
  return {
    channels: {
      kick: ch({ eq: { low: 2, mid: -2, midFreq: 400, high: 1 }, comp: { on: true, threshold: -16, ratio: 3 }, reverb: 0.05 }),
      snare: ch({ eq: { low: 0, mid: 1, midFreq: 2500, high: 1 }, comp: { on: true, threshold: -18, ratio: 3 }, reverb: 0.25 }),
      hihat: ch({ volume: -4, pan: 0.3, eq: { low: -6, mid: 0, midFreq: 1000, high: 0 }, reverb: 0.08 }),
      toms: ch({ volume: -1, reverb: 0.2 }),
      cymbals: ch({ volume: -4, eq: { low: -6, mid: 0, midFreq: 1000, high: 0 }, reverb: 0.15 }),
      percussion: ch({ volume: -5, pan: -0.25, reverb: 0.12 }),
      bass: ch({ volume: -2, eq: { low: 2, mid: -1, midFreq: 700, high: 0 }, comp: { on: true, threshold: -20, ratio: 4 }, reverb: 0.02 }),
      keys: ch({ volume: -4, pan: -0.1, eq: { low: -3, mid: 0, midFreq: 1000, high: 1 }, reverb: 0.3 }),
      organ: ch({ volume: -5, pan: 0.15, eq: { low: -2, mid: 1, midFreq: 900, high: 0 }, reverb: 0.22 }),
      guitar: ch({ volume: -3, eq: { low: -1, mid: 0, midFreq: 1000, high: 0 }, reverb: 0.1 }),
      sax: ch({ volume: -4, eq: { low: -1, mid: 0, midFreq: 1000, high: 0 }, reverb: 0.1 }),
      trumpet: ch({ volume: -4, eq: { low: -1, mid: 0, midFreq: 1200, high: 0 }, reverb: 0.1 }),
      hand: ch({ volume: -4, eq: { low: -1, mid: 0, midFreq: 1000, high: 1 }, reverb: 0.15 })
    },
    reverb: { size: 1.8, tone: 6000, level: 0.6 },
    delay: { division: '1/8.', ms: 350, feedback: 0.3, level: 0 },
    ceiling: -1,
    clickMute: false
  }
}

export const DEFAULT_ROUTING: RoutingSettings = {
  mode: 'stereo',
  fohMono: false,
  clickInMain: true,
  fohPair: 0,
  monitorPair: 2,
  monitorDrums: 0.4
}

/** Built-in starting points. They set the channels and effects, not the outputs or master volume. */
export function builtInMixerPresets(): MixerPreset[] {
  const base = defaultMixer()
  const map = (fn: (c: ChannelSettings, id: ChannelId) => Partial<ChannelSettings>): MixerSettings['channels'] =>
    Object.fromEntries(CHANNEL_IDS.map((id) => [id, { ...base.channels[id], ...fn(base.channels[id], id) }])) as MixerSettings['channels']
  return [
    { id: 'builtin:natural', name: 'Natural', mixer: base },
    {
      id: 'builtin:sanctuary',
      name: 'Large sanctuary',
      mixer: {
        ...base,
        channels: map((c, id) => ({ reverb: Math.min(1, c.reverb * 1.6 + (id === 'snare' ? 0.1 : 0)) })),
        reverb: { size: 3.2, tone: 5000, level: 0.7 }
      }
    },
    {
      id: 'builtin:small-room',
      name: 'Small room (dry)',
      mixer: {
        ...base,
        channels: map((c, id) => ({ reverb: c.reverb * 0.4, volume: id === 'cymbals' ? c.volume - 3 : c.volume })),
        reverb: { size: 0.9, tone: 7000, level: 0.5 }
      }
    },
    {
      id: 'builtin:mono-house',
      name: 'Mono house, centered',
      mixer: { ...base, channels: map(() => ({ pan: 0 })) }
    },
    {
      id: 'builtin:praise-punch',
      name: 'Praise punch',
      mixer: {
        ...base,
        channels: map((c, id) =>
          id === 'kick'
            ? { eq: { ...c.eq, low: 4 }, comp: { on: true, threshold: -20, ratio: 4 } }
            : id === 'snare'
              ? { eq: { ...c.eq, mid: 3 }, comp: { on: true, threshold: -22, ratio: 4 }, delay: 0.1 }
              : {}
        ),
        delay: { division: '1/8.', ms: 350, feedback: 0.25, level: 0.35 }
      }
    }
  ]
}

export const isBuiltInPreset = (id: string): boolean => id.startsWith('builtin:')

/* ---------- conversions ---------- */

export function dbToGain(db: number): number {
  return db <= FADER_MIN_DB ? 0 : Math.pow(10, db / 20)
}

export function gainToDb(gain: number): number {
  return gain <= 0 ? -Infinity : 20 * Math.log10(gain)
}

/** Delay time in seconds for a division at a tempo. */
export function delaySeconds(d: MixerSettings['delay'], bpm: number): number {
  const beat = 60 / Math.max(1, bpm)
  const s = d.division === '1/4' ? beat : d.division === '1/8.' ? beat * 0.75 : d.division === '1/8' ? beat / 2 : d.division === '1/16' ? beat / 4 : d.ms / 1000
  return Math.min(2, Math.max(0.02, s))
}

/** Gain each channel's solo/mute stage should have. */
export function channelGates(m: MixerSettings): Record<ChannelId, number> {
  const anySolo = CHANNEL_IDS.some((id) => m.channels[id].solo)
  return Object.fromEntries(
    CHANNEL_IDS.map((id) => {
      const c = m.channels[id]
      return [id, c.mute || (anySolo && !c.solo) ? 0 : 1]
    })
  ) as Record<ChannelId, number>
}

/* ---------- validation ---------- */

const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export function sanitizeChannel(input: unknown, base: ChannelSettings = flatChannel()): ChannelSettings {
  const s = obj(input)
  const eq = obj(s.eq)
  const comp = obj(s.comp)
  return {
    volume: num(s.volume, FADER_MIN_DB, FADER_MAX_DB, base.volume),
    pan: num(s.pan, -1, 1, base.pan),
    mute: typeof s.mute === 'boolean' ? s.mute : base.mute,
    solo: typeof s.solo === 'boolean' ? s.solo : base.solo,
    eq: {
      low: num(eq.low, -EQ_RANGE_DB, EQ_RANGE_DB, base.eq.low),
      mid: num(eq.mid, -EQ_RANGE_DB, EQ_RANGE_DB, base.eq.mid),
      midFreq: num(eq.midFreq, MID_FREQ_MIN, MID_FREQ_MAX, base.eq.midFreq),
      high: num(eq.high, -EQ_RANGE_DB, EQ_RANGE_DB, base.eq.high)
    },
    comp: {
      on: typeof comp.on === 'boolean' ? comp.on : base.comp.on,
      threshold: num(comp.threshold, -40, 0, base.comp.threshold),
      ratio: num(comp.ratio, 1, 20, base.comp.ratio)
    },
    reverb: num(s.reverb, 0, 1, base.reverb),
    delay: num(s.delay, 0, 1, base.delay)
  }
}

export function sanitizeMixer(input: unknown, base: MixerSettings = defaultMixer()): MixerSettings {
  const s = obj(input)
  const ch = obj(s.channels)
  const rv = obj(s.reverb)
  const dl = obj(s.delay)
  return {
    channels: Object.fromEntries(CHANNEL_IDS.map((id) => [id, sanitizeChannel(ch[id], base.channels[id])])) as MixerSettings['channels'],
    reverb: { size: num(rv.size, 0.3, 6, base.reverb.size), tone: num(rv.tone, 1000, 16000, base.reverb.tone), level: num(rv.level, 0, 1, base.reverb.level) },
    delay: {
      division: DELAY_DIVISIONS.includes(dl.division as DelayDivision) ? (dl.division as DelayDivision) : base.delay.division,
      ms: num(dl.ms, 20, 2000, base.delay.ms),
      feedback: num(dl.feedback, 0, 0.85, base.delay.feedback),
      level: num(dl.level, 0, 1, base.delay.level)
    },
    ceiling: num(s.ceiling, -12, 0, base.ceiling),
    clickMute: typeof s.clickMute === 'boolean' ? s.clickMute : base.clickMute
  }
}

export function sanitizeRouting(input: unknown, base: RoutingSettings = DEFAULT_ROUTING): RoutingSettings {
  const s = obj(input)
  const pair = (v: unknown, keep: number): number =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_OUTPUT_CHANNELS - 2 && v % 2 === 0 ? v : keep
  return {
    mode: ROUTING_MODES.includes(s.mode as RoutingMode) ? (s.mode as RoutingMode) : base.mode,
    fohMono: typeof s.fohMono === 'boolean' ? s.fohMono : base.fohMono,
    clickInMain: typeof s.clickInMain === 'boolean' ? s.clickInMain : base.clickInMain,
    fohPair: pair(s.fohPair, base.fohPair),
    monitorPair: pair(s.monitorPair, base.monitorPair),
    monitorDrums: num(s.monitorDrums, 0, 1, base.monitorDrums)
  }
}

export const MAX_MIXER_PRESETS = 50

export function sanitizePresets(input: unknown): MixerPreset[] {
  if (!Array.isArray(input)) return []
  const out: MixerPreset[] = []
  for (const p of input.slice(0, MAX_MIXER_PRESETS)) {
    const s = obj(p)
    if (typeof s.id !== 'string' || !s.id || s.id.length > 100 || isBuiltInPreset(s.id)) continue
    const name = typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 80) : 'My mix'
    out.push({ id: s.id, name, mixer: sanitizeMixer(s.mixer) })
  }
  return out
}

/* ---------- faders ---------- */

/**
 * Fader travel (0–1) to dB, shaped like a console fader: fine control near
 * unity, closed at the bottom. With maxDb > 0, unity (0 dB) sits at 75 % of
 * the travel; with maxDb = 0 it is at the top.
 */
export function faderToDb(p: number, maxDb = FADER_MAX_DB): number {
  const x = Math.min(1, Math.max(0, p))
  const unity = maxDb > 0 ? 0.75 : 1
  if (x <= 0) return FADER_MIN_DB
  if (x <= unity) return FADER_MIN_DB * Math.pow(1 - x / unity, 2) + 0 // + 0 turns -0 into 0
  return ((x - unity) / (1 - unity)) * maxDb
}

export function dbToFader(db: number, maxDb = FADER_MAX_DB): number {
  const unity = maxDb > 0 ? 0.75 : 1
  if (db <= FADER_MIN_DB) return 0
  if (db <= 0) return unity * (1 - Math.sqrt(db / FADER_MIN_DB))
  return Math.min(1, unity + (db / maxDb) * (1 - unity))
}

export function formatDb(db: number): string {
  if (!Number.isFinite(db) || db <= FADER_MIN_DB) return '−∞'
  const r = Math.round(db * 10) / 10
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}`
}

export function formatPan(p: number): string {
  const n = Math.round(Math.abs(p) * 100)
  return n === 0 ? 'C' : `${p < 0 ? 'L' : 'R'}${n}`
}
