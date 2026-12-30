/**
 * The phone remote: phones on the church Wi-Fi control the Live Stage from a
 * web page that Levora serves itself. Nothing goes through the internet.
 */
import { HARDWARE_ACTION_IDS, type HardwareAction } from './hardware'
import { INSTRUMENT_IDS, type InstrumentId } from './kit'

export const DEFAULT_REMOTE_PORT = 7710
export const MIN_REMOTE_PORT = 1024
export const MAX_REMOTE_PORT = 65535
/** How long a pairing code works. */
export const PAIRING_SECONDS = 300
/** Wrong codes before pairing closes and a new code must be shown. */
export const MAX_PAIRING_FAILURES = 5
export const MAX_REMOTE_DEVICES = 20

export type RemoteRole = 'control' | 'view'

export interface RemoteSettings {
  /** Serve the phone remote on the local network. Off unless turned on. */
  enabled: boolean
  port: number
  /** What a newly paired phone may do. */
  newDeviceRole: RemoteRole
}

export const DEFAULT_REMOTE: RemoteSettings = { enabled: false, port: DEFAULT_REMOTE_PORT, newDeviceRole: 'control' }

export interface RemoteDevice {
  id: string
  name: string
  role: RemoteRole
  /** May play the drums and keys: it scanned a code from one of the studios. */
  plays: boolean
  pairedAt: string
  lastSeen: string
  /** Has the live page open right now. */
  connected: boolean
}

export interface RemoteStatus {
  /** False in the browser preview: only the desktop app can serve phones. */
  supported: boolean
  running: boolean
  port: number
  /** Addresses phones can open, e.g. http://192.168.1.20:7710 */
  urls: string[]
  pairing: { code: string; expiresAt: number } | null
  devices: RemoteDevice[]
  error: string | null
  /** The message on the band's screens now. */
  message: TeamMessage | null
}

/** A few words from the leader, shown big on every screen until it is cleared or grows old. */
export interface TeamMessage {
  id: number
  text: string
  /** The phone that sent it, or '' for the computer. */
  from: string
  until: number
  /** Who has tapped it. */
  seen: string[]
}
export const MESSAGE_SECONDS = 45
export const MESSAGE_LENGTH = 60
export const QUICK_MESSAGES = ['Softer', 'Bigger', 'Last time', 'One more time', 'Watch the leader', 'Prayer now', 'Wrap up'] as const
export const cleanMessage = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MESSAGE_LENGTH) : ''

/** What a musician reads: the chords of this section and the next, bar by bar. */
export interface TeamChart {
  key: string
  /** The chord at the speakers now, or ''. */
  chord: string
  /** A live player leads the chords, so the chart below cannot be trusted. */
  live: boolean
  /** This section, one list per bar. Empty when nobody wrote its chords. */
  bars: string[][]
  sections: string[]
  index: number
  /** What the countdown runs to. */
  next: string
  counting: boolean
  barsLeft: number
  beatsLeft: number
  /** The first bars of what comes next. */
  nextBars: string[][]
}

/** What phones see: the stage, made small. */
export interface RemoteState {
  transport: 'stopped' | 'count-in' | 'playing'
  bpm: number
  timeSignature: string
  bar: number
  beat: number
  beatsPerBar: number
  section: string
  sectionBar: number
  sectionBars: number
  feel: 'worship' | 'praise'
  intensity: number
  repeat: boolean
  locked: boolean
  metronome: boolean
  /** Which of verse, chorus, bridge and tag this song has. */
  calls: string[]
  /** The one that was called and is still to come, or ''. */
  called: string
  /** The held chord is sounding. */
  pad: boolean
  /** What happens next, in words ("Fill next bar"). */
  next: string
  song: string
  /** 1-based place in the service, 0 when there is none. */
  songIndex: number
  songCount: number
  nextSong: string
  service: string
  chart: TeamChart
  /** Words Only has the projector: phones turn its slides instead of leading the band. */
  words?: RemoteWords | null
}

export interface RemoteWords {
  title: string
  /** What the room reads now; '' when the words are hidden. */
  text: string
  /** What the next press brings, or ''. */
  next: string
  /** "3 / 12" */
  at: string
  black: boolean
}

/* ---------- playing the drums and keys from a phone ---------- */

export type PlayEvent =
  | { kind: 'on'; midi: number; velocity: number }
  | { kind: 'off'; midi: number }
  | { kind: 'pedal'; down: boolean }
  | { kind: 'hit'; id: InstrumentId; velocity: number }
  | { kind: 'scene'; at: number }
  /** The phone left, so everything it held is let go. */
  | { kind: 'gone' }
export interface PlayMessage {
  /** The phone's id. */
  from: string
  event: PlayEvent
}
/** What a phone that plays shows about the computer. */
export interface PlayState {
  /** Null while Keys Studio is not open: nothing would be heard. */
  keys: { name: string; scenes: string[]; at: number } | null
  kit: string
  /** How long the computer's sound takes to reach the speakers, ms. */
  latency: number
}

/** Touches arrive as a few letters, to be quick: "n 60 100", "o 60", "p 1", "h kick 90", "s 2". */
export function parsePlay(text: string): PlayEvent | null {
  const [what, a, b, more] = text.split(' ')
  const whole = (v: string | undefined, low: number, high: number): number | null => {
    const n = v !== undefined && /^\d{1,3}$/.test(v) ? Number(v) : NaN
    return n >= low && n <= high ? n : null
  }
  if (more !== undefined) return null
  if (what === 'n' || what === 'o') {
    const midi = whole(a, 21, 108)
    if (midi === null) return null
    if (what === 'o') return { kind: 'off', midi }
    const v = whole(b, 1, 127)
    return v === null ? null : { kind: 'on', midi, velocity: v / 127 }
  }
  if (what === 'p') return a === '1' || a === '0' ? { kind: 'pedal', down: a === '1' } : null
  if (what === 'h') {
    const v = whole(b, 1, 127)
    return v !== null && INSTRUMENT_IDS.includes(a as InstrumentId) ? { kind: 'hit', id: a as InstrumentId, velocity: v / 127 } : null
  }
  if (what === 's') {
    const at = whole(a, 0, 9)
    return at === null ? null : { kind: 'scene', at }
  }
  return null
}

export const REMOTE_ACTIONS: readonly HardwareAction[] = HARDWARE_ACTION_IDS
export const isRemoteAction = (a: unknown): a is HardwareAction => REMOTE_ACTIONS.includes(a as HardwareAction)

export function sanitizeRemote(input: unknown, base: RemoteSettings = DEFAULT_REMOTE): RemoteSettings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  return {
    enabled: typeof s.enabled === 'boolean' ? s.enabled : base.enabled,
    port:
      typeof s.port === 'number' && Number.isInteger(s.port) && s.port >= MIN_REMOTE_PORT && s.port <= MAX_REMOTE_PORT ? s.port : base.port,
    newDeviceRole: s.newDeviceRole === 'view' || s.newDeviceRole === 'control' ? s.newDeviceRole : base.newDeviceRole
  }
}

/** A phone's name, as typed on the phone: short, printable, never empty. */
export function cleanDeviceName(name: unknown): string {
  const s = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f<>]/g, '').trim() : ''
  return s.slice(0, 40) || 'Phone'
}
