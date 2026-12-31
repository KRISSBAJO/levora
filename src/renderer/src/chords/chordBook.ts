/**
 * Songs out of a chord book: a title, chords on a line of their own, and the
 * words they are played over beneath. What the page cannot say, such as how
 * long each chord lasts, is guessed here and put right by the operator.
 */
import { detectKey, transposedKey } from '@shared/band/coordination'
import { parseChord, transposeChord } from '@shared/band/harmony'
import { createSong, newSection, MAX_SECTION_BARS, type Song, type SongSection } from '@shared/setlist'
import { styleFeel, styleMeter, styleOf, type StyleId } from '@shared/band/styles'
import type { TimeSignature } from '@shared/types'
import { familyOf } from '../live/calls'
import { headingOf } from '../display/importSong'
import { repeats, titled } from '../words/wordFile'
import { factsOf } from './songFacts'

export interface PdfItem {
  text: string
  x: number
  /** From the foot of the page. */
  y: number
  width: number
  size: number
  font: string
}
export interface PdfPage {
  width: number
  items: PdfItem[]
}

export interface PlacedChord {
  name: string
  /** The letter of the words it stands over. */
  at: number
}
export interface ChordLine {
  /** '' where only the band plays. */
  text: string
  chords: PlacedChord[]
}
export interface ChordPart {
  name: string
  lines: ChordLine[]
  repeats: number
}
export interface ChordSong {
  title: string
  capo: number
  parts: ChordPart[]
}

/* ---------- the rows of a page ---------- */

interface Row {
  text: string
  /** Where each letter stands. */
  xs: number[]
  y: number
  style: string
  size: number
  /** First row of a column. */
  top: boolean
  /** Empty space above it, in rows. */
  gap: number
}

/** Where a page of two columns parts, or its width when it has one. */
export function gutter(page: PdfPage): number {
  const items = page.items.filter((i) => i.text.trim())
  let best = { x: page.width, crossed: Infinity, run: 0 }
  let run = 0
  for (let x = page.width * 0.35; x <= page.width * 0.65; x += 2) {
    const crossed = items.filter((i) => i.x < x && i.x + i.width > x).length
    run = crossed === 0 ? run + 1 : 0
    if (crossed < best.crossed || (crossed === best.crossed && run > best.run)) best = { x: x - run, crossed, run }
  }
  const right = items.filter((i) => i.x >= best.x)
  // A column starts at one edge; the ends of long lines do not.
  const edge = right.length ? Math.min(...right.map((i) => i.x)) : 0
  const lined = right.filter((i) => i.x < edge + 6).length
  return best.crossed <= items.length * 0.02 && right.length > items.length * 0.15 && lined >= 4 ? best.x : page.width
}

