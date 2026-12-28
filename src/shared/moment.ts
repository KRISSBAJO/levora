/**
 * Where the band is right now, kept on disk while it plays. If Levora or the
 * computer dies mid-song, this is what "Resume from Chorus 2" is made of.
 */
import { MAX_TEMPO, MIN_TEMPO } from './types'
import type { Feel } from './groove'
import type { SongKey } from './band/flow'

export interface MomentSection {
  name: string
  bars: number
  intensity: number
}

export interface Moment {
  /** When it was written, ms since 1970. */
  at: number
  /** What was on the stage, and which song of it. */
  setlistId: string
  slot: number
  /** '' in free play. */
  title: string
  sections: MomentSection[]
  section: number
  bar: number
  bpm: number
  feel: Feel
  intensity: number
  repeat: boolean
  /** Semitones the song had been lifted. */
  shift: number
  /** Rehearsal tempo in percent, or null in a real service. */
  rehearsal: number | null
  /** A chord was being held with no beat. */
  pad: SongKey | null
  /** The projector: words following the band, open with something else, or closed. */
  screen: 'words' | 'open' | ''
  stageMode: boolean
}

/** Older than this it belongs to another service. */
export const MOMENT_HOURS = 3

const int = (v: unknown, lo: number, hi: number, or: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : or

/** A moment read back from disk, or null if it cannot be trusted. */
export function sanitizeMoment(input: unknown): Moment | null {
  if (!input || typeof input !== 'object') return null
  const m = input as Record<string, unknown>
  if (typeof m.at !== 'number' || !Number.isFinite(m.at) || !Array.isArray(m.sections)) return null
  const sections = m.sections.slice(0, 200).map((x): MomentSection => {
    const s = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    return { name: String(s.name ?? '').slice(0, 60) || 'Section', bars: int(s.bars, 1, 999, 8), intensity: int(s.intensity, 1, 5, 3) }
  })
  if (!sections.length) return null
  const pad = m.pad as Record<string, unknown> | null | undefined
  return {
    at: m.at,
    setlistId: typeof m.setlistId === 'string' ? m.setlistId.slice(0, 200) : '',
    slot: int(m.slot, 0, 999, 0),
    title: typeof m.title === 'string' ? m.title.slice(0, 200) : '',
    sections,
    section: int(m.section, 0, sections.length - 1, 0),
    bar: int(m.bar, 1, 999, 1),
    bpm: int(m.bpm, MIN_TEMPO, MAX_TEMPO, 72),
    feel: m.feel === 'praise' ? 'praise' : 'worship',
    intensity: int(m.intensity, 1, 5, 3),
    repeat: m.repeat === true,
    shift: int(m.shift, -11, 11, 0),
    rehearsal: m.rehearsal === null || m.rehearsal === undefined ? null : int(m.rehearsal, 25, 200, 100),
    pad: pad && typeof pad === 'object' ? { tonic: int(pad.tonic, 0, 11, 0), minor: pad.minor === true } : null,
    screen: m.screen === 'words' || m.screen === 'open' ? m.screen : '',
    stageMode: m.stageMode === true
  }
}

/** Still the same service? A clock set back a little does not matter. */
export const isFresh = (m: Moment, now = Date.now()): boolean => now - m.at < MOMENT_HOURS * 3600_000 && m.at - now < 3600_000

export function ago(at: number, now = Date.now()): string {
  const min = Math.round((now - at) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`
  const h = Math.round(min / 60)
  return `${h} hour${h === 1 ? '' : 's'} ago`
}
