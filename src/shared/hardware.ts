/**
 * MIDI keyboards, foot pedals, electronic drum pads and computer keys:
 * what each control does. Pure data, parsing and matching.
 */
import { INSTRUMENT_IDS, type InstrumentId } from './kit'

export const HARDWARE_ACTIONS = [
  { id: 'play', label: 'Play' },
  { id: 'stop', label: 'Stop' },
  { id: 'panic', label: 'Panic' },
  { id: 'count-in', label: 'Count in' },
  { id: 'worship', label: 'Worship' },
  { id: 'praise', label: 'Praise' },
  { id: 'fill', label: 'Fill (twice: long fill)' },
  { id: 'break', label: 'Break' },
  { id: 'ending', label: 'Ending' },
  { id: 'repeat', label: 'Repeat' },
  { id: 'again', label: 'This section again' },
  { id: 'verse', label: 'Verse' },
  { id: 'chorus', label: 'Chorus' },
  { id: 'bridge', label: 'Bridge' },
  { id: 'tag', label: 'Tag (last line again)' },
  { id: 'build', label: 'Build' },
  { id: 'bring-down', label: 'Bring down' },
  { id: 'pad', label: 'Pad on/off' },
  { id: 'tap', label: 'Tap tempo' },
  { id: 'next-song', label: 'Next song' },
  { id: 'previous-song', label: 'Previous song' },
  { id: 'metronome', label: 'Click on/off' },
  { id: 'next-words', label: 'Next words (Words Only)' },
  { id: 'previous-words', label: 'Previous words (Words Only)' },
  { id: 'blank-words', label: 'Black screen (Words Only)' }
] as const

export type HardwareAction = (typeof HARDWARE_ACTIONS)[number]['id']
export const HARDWARE_ACTION_IDS: readonly HardwareAction[] = HARDWARE_ACTIONS.map((a) => a.id)
export const actionLabel = (a: HardwareAction): string => HARDWARE_ACTIONS.find((x) => x.id === a)?.label ?? a

export type MidiTrigger = {
  source: 'midi'
  type: 'note' | 'cc' | 'program'
  /** 1–16, or null for any channel. */
  channel: number | null
  number: number
}
export type KeyTrigger = { source: 'key'; key: string }
export type Trigger = MidiTrigger | KeyTrigger

export interface Mapping {
  id: string
  action: HardwareAction
  trigger: Trigger
}

export type VelocityCurve = 'soft' | 'linear' | 'hard'
export const VELOCITY_CURVES: readonly VelocityCurve[] = ['soft', 'linear', 'hard']

/** What one real pad sends. */
export interface PadSpot {
  channel: number
  number: number
}
export const PAD_BANK = 8
export const MOST_PADS = PAD_BANK * 2
/** The channel every drum machine and pad uses, unless told otherwise. */
const DRUM_CHANNEL = 10
/** What pads play when they are first set up: a whole kit under eight fingers, and the rest on the second bank. */
export const PAD_LAYOUT: readonly InstrumentId[] = [
  'kick', 'snare', 'hatClosed', 'hatOpen', 'tomHigh', 'tomMid', 'tomFloor', 'crash',
  'rim', 'hatPedal', 'ride', 'crash2', 'splash', 'cowbell', 'tambourine', 'shaker'
]

export interface HardwareSettings {
  /** Listen to MIDI devices at all. */
  midiEnabled: boolean
  /** Notes play drum sounds (pads and keyboards). */
  padsEnabled: boolean
  /** 1–16, or null for any channel. */
  padChannel: number | null
  /** MIDI note → drum. */
  padMap: Record<string, InstrumentId>
  /** The player's own pads in the order they sit, two banks of eight, found by hitting them. */
  pads: (PadSpot | null)[]
  /** The channel the piano keys beside those pads send on, or null if there are none. */
  keysChannel: number | null
  velocityCurve: VelocityCurve
  mappings: Mapping[]
  /** MIDI outputs that get Levora's tempo, by name. */
  clockTo: string[]
}

/** General MIDI drum notes, as most pads and keyboards send them. */
export const GM_PAD_MAP: Record<string, InstrumentId> = {
  35: 'kick',
  36: 'kick',
  37: 'rim',
  38: 'snare',
  40: 'snare',
  42: 'hatClosed',
  44: 'hatPedal',
  46: 'hatOpen',
  41: 'tomFloor',
  43: 'tomFloor',
  45: 'tomMid',
  47: 'tomMid',
  48: 'tomHigh',
  50: 'tomHigh',
  49: 'crash',
  57: 'crash2',
  51: 'ride',
  59: 'ride',
  55: 'splash',
  56: 'cowbell',
  54: 'tambourine',
  70: 'shaker',
  82: 'shaker'
}

export const DEFAULT_HARDWARE: HardwareSettings = {
  midiEnabled: false,
  padsEnabled: true,
  padChannel: null,
  padMap: GM_PAD_MAP,
  pads: [],
  keysChannel: null,
  velocityCurve: 'linear',
  mappings: [],
  clockTo: []
}

