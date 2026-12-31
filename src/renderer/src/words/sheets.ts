/**
 * The songs Words Only can show, as slides in the order they are sung, and
 * where the screen is among them. Everything is kept on this computer.
 */
import { familyOf } from '../live/calls'
import { fillWords, headingOf, lyricSlides } from '../display/importSong'
import { songBook } from '../display/songMatch'
import { readWords, wordsKey } from '../display/words'

export interface Page {
  text: string
  /** "Chorus" on the first slide of a chorus, or ''. */
  part: string
}
export interface Sheet {
  title: string
  pages: Page[]
  /** Typed or imported here, so it can be edited here. */
  own: boolean
}
interface Part {
  name: string
  text: string
}

/* ---------- typing a song ---------- */

/**
 * Reads a song as people paste it. [Chorus] or a line "Chorus" starts a part,
 * and an empty line starts a new slide. A part named again with nothing under
 * it is sung again.
 */
export function readSheet(raw: string): Part[] {
  const parts: Part[] = []
  let name = ''
  let lines: string[] = []
  const again: number[] = []
  const flush = (): void => {
    const text = lines.join('\n').replace(/\n{2,}/g, '\n\n').trim()
    if (text) parts.push({ name, text })
    else if (name) again.push(parts.push({ name, text: '' }) - 1)
    lines = []
  }
  for (const row of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const heading = headingOf(row.trim())
    if (heading) {
      flush()
      name = heading
    } else lines.push(row.trim())
  }
  flush()
  for (const i of again) {
    const same = parts.filter((p, j) => p.text && j !== i && p.name.toLowerCase() === parts[i].name.toLowerCase())
    const kin = parts.filter((p) => p.text && familyOf(p.name) === familyOf(parts[i].name))
    parts[i].text = (same[0] ?? kin[0])?.text ?? ''
  }
  return parts.filter((p) => p.text)
}
/** What readSheet reads, written out again for editing. */
export const writeSheet = (parts: Part[]): string => parts.map((p) => (p.name ? `[${p.name}]\n` : '') + p.text).join('\n\n')

const pagesOf = (parts: Part[]): Page[] =>
  parts.flatMap((p) => p.text.split(/\n\s*\n/).flatMap(lyricSlides).filter((t) => t.trim()).map((text, i) => ({ text, part: i ? '' : p.name })))
export const previewSheet = (raw: string): Page[] => pagesOf(readSheet(raw))

/** The words alone go where Find song looks; the names of their parts beside them. */
const TEXT = 'levora.find.text.'
const NAMES = 'levora.find.names.'
function strings(key: string): string[] | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : null
  } catch {
    return null
  }
}
function ownParts(title: string): Part[] | null {
  const text = strings(TEXT + title)
  if (!text) return null
  const names = strings(NAMES + title) ?? []
  return text.map((t, i) => ({ name: names[i] ?? '', text: t }))
}
export const MOST_TITLE = 90
/** Saves a song typed here. `was` is its old title when it was renamed. Throws if there is no room. */
export function saveSheet(title: string, raw: string, was = ''): void {
  const parts = readSheet(raw)
  const name = title.trim().slice(0, MOST_TITLE)
  if (!name) throw new Error('Give the song a title.')
  if (!parts.length) throw new Error('Type or paste the words first.')
  if (name !== was && ownParts(name)) throw new Error('You already have a song with this title.')
  try {
    localStorage.setItem(NAMES + name, JSON.stringify(parts.map((p) => p.name)))
    localStorage.setItem(TEXT + name, JSON.stringify(parts.map((p) => p.text)))
  } catch {
    throw new Error('This computer has no room left for more songs.')
  }
  if (was && was !== name) removeSheet(was)
}
export function removeSheet(title: string): void {
  localStorage.removeItem(TEXT + title)
  localStorage.removeItem(NAMES + title)
}

/** One file with many songs, each under a line "=== Its title ===". Null when it is not such a file. */
export function readBook(raw: string): { songs: { title: string; text: string }[]; bare: number } | null {
  const rows = raw.replace(/\r\n?/g, '\n').split('\n')
  const all: { title: string; lines: string[] }[] = []
  for (const row of rows) {
    const title = /^\s*={2,}\s*([^=\s].*?)\s*={2,}\s*$/.exec(row)?.[1]
    if (title) all.push({ title: title.slice(0, MOST_TITLE), lines: [] })
    // What stands before the first title is a note to the reader.
    else all.at(-1)?.lines.push(row)
  }
  if (!all.length) return null
  const songs = all.map((s) => ({ title: s.title, text: s.lines.join('\n').trim() })).filter((s) => readSheet(s.text).length)
  return { songs, bare: all.length - songs.length }
}

/* ---------- every song with words ---------- */

