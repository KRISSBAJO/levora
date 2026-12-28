/**
 * The phone remote: phones on the church Wi-Fi control the Live Stage from a
 * web page that Levora serves itself. Nothing goes through the internet.
 */
import { HARDWARE_ACTION_IDS, type HardwareAction } from './hardware'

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