export const MAX_MAPPINGS = 64

/* ---------- MIDI ---------- */

export type MidiEvent =
  | { type: 'noteon'; channel: number; number: number; value: number }
  | { type: 'noteoff'; channel: number; number: number; value: number }
  | { type: 'cc'; channel: number; number: number; value: number }
  | { type: 'program'; channel: number; number: number; value: number }
  /** The pitch wheel: −1 to 1, 0 at rest. */
  | { type: 'bend'; channel: number; number: 0; value: number }

/** Reads one MIDI message. Clock, sysex and the rest are ignored. */
export function parseMidi(data: ArrayLike<number>): MidiEvent | null {
  if (!data || data.length < 2) return null
  const status = data[0] & 0xf0
  const channel = (data[0] & 0x0f) + 1
  const number = data[1] & 0x7f
  const value = (data.length > 2 ? data[2] : 0) & 0x7f
  switch (status) {
    case 0x90:
      return value === 0 ? { type: 'noteoff', channel, number, value } : { type: 'noteon', channel, number, value }
    case 0x80:
      return { type: 'noteoff', channel, number, value }
    case 0xb0:
      return { type: 'cc', channel, number, value }
    case 0xc0:
      return { type: 'program', channel, number, value: 0 }
    case 0xe0:
      return { type: 'bend', channel, number: 0, value: Math.max(-1, ((value << 7) + number - 8192) / 8191) }
    default:
      return null
  }
}

/** The trigger a MIDI event stands for, for learning. Releases and pedal-up are not triggers. */
export function triggerFromMidi(e: MidiEvent): MidiTrigger | null {
  if (e.type === 'noteon') return { source: 'midi', type: 'note', channel: e.channel, number: e.number }
  if (e.type === 'cc' && e.value >= 64) return { source: 'midi', type: 'cc', channel: e.channel, number: e.number }
  if (e.type === 'program') return { source: 'midi', type: 'program', channel: e.channel, number: e.number }
  return null
}

/**
 * Tracks continuous controllers so a pedal fires once when pressed
 * (crossing 64 upwards), not again while held or on release.
 */
export class MidiMatcher {
  private cc = new Map<string, number>()

  /** The trigger this event fires, or null (a release, a held pedal, a clock message). */
  fire(e: MidiEvent, device = ''): MidiTrigger | null {
    if (e.type === 'cc') {
      const key = `${device}:${e.channel}:${e.number}`
      const before = this.cc.get(key) ?? 0
      this.cc.set(key, e.value)
      return before < 64 && e.value >= 64 ? { source: 'midi', type: 'cc', channel: e.channel, number: e.number } : null
    }
    return triggerFromMidi(e)
  }
}

export function sameTrigger(a: Trigger, b: Trigger): boolean {
  if (a.source === 'key' || b.source === 'key') return a.source === b.source && (a as KeyTrigger).key === (b as KeyTrigger).key
  return a.type === b.type && a.number === b.number && (a.channel === null || b.channel === null || a.channel === b.channel)
}

/** The action mapped to a trigger. */
export function actionFor(mappings: readonly Mapping[], t: Trigger): HardwareAction | null {
  return mappings.find((m) => sameTrigger(m.trigger, t))?.action ?? null
}

/** The drum a note plays, unless the note is mapped to an action or pads are off. */
export function padFor(h: HardwareSettings, e: MidiEvent): InstrumentId | null {
  if (!h.padsEnabled || e.type !== 'noteon') return null
  if (h.padChannel !== null && e.channel !== h.padChannel) return null
  const t: MidiTrigger = { source: 'midi', type: 'note', channel: e.channel, number: e.number }
  if (actionFor(h.mappings, t)) return null
  return h.padMap[String(e.number)] ?? null
}

export const samePad = (a: PadSpot | null | undefined, b: PadSpot): boolean => !!a && a.channel === b.channel && a.number === b.number

/**
 * Whether a note comes from a drum pad and not a piano key, so pads can stay drums while the keys
 * are played. Pads that send exactly what the keys send cannot be told apart, and count as keys.
 */
export function isPadNote(h: HardwareSettings, e: MidiEvent): boolean {
  if (!h.padsEnabled || (e.type !== 'noteon' && e.type !== 'noteoff')) return false
  if (h.padChannel !== null) return e.channel === h.padChannel
  if (h.keysChannel === e.channel) return false
  return e.channel === DRUM_CHANNEL || h.pads.some((p) => samePad(p, e))
}
/** Whether any of the player's pads send what the keys send. */
export const padsLikeKeys = (h: HardwareSettings): boolean => h.keysChannel !== null && h.pads.some((p) => p?.channel === h.keysChannel)