export interface Shape {
  title: string
  sections: { name: string }[]
}
/**
 * The stage's words, for turning by hand. There they are timed to the band: the
 * first line of a part is often shown early, at the end of the part before it,
 * and each line comes on its own. By hand that is a repeat, and twice the presses.
 */
function byHand(sung: string[]): string[] {
  return sung.map((text, i) => {
    const slides = lyricSlides(text)
    const early = /^@\S+ [^\n]*(\n[^@\n][^\n]*)?\s*$/.test(text.slice(Math.max(0, text.lastIndexOf('\n@') + 1)))
    if (slides.length && early && slides.at(-1) === lyricSlides(sung[i + 1] ?? '')[0]) slides.pop()
    const out: string[] = []
    let alone = false
    for (const s of slides) {
      const single = !s.includes('\n')
      if (single && alone) out[out.length - 1] += '\n' + s
      else out.push(s)
      alone = single && !alone
    }
    return out.join('\n\n')
  })
}

/** Songs written here first; then those of the stage, with each chorus where it is sung. */
export function allSheets(shapes: readonly Shape[]): Sheet[] {
  const shape = new Map<string, string[][]>()
  for (const s of shapes) shape.set(s.title, [...(shape.get(s.title) ?? []), s.sections.map((x) => x.name)])
  return songBook().map(({ title, pages }) => {
    const mine = ownParts(title)
    if (mine) return { title, own: true, pages: pagesOf(mine) }
    const written = readWords(wordsKey(title), title)
    // Two songs can share a title: the words belong to the one laid out like them.
    const shaped = shape.get(title)
    const names = shaped?.find((n) => n.length === written.length) ?? shaped?.at(-1)
    const sung = names ? byHand(fillWords(written, names)) : []
    const made = pagesOf(sung.map((text, i) => ({ name: names![i], text: text ?? '' })).filter((p) => p.text.trim()))
    return { title, own: false, pages: made.length ? made : pages.map((text) => ({ text, part: '' })) }
  }).sort((a, b) => a.title.localeCompare(b.title))
}
/** The words of a song as they would be typed. */
export const sheetText = (s: Sheet): string => {
  const mine = s.own && ownParts(s.title)
  if (mine) return writeSheet(mine)
  const parts: Part[] = []
  for (const p of s.pages) {
    if (p.part || !parts.length) parts.push({ name: p.part, text: p.text })
    else parts[parts.length - 1].text += '\n\n' + p.text
  }
  return writeSheet(parts)
}

/* ---------- today's songs ---------- */

const TODAY = 'levora.sheets.today.v1'
export const readToday = (): string[] => [...new Set(strings(TODAY) ?? [])]
export function saveToday(titles: string[]): void {
  try {
    localStorage.setItem(TODAY, JSON.stringify(titles))
  } catch {
    /* The list still works until Levora closes. */
  }
}

/* ---------- moving through them ---------- */

/** A slide on the screen. One past the last slide is the quiet after a song: the background alone. */
export interface Place {
  title: string
  page: number
}
export interface WordsState {
  today: string[]
  /** The song laid out in front of the operator. */
  open: string
  place: Place | null
  shown: 'words' | 'clear' | 'black'
}
export type PagesOf = (title: string) => number

const songAfter = (s: WordsState, from: string, d: 1 | -1, pages: PagesOf): string | null => {
  for (let i = s.today.indexOf(from) + d; i >= 0 && i < s.today.length; i += d) if (pages(s.today[i])) return s.today[i]
  return null
}
/** What one press forward brings, or null at the very end. */
export function placeAfter(s: WordsState, pages: PagesOf): Place | null {
  const { place, open } = s
  if (open && open !== place?.title && pages(open)) return { title: open, page: 0 }
  if (!place) return null
  // The words were hidden, so the room has yet to see them come back.
  if (s.shown !== 'words' && place.page < pages(place.title)) return place
  if (place.page < pages(place.title)) return { title: place.title, page: place.page + 1 }
  const next = songAfter(s, place.title, 1, pages)
  return next ? { title: next, page: 0 } : null
}
export function placeBefore(s: WordsState, pages: PagesOf): Place | null {
  const { place } = s
  if (!place) return null
  if (place.page > 0) return { title: place.title, page: Math.min(place.page, pages(place.title)) - 1 }
  const last = songAfter(s, place.title, -1, pages)
  return last ? { title: last, page: pages(last) - 1 } : null
}
export const goTo = (s: WordsState, place: Place | null): WordsState => (place ? { ...s, place, open: place.title, shown: 'words' } : s)
/** Hides the words or everything; the same press again brings them back. */
export const hide = (s: WordsState, how: 'clear' | 'black'): WordsState => ({ ...s, shown: s.shown === how ? 'words' : how })
