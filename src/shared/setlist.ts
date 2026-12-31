/**
 * Songs, setlists (services), service templates and performance history.
 * Pure data and validation only: shared by storage (main), the Setlists
 * screens and the Live Stage (renderer).
 *
 * A song is an arrangement: sections in order, each with a length in bars,
 * how many times it plays (or "hold": loop until the operator moves on),
 * optional feel and intensity, and a saved transition into what follows.
 */
import { BUILT_IN_PREFIX, type Feel } from './groove'
import { isAfter, type After } from './band/flow'
import { isStyle, type StyleId } from './band/styles'
import { MAX_TEMPO, MIN_TEMPO, TIME_SIGNATURES, type TimeSignature } from './types'

export type Transition = 'none' | 'fill' | 'fillLong' | 'break'
export const TRANSITIONS: readonly Transition[] = ['none', 'fill', 'fillLong', 'break']
export const TRANSITION_LABEL: Record<Transition, string> = { none: 'None', fill: 'Fill', fillLong: 'Long fill', break: 'Break' }

export const SECTION_NAMES = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Tag', 'Vamp', 'Instrumental', 'Interlude', 'Outro'] as const
export const MAX_SECTION_BARS = 64
export const MAX_REPEATS = 99

export interface SongSection {
  id: string
  name: string
  bars: number
  /** Times the section plays in a row (1–99). */
  repeats: number
  /** Loop until the operator presses Repeat to move on (spontaneous worship, vamps). */
  hold: boolean
  /** Feel and intensity on entering the section; null keeps what is playing. */
  feel: Feel | null
  intensity: number | null
  /** Played automatically in the section's last bar, leading into what follows. */
  transition: Transition
  /** Chords for the band, bars separated by "|" ("G D | Em C"); '' = none (the bass stays out). */
  chords: string
}

export type SongEnd = 'ending' | 'loop'

export interface Song {
  id: string
  title: string
  /** Free text: artist, writer or "Traditional". */
  artist: string
  /** Musical key, for the band (e.g. "G", "Bb minor"). */
  key: string
  bpm: number
  timeSignature: TimeSignature
  feel: Feel
  intensity: number
  /** Groove per feel for this song; '' uses the stage's groove for the time signature. */
  grooves: { worship: string; praise: string }
  /** Drums and band of its own (see styles.ts). Absent: the stage's band plays it. */
  style?: StyleId
  sections: SongSection[]
  /** After the last section: play an ending and stop, or loop the last section. */
  end: SongEnd
  notes: string
  updatedAt?: string
}

/** One slot in a service: a song, a placeholder for one (songId ''), or spontaneous worship. */
export interface SetlistItem {
  id: string
  kind: 'song' | 'spontaneous'
  /** For songs; '' while the slot is still a placeholder. */
  songId: string
  /** Slot label from the template ("Opening praise") or for spontaneous worship. */
  label: string
  /** Tempo for this service only; null uses the song's tempo. */
  bpm: number | null
  /** Spontaneous worship settings (also the placeholder's suggestion). */
  feel: Feel
  timeSignature: TimeSignature
  /** How it leads into the next item. Left out: it stops. */
  after?: After
}

export interface Setlist {
  id: string
  name: string
  /** Service date, YYYY-MM-DD, or ''. */
  date: string
  items: SetlistItem[]
  notes: string
  updatedAt?: string
}

export interface TemplateSlot {
  kind: 'song' | 'spontaneous'
  label: string
  feel: Feel
  timeSignature: TimeSignature
  bpm: number | null
}

export interface ServiceTemplate {
  id: string
  name: string
  description: string
  slots: TemplateSlot[]
  updatedAt?: string
}

export interface PerformanceRecord {
  id: string
  /** '' for spontaneous worship and free play. */
  songId: string
  title: string
  setlistId: string
  setlistName: string
  startedAt: string
  seconds: number
  bars: number
  bpm: number
  endedBy: 'ending' | 'stop' | 'panic'
}

export type LibraryKind = 'song' | 'setlist' | 'template'

/* ---------- helpers ---------- */