/** Keeps the pads found for one bank, in order, and gives each its drum. */
export function setPads(h: HardwareSettings, bank: number, found: readonly PadSpot[], keysChannel: number | null): HardwareSettings {
  const from = bank * PAD_BANK
  const pads = Array.from({ length: MOST_PADS }, (_, i) => (i >= from && i < from + PAD_BANK ? found[i - from] ?? null : h.pads[i] ?? null))
  const padMap = { ...h.padMap }
  found.forEach((p, i) => { padMap[String(p.number)] = PAD_LAYOUT[from + i] })
  return { ...h, padsEnabled: true, pads, padMap, keysChannel }
}
/** Gives a pad a drum, in place of whatever it did. */
export function givePad(h: HardwareSettings, pad: PadSpot, drum: InstrumentId): HardwareSettings {
  const trigger: MidiTrigger = { source: 'midi', type: 'note', ...pad }
  return { ...h, padsEnabled: true, padMap: { ...h.padMap, [String(pad.number)]: drum }, mappings: h.mappings.filter((m) => !sameTrigger(m.trigger, trigger)) }
}

/** MIDI velocity (1–127) to 0–1 through the chosen curve. */
export function applyCurve(value: number, curve: VelocityCurve): number {
  const v = Math.min(1, Math.max(0, value / 127))
  return curve === 'soft' ? Math.sqrt(v) : curve === 'hard' ? v * v : v
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
/** Middle C (60) is C4. */
export const noteName = (n: number): string => `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`

const KEY_NAMES: Record<string, string> = { ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }

export function describeTrigger(t: Trigger): string {
  if (t.source === 'key') return `Key ${KEY_NAMES[t.key] ?? (t.key.length === 1 ? t.key.toUpperCase() : t.key)}`
  const ch = t.channel === null ? '' : ` · ch ${t.channel}`
  if (t.type === 'note') return `Note ${noteName(t.number)} (${t.number})${ch}`
  if (t.type === 'cc') return `${t.number === 64 ? 'Sustain pedal' : 'Controller'} CC ${t.number}${ch}`
  return `Program ${t.number + 1}${ch}`
}

/* ---------- validation ---------- */

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const midiNumber = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 127
const channelOrAny = (v: unknown, keep: number | null): number | null =>
  v === null ? null : typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 16 ? v : keep

export function sanitizeTrigger(input: unknown): Trigger | null {
  const s = obj(input)
  if (s.source === 'key') return typeof s.key === 'string' && s.key.length > 0 && s.key.length <= 30 ? { source: 'key', key: s.key } : null
  if (s.source !== 'midi' || !['note', 'cc', 'program'].includes(s.type as string) || !midiNumber(s.number)) return null
  return { source: 'midi', type: s.type as MidiTrigger['type'], channel: channelOrAny(s.channel ?? null, null), number: s.number }
}

export function sanitizeHardware(input: unknown, base: HardwareSettings = DEFAULT_HARDWARE): HardwareSettings {
  const s = obj(input)
  const out: HardwareSettings = { ...base }
  if (typeof s.midiEnabled === 'boolean') out.midiEnabled = s.midiEnabled
  if (typeof s.padsEnabled === 'boolean') out.padsEnabled = s.padsEnabled
  if ('padChannel' in s) out.padChannel = channelOrAny(s.padChannel, base.padChannel)
  if ('keysChannel' in s) out.keysChannel = channelOrAny(s.keysChannel, base.keysChannel)
  if (Array.isArray(s.pads)) {
    out.pads = s.pads.slice(0, MOST_PADS).map((p) => {
      const { channel, number } = obj(p)
      return midiNumber(number) && typeof channel === 'number' && channelOrAny(channel, null) !== null ? { channel, number } : null
    })
  }
  if (VELOCITY_CURVES.includes(s.velocityCurve as VelocityCurve)) out.velocityCurve = s.velocityCurve as VelocityCurve
  if (s.padMap && typeof s.padMap === 'object') {
    const map: Record<string, InstrumentId> = {}
    for (const [note, inst] of Object.entries(s.padMap as Record<string, unknown>)) {
      if (midiNumber(Number(note)) && INSTRUMENT_IDS.includes(inst as InstrumentId)) map[String(Number(note))] = inst as InstrumentId
    }
    out.padMap = map
  }
  if (Array.isArray(s.clockTo)) out.clockTo = [...new Set(s.clockTo.filter((n): n is string => typeof n === 'string' && !!n).map((n) => n.slice(0, 200)))].slice(0, 16)
  if (Array.isArray(s.mappings)) {
    const list: Mapping[] = []
    for (const m of s.mappings.slice(0, MAX_MAPPINGS)) {
      const o = obj(m)
      const trigger = sanitizeTrigger(o.trigger)
      if (!trigger || !HARDWARE_ACTION_IDS.includes(o.action as HardwareAction)) continue
      if (list.some((x) => sameTrigger(x.trigger, trigger))) continue // one action per control
      list.push({ id: typeof o.id === 'string' && o.id ? o.id.slice(0, 64) : `m${list.length}`, action: o.action as HardwareAction, trigger })
    }
    out.mappings = list
  }
  return out
}