function rowsOf(page: PdfPage): Row[] {
  const split = gutter(page)
  return [page.items.filter((i) => i.x < split), page.items.filter((i) => i.x >= split)].flatMap((side) => {
    const bands: PdfItem[][] = []
    for (const i of [...side].filter((i) => i.text.trim()).sort((a, b) => b.y - a.y)) {
      const band = bands.at(-1)
      if (band && Math.abs(band[0].y - i.y) < Math.max(3, i.size * 0.35)) band.push(i)
      else bands.push([i])
    }
    const steps = bands.slice(1).map((b, i) => bands[i][0].y - b[0].y).sort((a, b) => a - b)
    const step = steps[Math.floor(steps.length / 2)] || 15
    return bands.map((band, n) => {
      let text = ''
      const xs: number[] = []
      let end = -Infinity
      const weight = new Map<string, number>()
      for (const i of band.sort((a, b) => a.x - b.x)) {
        if (text && i.x - end > i.size * 0.12 && !text.endsWith(' ')) {
          text += ' '
          xs.push(end)
        }
        const chars = i.text.replace(/\s/g, ' ')
        for (let c = 0; c < chars.length; c++) xs.push(i.x + (i.width * c) / chars.length)
        text += chars
        end = i.x + i.width
        const style = `${i.font} ${i.size}`
        // "Our Song (chords: G C D)": the title's own look counts, not that of the note after it.
        if (weight.size && /\S\s*[([]/.test(text)) continue
        weight.set(style, (weight.get(style) ?? 0) + i.text.trim().length)
      }
      return { text, xs, y: band[0].y, style: [...weight].sort((a, b) => b[1] - a[1])[0][0], size: band[0].size, top: n === 0, gap: n ? (bands[n - 1][0].y - band[0].y) / step : 9 }
    })
  })
}

/* ---------- chords ---------- */

/** A chord as the band reads it, or null: "Bsus", "D/F#", "(G)", "Fmaj7". */
export function chordIn(raw: string): string | null {
  const s = raw.replace(/^[([|]+|[)\]|,.:*]+$/g, '').replace(/♯/g, '#').replace(/♭/g, 'b').replace(/^([A-G][#b]?)(?:MAJ|Maj|M)(?=7)/, '$1maj').replace(/^([A-G][#b]?)min/, '$1m').replace(/(\/[A-G][#b]?)m$/, '$1')
  if (!/^[A-G][#b]?(?:M$|m|maj|dim|aug|sus|add|no|\+|°|\d|[#b]\d|[()])*(?:\/[A-G][#b]?)?$/.test(s)) return null
  const plain = s.replace(/[()]/g, '')
  return parseChord(plain.replace(/M$/, '')) ? plain : null
}
interface Mark {
  name: string
  x: number
}
const FILLER = /^(?:[-–—|/.,:*]+|\(?(?:x\s*\d+|\d+\s*x)\)?|n\.?c\.?)$/i
/** The chords of a row that holds nothing else, or null when it is words. */
function marksIn(row: Row): Mark[] | null {
  const out: Mark[] = []
  let other = 0
  // "(through all song)" beside the chords is a note, not words to sing.
  const text = row.text.replace(/[([][^)\]]*[)\]]?/g, (note) => (note.split(/[\s()[\]]+/).filter(Boolean).every((w) => chordIn(w)) ? note : ' '.repeat(note.length)))
  for (const m of text.matchAll(/\S+/g)) {
    // "DG" printed close together is two chords.
    const tight = chordIn(m[0]) ? [m[0]] : m[0].split(/(?=[A-G])(?<!\/)/)
    let at = m.index
    if (tight.every((t) => chordIn(t))) {
      for (const t of tight) {
        out.push({ name: chordIn(t)!, x: row.xs[at] })
        at += t.length
      }
    } else if (!FILLER.test(m[0])) other++
  }
  return out.length && other <= out.length * 0.34 ? out : null
}

/* ---------- the songs ---------- */

const plain = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const LABEL = /^((?:final |pre[- ]?)?(?:verse|chorus|bridge|refrain|intro|outro|tag|vamp|interlude|ending|instrumental)(?:\s*\d+)?)\s*[:.]\s*/i
const AGAIN = /[([]?\s*\b(?:repeat|sing)\b\s*(?:chorus|verse|bridge)?\s*(\d+)?\s*(?:x|times)?\s*[)\]]?[.,]?\s*$/i
const LINE_AGAIN = /\s*[([]\s*repeat\s+(?:the\s+)?(?:last\s+)?line\s*[)\]]\s*$/i

function usual(rows: Row[]): string {
  const n = new Map<string, number>()
  for (const r of rows) n.set(r.style, (n.get(r.style) ?? 0) + r.text.length)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}
/** Which rows are titles: a look that is only used at the head of a song. */
function titlesIn(rows: Row[], marks: (Mark[] | null)[]): Set<number> {
  const common = usual(rows)
  const could = (i: number): boolean => !marks[i] && rows[i].text.length <= 90 && !LABEL.test(rows[i].text) && !headingOf(rows[i].text.trim()) && /\p{L}/u.test(rows[i].text)
  const styles = new Map<string, number[]>()
  rows.forEach((r, i) => could(i) && styles.set(r.style, [...(styles.get(r.style) ?? []), i]))
  const head = (i: number): boolean => (rows[i].top || rows[i].gap > 1.3) && !!rows[i + 1] && (!!marks[i + 1] || rows[i + 1].style !== rows[i].style)
  // The first pages may hold no song at all, so a song needs chords soon after its title.
  const played = (i: number): boolean => marks.slice(i + 1, i + 9).some(Boolean)
  const good = [...styles].filter(([s]) => s !== common).map(([style, at]) => ({ font: style.split(' ')[0], at, good: at.filter((i) => head(i) && played(i)).length }))
    .filter((s) => s.good >= s.at.length * 0.6 && s.good).sort((a, b) => b.good - a.good)
  // The same look, a size smaller on a full page.
  const at = new Set(good.filter((s) => s.font === good[0].font).flatMap((s) => s.at))
  if (at.size) {
    // A title printed differently is still listed among the contents.
    const first = Math.min(...at)
    const listed = new Set(rows.slice(0, first).flatMap((r) => r.text.split(/\s{3,}|\.{3,}/)).map(plain).filter((s) => s.length > 5))
    rows.forEach((_, i) => i > first && could(i) && head(i) && listed.has(plain(rows[i].text)) && at.add(i))
  } else {
    // A sheet with one song: whatever stands first, above the chords.
    const i = rows.findIndex((_, n) => could(n))
    if (i >= 0 && i < marks.findIndex(Boolean)) at.add(i)
  }
  return at
}

const letterAt = (row: Row, x: number): number => {
  const i = row.xs.findIndex((at) => at >= x - 3)
  return i < 0 ? row.text.trimEnd().length : i
}

export function songsIn(pages: PdfPage[], name = 'Song'): ChordSong[] {
  const rows = pages.flatMap(rowsOf)
  const marks = rows.map(marksIn)
  const titles = titlesIn(rows, marks)
  const starts = [...titles].sort((a, b) => a - b)
  if (!starts.length && marks.some(Boolean)) starts.push(-1)
  return starts.map((from, n) => {
    const raw = from < 0 ? name : rows[from].text.trim()
    const capo = +(/\bcapo?\s*(\d+)/i.exec(raw)?.[1] ?? 0)
    const title = titled(raw.replace(/[([][^)\]]*\b(?:capo?\s*\d|chords|echo|means|repeat)[^)\]]*[)\]]?/gi, ' ').replace(/\s+/g, ' ').trim()) || titled(raw)
    const parts = partsOf(rows, marks, from + 1, starts[n + 1] ?? rows.length)
    // "(Chords: E A B E)" beside a title is the whole song's chords.
    const beside = (/\bchords?\b\s*:?([^)\]]*)/i.exec(raw)?.[1] ?? '').split(/\s+/).flatMap((c) => chordIn(c) ?? [])
    if (from >= 0 && beside.length && !parts.some((p) => p.lines.some((l) => l.chords.length))) parts.unshift({ name: 'Intro', repeats: 1, lines: [{ text: '', chords: beside.map((c) => ({ name: c, at: 0 })) }] })
    return { title, capo: capo < 12 ? capo : 0, parts }
  }).filter((s) => s.parts.length)
}