const clamp = (n: unknown, lo: number, hi: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback
const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' ? v.trim().slice(0, max) : fallback)
const feelOf = (v: unknown, fallback: Feel = 'worship'): Feel => (v === 'praise' ? 'praise' : v === 'worship' ? 'worship' : fallback)
const sigOf = (v: unknown): TimeSignature => (TIME_SIGNATURES.includes(v as TimeSignature) ? (v as TimeSignature) : '4/4')
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

let counter = 0
/** A short id, unique within one document (sections, items). */
export const localId = (): string => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export const isBuiltInTemplate = (id: string): boolean => id.startsWith(BUILT_IN_PREFIX)

export function newSection(name = 'Verse', bars = 8): SongSection {
  return { id: localId(), name, bars, repeats: 1, hold: false, feel: null, intensity: null, transition: 'none', chords: '' }
}

export function createSong(id: string, title = 'New song'): Song {
  return {
    id,
    title,
    artist: '',
    key: '',
    bpm: 72,
    timeSignature: '4/4',
    feel: 'worship',
    intensity: 2,
    grooves: { worship: '', praise: '' },
    sections: [
      { ...newSection('Intro', 4), transition: 'fill' },
      newSection('Verse', 8),
      { ...newSection('Chorus', 8), intensity: 3, transition: 'fill' },
      newSection('Verse', 8),
      { ...newSection('Chorus', 8), intensity: 3 },
      { ...newSection('Bridge', 8), intensity: 4, transition: 'fillLong' },
      { ...newSection('Chorus', 8), repeats: 2, intensity: 4 },
      newSection('Outro', 4)
    ],
    end: 'ending',
    notes: ''
  }
}

export function createSetlist(id: string, name = 'New service', date = ''): Setlist {
  return { id, name, date, items: [], notes: '' }
}

export function songItem(songId: string, label = ''): SetlistItem {
  return { id: localId(), kind: 'song', songId, label, bpm: null, feel: 'worship', timeSignature: '4/4' }
}

export function spontaneousItem(label = 'Spontaneous worship', feel: Feel = 'worship', bpm = 68, timeSignature: TimeSignature = '4/4'): SetlistItem {
  return { id: localId(), kind: 'spontaneous', songId: '', label, bpm, feel, timeSignature }
}

/** Total bars of a song as arranged, counting repeats once for held sections. */
export const songBars = (s: Pick<Song, 'sections'>): number => s.sections.reduce((n, x) => n + x.bars * (x.hold ? 1 : x.repeats), 0)

/** Length in seconds at the song's tempo (compound meters count dotted-quarter beats). */
export function songSeconds(s: Pick<Song, 'sections' | 'bpm' | 'timeSignature'>, bpm = s.bpm): number {
  const beats = Number(s.timeSignature.split('/')[0])
  const compound = s.timeSignature === '6/8' || s.timeSignature === '12/8'
  const beatSec = compound ? 60 / bpm / 3 : 60 / bpm
  return songBars(s) * beats * beatSec
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/* ---------- validation ---------- */

function sanitizeSection(input: unknown): SongSection {
  const s = obj(input)
  const intensity = s.intensity === null || s.intensity === undefined ? null : Math.round(clamp(s.intensity, 1, 5, 2))
  return {
    id: str(s.id, 40) || localId(),
    name: str(s.name, 40) || 'Section',
    bars: Math.round(clamp(s.bars, 1, MAX_SECTION_BARS, 8)),
    repeats: Math.round(clamp(s.repeats, 1, MAX_REPEATS, 1)),
    hold: s.hold === true,
    feel: s.feel === 'worship' || s.feel === 'praise' ? s.feel : null,
    intensity,
    transition: TRANSITIONS.includes(s.transition as Transition) ? (s.transition as Transition) : 'none',
    chords: str(s.chords, 400)
  }
}

export function sanitizeSong(input: unknown): Song {
  const s = obj(input)
  if (typeof s.id !== 'string' || !s.id || s.id.length > 100) throw new Error('Song has no id')
  const grooves = obj(s.grooves)
  const sections = (Array.isArray(s.sections) ? s.sections.slice(0, 64) : []).map(sanitizeSection)
  return {
    id: s.id,
    title: str(s.title, 120) || 'Untitled song',
    artist: str(s.artist, 120),
    key: str(s.key, 20),
    bpm: Math.round(clamp(s.bpm, MIN_TEMPO, MAX_TEMPO, 72)),
    timeSignature: sigOf(s.timeSignature),
    feel: feelOf(s.feel),
    intensity: Math.round(clamp(s.intensity, 1, 5, 2)),
    grooves: { worship: str(grooves.worship, 100), praise: str(grooves.praise, 100) },
    ...(isStyle(s.style) ? { style: s.style } : {}),
    sections: sections.length ? sections : [newSection('Verse', 8)],
    end: s.end === 'loop' ? 'loop' : 'ending',
    notes: str(s.notes, 2000),
    updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : undefined
  }
}

function sanitizeItem(input: unknown): SetlistItem {
  const s = obj(input)
  return {
    id: str(s.id, 40) || localId(),
    kind: s.kind === 'spontaneous' ? 'spontaneous' : 'song',
    songId: str(s.songId, 100),
    label: str(s.label, 80),
    bpm: s.bpm === null || s.bpm === undefined ? null : Math.round(clamp(s.bpm, MIN_TEMPO, MAX_TEMPO, 72)),
    feel: feelOf(s.feel),
    timeSignature: sigOf(s.timeSignature),
    ...(isAfter(s.after) && s.after !== 'stop' ? { after: s.after } : {})
  }
}

export function sanitizeSetlist(input: unknown): Setlist {
  const s = obj(input)
  if (typeof s.id !== 'string' || !s.id || s.id.length > 100) throw new Error('Setlist has no id')
  const date = str(s.date, 10)
  return {
    id: s.id,
    name: str(s.name, 120) || 'Untitled service',
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    items: (Array.isArray(s.items) ? s.items.slice(0, 100) : []).map(sanitizeItem),
    notes: str(s.notes, 2000),
    updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : undefined
  }
}

export function sanitizeTemplate(input: unknown): ServiceTemplate {
  const s = obj(input)
  if (typeof s.id !== 'string' || !s.id || s.id.length > 100) throw new Error('Template has no id')
  return {
    id: s.id,
    name: str(s.name, 120) || 'Untitled template',
    description: str(s.description, 240),
    slots: (Array.isArray(s.slots) ? s.slots.slice(0, 100) : []).map((x) => {
      const t = obj(x)
      return {
        kind: t.kind === 'spontaneous' ? 'spontaneous' : 'song',
        label: str(t.label, 80) || 'Song',
        feel: feelOf(t.feel),
        timeSignature: sigOf(t.timeSignature),
        bpm: t.bpm === null || t.bpm === undefined ? null : Math.round(clamp(t.bpm, MIN_TEMPO, MAX_TEMPO, 72))
      }
    }),
    updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : undefined
  }
}

export function sanitizePerformance(input: unknown): PerformanceRecord {
  const s = obj(input)
  return {
    id: str(s.id, 100) || localId(),
    songId: str(s.songId, 100),
    title: str(s.title, 120) || 'Free play',
    setlistId: str(s.setlistId, 100),
    setlistName: str(s.setlistName, 120),
    startedAt: str(s.startedAt, 40) || new Date(0).toISOString(),
    seconds: Math.round(clamp(s.seconds, 0, 24 * 3600, 0)),
    bars: Math.round(clamp(s.bars, 0, 100000, 0)),
    bpm: Math.round(clamp(s.bpm, MIN_TEMPO, MAX_TEMPO, 72)),
    endedBy: s.endedBy === 'ending' || s.endedBy === 'panic' ? s.endedBy : 'stop'
  }
}

export const SANITIZE: { [K in LibraryKind]: (v: unknown) => LibraryItem<K> } = {
  song: sanitizeSong,
  setlist: sanitizeSetlist,
  template: sanitizeTemplate
}
export type LibraryItem<K extends LibraryKind> = K extends 'song' ? Song : K extends 'setlist' ? Setlist : ServiceTemplate
export const itemName = (kind: LibraryKind, v: Song | Setlist | ServiceTemplate): string =>
  kind === 'song' ? (v as Song).title : (v as Setlist | ServiceTemplate).name

/* ---------- templates ---------- */

const slot = (label: string, feel: Feel, kind: TemplateSlot['kind'] = 'song', bpm: number | null = null): TemplateSlot => ({
  kind,
  label,
  feel,
  timeSignature: '4/4',
  bpm
})

export function builtInTemplates(): ServiceTemplate[] {
  return [
    {
      id: `${BUILT_IN_PREFIX}sunday-service`,
      name: 'Sunday service',
      description: 'Praise to open, worship to settle, an offering song and time at the altar.',
      slots: [
        slot('Opening praise', 'praise'),
        slot('Praise', 'praise'),
        slot('Worship', 'worship'),
        slot('Worship', 'worship'),
        slot('Spontaneous worship', 'worship', 'spontaneous', 66),
        slot('Offering', 'praise'),
        slot('Altar call', 'worship')
      ]
    },
    {
      id: `${BUILT_IN_PREFIX}midweek`,
      name: 'Midweek service',
      description: 'A shorter set: one praise song, two worship songs, prayer.',
      slots: [slot('Praise', 'praise'), slot('Worship', 'worship'), slot('Worship', 'worship'), slot('Prayer', 'worship', 'spontaneous', 64)]
    },
    {
      id: `${BUILT_IN_PREFIX}thanksgiving`,
      name: 'Thanksgiving service',
      description: 'Celebration from start to finish, with a dance of thanksgiving.',
      slots: [
        slot('Opening praise', 'praise'),
        slot('Praise', 'praise'),
        slot('Thanksgiving dance', 'praise'),
        slot('Worship', 'worship'),
        slot('Offering', 'praise'),
        slot('Closing praise', 'praise')
      ]
    },
    {
      id: `${BUILT_IN_PREFIX}worship-night`,
      name: 'Worship night',
      description: 'Long worship sets with room for spontaneous worship between songs.',
      slots: [
        slot('Opening worship', 'worship'),
        slot('Worship', 'worship'),
        slot('Spontaneous worship', 'worship', 'spontaneous', 64),
        slot('Worship', 'worship'),
        slot('Worship', 'worship'),
        slot('Spontaneous worship', 'worship', 'spontaneous', 64),
        slot('Closing', 'worship')
      ]
    }
  ]
}

/** A new setlist from a template: every slot becomes a placeholder to fill with a song. */
export function setlistFromTemplate(t: ServiceTemplate, id: string, name: string, date = ''): Setlist {
  return {
    id,
    name,
    date,
    notes: '',
    items: t.slots.map((s) =>
      s.kind === 'spontaneous'
        ? spontaneousItem(s.label, s.feel, s.bpm ?? 66, s.timeSignature)
        : { ...songItem('', s.label), feel: s.feel, timeSignature: s.timeSignature, bpm: s.bpm }
    )
  }
}

/** A template from a setlist: its slots, without the songs. */
export function templateFromSetlist(s: Setlist, songs: Song[], id: string, name: string): ServiceTemplate {
  const byId = new Map(songs.map((x) => [x.id, x]))
  return {
    id,
    name,
    description: `Made from ${s.name}`,
    slots: s.items.map((i) => {
      const song = byId.get(i.songId)
      return {
        kind: i.kind,
        label: i.label || (song ? (song.feel === 'praise' ? 'Praise' : 'Worship') : 'Song'),
        feel: song?.feel ?? i.feel,
        timeSignature: song?.timeSignature ?? i.timeSignature,
        bpm: i.kind === 'spontaneous' ? i.bpm : null
      }
    })
  }
}

/* ---------- import and export ---------- */

export const SETLIST_FILE_EXTENSION = 'levoraset'
const FORMAT = 'levora-setlist'

export interface SetlistPackage {
  format: typeof FORMAT
  version: 1
  exportedAt: string
  setlist: Setlist
  songs: Song[]
}

/** A setlist with every song it uses, as one file. */
export function packSetlist(setlist: Setlist, songs: Song[]): string {
  const used = new Set(setlist.items.map((i) => i.songId).filter(Boolean))
  const pkg: SetlistPackage = {
    format: FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    setlist: { ...setlist, updatedAt: undefined },
    songs: songs.filter((s) => used.has(s.id)).map((s) => ({ ...s, updatedAt: undefined }))
  }
  return JSON.stringify(pkg, null, 2)
}

/**
 * Reads a setlist file. Every song and the setlist get new ids (made by
 * `newId`), so an import never overwrites anything already on this computer.
 */
export function unpackSetlist(text: string, newId: () => string): { setlist: Setlist; songs: Song[] } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This file is not a Levora setlist (it could not be read).')
  }
  const pkg = obj(raw)
  if (pkg.format !== FORMAT) throw new Error('This file is not a Levora setlist.')
  if (pkg.version !== 1) throw new Error('This setlist was made by a newer version of Levora.')
  const ids = new Map<string, string>()
  const songs = (Array.isArray(pkg.songs) ? pkg.songs.slice(0, 200) : []).map((s) => {
    const song = sanitizeSong(s)
    const id = newId()
    ids.set(song.id, id)
    return { ...song, id, updatedAt: undefined }
  })
  const setlist = sanitizeSetlist({ ...obj(pkg.setlist), id: newId() })
  setlist.items = setlist.items.map((i) => ({ ...i, songId: i.songId ? ids.get(i.songId) ?? '' : '' }))
  return { setlist: { ...setlist, updatedAt: undefined }, songs }
}