function partsOf(rows: Row[], marks: (Mark[] | null)[], from: number, to: number): ChordPart[] {
  const words = usual(rows.slice(from, to).filter((_, i) => !marks[from + i]))
  type Draft = ChordPart & { odd: number; said: boolean }
  const parts: Draft[] = []
  let now: Draft = { name: '', lines: [], repeats: 1, odd: 0, said: false }
  let waiting: Mark[] | null = null
  const loose = (): void => {
    // Chords with no words under them are played alone.
    if (waiting) now.lines.push({ text: '', chords: waiting.map((m) => ({ name: m.name, at: 0 })) })
    waiting = null
  }
  const close = (name = '', said = false): void => {
    if (now.lines.length) parts.push(now)
    now = { name, lines: [], repeats: 1, odd: 0, said }
  }
  for (let i = from; i < to; i++) {
    let row = rows[i]
    let mark = marks[i]
    const label = LABEL.exec(row.text.trimStart())
    const named = !mark && headingOf(row.text.trim())
    // "[means ...]" explains; it is not sung.
    if (named && !LABEL.test(`${named}:`) && !AGAIN.test(row.text)) continue
    const alone = named && LABEL.test(`${named}:`) ? named : ''
    if (label || alone) {
      loose()
      close(titled(label?.[1] ?? alone ?? ''), true)
      const rest = label ? row.text.length - row.text.trimStart().length + label[0].length : row.text.length
      row = { ...row, text: row.text.slice(rest), xs: row.xs.slice(rest) }
      if (!row.text.trim()) continue
      mark = marksIn(row)
    } else if (row.gap > 1.45 && !row.top) {
      // Chords an empty line above the words are played before them.
      loose()
      if (now.lines.length) close()
    }
    if (mark) {
      loose()
      waiting = mark
      continue
    }
    const again = AGAIN.exec(row.text)
    // "Sing" alone at the end of a line is a word of the song.
    if (again && (/\brepeat\b/i.test(again[0]) ? /^\s*[([]/.test(again[0]) || !row.text.slice(0, again.index).trim() : again[1])) {
      now.repeats = Math.min(4, Math.max(2, +(again[1] ?? 2)))
      row = { ...row, text: row.text.slice(0, again.index) }
      if (!row.text.trim()) {
        loose()
        continue
      }
    }
    const lead = row.text.length - row.text.trimStart().length
    const twice = LINE_AGAIN.test(row.text)
    const { text, times } = repeats(row.text.replace(LINE_AGAIN, '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"'))
    // Page numbers and the like.
    if (!/\p{L}/u.test(text)) continue
    const line: ChordLine = { text, chords: (waiting ?? []).map((m: Mark) => ({ name: m.name, at: Math.min(text.length, Math.max(0, letterAt(row, m.x) - lead)) })) }
    for (let n = twice ? 2 : times; n > 0; n--) now.lines.push(line)
    if (row.style !== words) now.odd++
    waiting = null
  }
  loose()
  close()
  // "F#M" is often a slip for "F#m": the rest of the song tells.
  const names = new Set(parts.flatMap((p) => p.lines.flatMap((l) => l.chords.map((c) => c.name))))
  for (const p of parts) p.lines = p.lines.map((l) => ({ ...l, chords: l.chords.map((c) => (c.name.endsWith('M') ? { ...c, name: c.name.slice(0, -1) + (names.has(c.name.slice(0, -1) + 'm') ? 'm' : '') } : c)) }))
  // Books print the chorus in a look of its own.
  let verse = 0
  let sung = parts.map((p) => {
    const chorus = !p.said && p.odd > p.lines.length / 2
    const band = p.lines.every((l) => !l.text)
    return { ...p, name: p.said ? p.name : band ? 'Interlude' : chorus ? 'Chorus' : '' }
  })
  // One part broken by a page or by a line left out is still one chorus.
  sung = sung.filter((p, i) => {
    const before = sung[i - 1]
    if (!p.said && p.name === 'Chorus' && before?.name === 'Chorus') {
      before.lines = [...before.lines, ...p.lines]
      before.repeats = Math.max(before.repeats, p.repeats)
      sung[i] = before
      return false
    }
    return true
  })
  return sung.map(({ name, lines, repeats }) => ({ name: name && !/^verse$/i.test(name) ? name : `Verse ${++verse}`, lines, repeats }))
}

/* ---------- for the screen ---------- */

/** The words as they are typed in Words Only. */
export const sheetOf = (song: ChordSong): string =>
  song.parts.flatMap((p) => {
    const lines = p.lines.filter((l) => l.text).map((l) => l.text)
    return lines.length ? [`[${p.name}]\n` + Array.from({ length: p.repeats }, () => lines.join('\n')).join('\n\n')] : []
  }).join('\n\n')

/* ---------- for the band ---------- */

export interface Timing {
  /** How many bars one chord lasts. */
  perChord: number
  bpm: number
  timeSignature: TimeSignature
  /** The drums and band it is played with. */
  style: StyleId
}
export const CHORD_LENGTHS = [0.25, 0.5, 1, 2] as const

export const hasChords = (song: ChordSong): boolean => song.parts.some((p) => p.lines.some((l) => l.chords.length))
/** Sung syllables, near enough to count bars by. */
const syllables = (text: string): number =>
  (text.toLowerCase().replace(/['\u2019]/g, '').match(/[a-z]+/g) ?? []).reduce((n, w) => n + Math.max(1, (w.replace(/e$/, '').match(/[aeiouy]+/g) ?? []).length), 0)

const LIVELY = /\b(danc|shout|clap|celebrat|rejoic|jump|victor|hallelu|halelu|joyful|praise him|we praise)/i
/** The way a song is usually played if Levora knows it; otherwise a guess from its words. */
export function guessTiming(song: ChordSong): Timing {
  const words = song.parts.flatMap((p) => p.lines.map((l) => l.text)).join(' ')
  const known = factsOf(song.title)
  const style: StyleId = known?.style ?? (LIVELY.test(words) ? 'gospel' : 'ballad')
  const rough = { style, bpm: known?.bpm ?? styleOf(style).bpm, timeSignature: styleMeter(style) }
  return { ...rough, perChord: chordLength(song, rough) }
}
/** How long a chord lasts, by how much is sung over it. */
export function chordLength(song: ChordSong, t: Pick<Timing, 'timeSignature' | 'bpm'>): number {
  const sung = song.parts.flatMap((p) => p.lines.filter((l) => l.text && l.chords.length).map((l) => syllables(l.text) / spans(l.chords).length)).sort((a, b) => a - b)
  if (!sung.length) return 1
  const aBar = ({ '3/4': 2.9, '2/4': 2.2, '6/8': 5, '12/8': 7 } as Partial<Record<TimeSignature, number>>)[t.timeSignature] ?? (t.bpm >= 100 ? 3.3 : 3.8)
  const bars = sung[Math.floor(sung.length / 2)] / aBar
  const far = (n: number): number => Math.abs(Math.log2(bars / n))
  return CHORD_LENGTHS.reduce((best, n) => (far(n) < far(best) ? n : best))
}
/** "Dsus D" is one chord settling, so the two share its time. */
const spans = (chords: PlacedChord[]): string[][] => {
  const out: string[][] = []
  for (const { name } of chords) {
    const held = out.at(-1)
    const root = name.match(/^[A-G][#b]?/)?.[0]
    if (held?.length === 1 && held[0].startsWith(`${root}sus`) && !name.includes('sus')) held.push(name)
    else out.push([name])
  }
  return out
}

/** One line's bars, each a list of chords that share it evenly. */
function barsOf(line: ChordLine, t: Timing): string[][] {
  const each = spans(line.chords)
  if (t.perChord >= 1) return each.flatMap((c) => [c, ...Array.from({ length: t.perChord - 1 }, () => c.slice(-1))])
  const most = Math.round(1 / t.perChord)
  const all = each.flat()
  return Array.from({ length: Math.ceil(all.length / most) }, (_, i) => {
    const bar = all.slice(i * most, (i + 1) * most)
    // The last chord of the line rings on; three beats go two and one.
    if (bar.length === 3 && t.timeSignature !== '3/4') return [...bar, bar[2]]
    return bar.length === 2 && t.timeSignature === '3/4' ? [bar[0], bar[0], bar[1]] : bar
  })
}

/** The bars of every line of a part that has chords of its own. */
function ownBars(part: ChordPart, t: Timing, before: string): string[][][] {
  const { lines } = part
  const first = lines.findIndex((l) => l.chords.length)
  const bare = lines.findIndex((l, i) => i > first && !l.chords.length)
  // Chords printed over the first lines only are played again for the rest.
  const block = first === 0 && bare > 0 && lines.slice(0, bare).flatMap((l) => l.chords).length > 2 && lines.slice(bare).every((l) => !l.chords.length) ? bare : 0
  const made = lines.map((l) => (l.chords.length ? barsOf(l, t) : []))
  const usual = made.map((b) => b.length).filter(Boolean).sort((a, b) => a - b)
  const middle = usual[Math.floor(usual.length / 2)]
  let now = before || lines[first].chords[0].name
  lines.forEach((l, i) => {
    if (!l.chords.length) made[i] = block ? made[i % block] : Array.from({ length: middle }, () => [now])
    now = made[i].at(-1)?.at(-1) ?? now
  })
  // Phrases come in pairs of bars.
  const count = made.flat().length
  if (count > 2 && count % 2) made[made.length - 1] = [...made[made.length - 1], [now]]
  return made
}
const own = (p: ChordPart): boolean => p.lines.some((l) => l.chords.length)
const isChorus = (p: ChordPart): boolean => /^(chorus|refrain|hook)$/.test(familyOf(p.name))
const isVerse = (p: ChordPart): boolean => familyOf(p.name) === 'verse'

/** What the band plays in each part of the book: its own chords, or those of an earlier part sung to the same tune. */
export function barsOfParts(song: ChordSong, timing: Timing): string[][][] {
  const most = Math.max(...song.parts.map((p) => p.lines.reduce((n, l) => n + l.chords.length, 0)))
  const t = { ...timing }
  while (t.perChord > 0.25 && most * t.perChord > MAX_SECTION_BARS) t.perChord /= 2
  const { parts } = song
  let before = ''
  const made = parts.map((p, i) => {
    if (!own(p) || cueAt(parts, i)) return null
    const bars = ownBars(p, t, before)
    before = bars.flat().at(-1)!.at(-1)!
    return bars
  })
  return parts.map((p, i) => {
    if (made[i]) return made[i]!.flat().slice(0, MAX_SECTION_BARS)
    const kin = parts.findIndex((q, k) => made[k] && familyOf(q.name) === familyOf(p.name))
    if (kin >= 0) {
      const from = made[kin]!
      // The tune is the same, however the words are broken into lines. A short part is only its beginning.
      return (!isCue(p) && p.lines.length * 2 <= from.length ? from.slice(0, p.lines.length) : from).flat().slice(0, MAX_SECTION_BARS)
    }
    // No chords are printed for it: the ones before it go round, so the band never falls silent.
    const row = (made.slice(0, i).reverse().find(Boolean) ?? made.find(Boolean))?.flat() ?? []
    return row.length ? Array.from({ length: Math.min(MAX_SECTION_BARS, Math.max(Math.min(row.length, 8), p.lines.length * 2)) }, (_, n) => row[n % row.length]) : []
  })
}
/** "Give thanks\u2026": only a reminder to sing something again. */
const isCue = (p: ChordPart): boolean => p.lines.length > 0 && p.lines.every((l) => /(\u2026|\.\.+)\W*$/.test(l.text))
const cueAt = (parts: ChordPart[], i: number): boolean => isCue(parts[i]) && parts.slice(0, i).some((q) => own(q) && !isCue(q) && familyOf(q.name) === familyOf(parts[i].name))

interface Step {
  name: string
  /** The part of the book it is, or -1 for the band's own beginning and end. */
  part: number
  repeats: number
  words: string[]
}
/** The order the song is sung in: the chorus comes back after each verse, as churches sing it. */
function orderOf(song: ChordSong): Step[] {
  const { parts } = song
  const textOf = (p: ChordPart): string[] => p.lines.filter((l) => l.text).map((l) => l.text)
  const chorus = parts.findIndex((p) => isChorus(p) && own(p))
  const start = (text: string): string => (text.toLowerCase().match(/[a-z']+/g) ?? []).slice(0, 2).join(' ')
  const out: Step[] = []
  const again = (): void => {
    if (chorus >= 0) out.push({ name: parts[chorus].name, part: chorus, repeats: parts[chorus].repeats, words: textOf(parts[chorus]) })
  }
  if (!/^(intro|interlude)/i.test(parts[0].name)) out.push({ name: 'Intro', part: -1, repeats: 1, words: [] })
  parts.forEach((p, i) => {
    const next = parts[i + 1]
    const back = chorus >= 0 && i > chorus && isVerse(p) && !(next && isChorus(next))
    const words = textOf(p)
    if (cueAt(parts, i)) {
      // Each reminder is a whole verse.
      words.forEach((w) => {
        const same = parts.slice(0, i).find((q) => !isCue(q) && q.lines[0] && start(q.lines[0].text) === start(w))
        out.push({ name: p.name, part: i, repeats: 1, words: same ? textOf(same) : [w] })
        if (back) again()
      })
      return
    }
    out.push({ name: p.name, part: i, repeats: p.repeats, words })
    if (back) again()
    else if (!next && /bridge/i.test(p.name)) again()
  })
  if (!/^(ending|outro|tag)/i.test(out.at(-1)!.name)) out.push({ name: 'Outro', part: -1, repeats: 1, words: [] })
  return out
}

const sounding = (song: ChordSong, name: string, flats: boolean): string => (song.capo ? transposeChord(name, song.capo, flats) : name)
/** The key the chords are in, as it sounds with the capo on. */
export function keyOf(song: ChordSong): string {
  const key = detectKey(song.parts.flatMap((p) => p.lines.flatMap((l) => l.chords.flatMap((c) => parseChord(c.name) ?? []))))
  return key ? transposedKey(key, song.capo) : ''
}
/** The bars as they are written and typed, in the key they sound in. */
export function writtenBars(song: ChordSong, t: Timing): string[] {
  const flats = /^(F|[A-G]b)/.test(keyOf(song))
  return barsOfParts(song, t).map((bars) => {
    const line = bars.map((b) => b.map((c) => sounding(song, c, flats)).join(' ')).join(' | ')
    return line.length <= 400 ? line : line.slice(0, line.lastIndexOf(' | ', 400))
  })
}

/** The song as the band plays it. `id` '' makes a new one; `edits` are bars typed by the operator, by part. */
export function songOf(song: ChordSong, t: Timing, id = '', edits: Readonly<Record<number, string>> = {}): Song {
  const key = keyOf(song)
  const { level } = styleOf(t.style)
  const written = writtenBars(song, t).map((line, i) => (edits[i] === undefined ? line : edits[i].split('|').map((b) => b.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, MAX_SECTION_BARS).join(' | ')))
  const barsIn = (line: string): string[] => (line ? line.split(' | ') : [])
  const plain = barsOfParts(song, t).map((b) => b.length)
  const order = orderOf(song)
  const opening = barsIn(written.find((w) => w) ?? '')
  const home = key.replace(/ minor$/, 'm')
  const last = order.reduce((at, s, i) => (s.part >= 0 ? i : at), 0)
  let verses = 0
  const sections: SongSection[] = order.map((s, i) => {
    const next = order[i + 1]
    const strong = !!next && next.part >= 0 && (isChorus(song.parts[next.part]) || level === 3)
    const transition = i === last - 1 && level === 3 ? 'fillLong' as const : strong && i > 0 ? 'fill' as const : 'none' as const
    if (s.part < 0) {
      const intro = i === 0
      // In: the first phrase. Out: the last one, coming home.
      const bars = intro ? opening.slice(0, 4) : barsIn(written[order[last].part]).slice(-4)
      if (!intro && home && bars.length) bars[bars.length - 1] = home
      return { ...newSection(s.name, Math.max(2, bars.length)), chords: bars.join(' | '), intensity: level - 1, transition: intro && level === 3 ? 'fill' : 'none' }
    }
    const part = song.parts[s.part]
    if (isVerse(part)) verses++
    // It grows: verses begin low, the chorus opens up and the last time is the fullest.
    const lift = i === last && order.length > 3 ? 2 : isChorus(part) || /bridge/i.test(part.name) ? 1 : isVerse(part) && verses > 2 ? 1 : 0
    const line = written[s.part]
    return { ...newSection(s.name, barsIn(line).length || plain[s.part] || Math.min(MAX_SECTION_BARS, Math.max(2, part.lines.length * 2))), repeats: s.repeats, chords: line, intensity: Math.min(5, level + lift), transition }
  })
  return { ...createSong(id, song.title), key, bpm: t.bpm, timeSignature: t.timeSignature, feel: styleFeel(t.style), intensity: level, style: t.style, sections }
}
/** The words of each section, for the stage's screen. */
export const stageWords = (song: ChordSong): string[] => orderOf(song).map((s) => s.words.join('\n'))

/** Every song of a book that was read, or why there is none. */
export function bookOf(pages: PdfPage[], fileName: string): ChordSong[] {
  if (!pages.some((p) => p.items.some((i) => i.text.trim()))) throw new Error('The pages of this PDF are pictures, so there are no words to read. Look for a copy whose words can be selected.')
  const songs = songsIn(pages, titled(fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '))).filter((s) => hasChords(s))
  if (!songs.length) throw new Error('No chords were found above the words of this PDF. For the words alone, save it as a Word document and upload that.')
  return songs
}
