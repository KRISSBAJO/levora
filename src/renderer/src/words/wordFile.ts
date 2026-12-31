/**
 * Songs out of a Word document, as churches keep them: a title in red, bold or
 * capitals, the words under it, and "(x2)" where a line is sung again.
 * A .docx is a zip of XML, so it is read here without any other program.
 */
import { headingOf } from '../display/importSong'

export interface Found {
  title: string
  /** As it would be typed in the song editor. */
  text: string
  /** Words above the first title, or a title with nothing under it: perhaps no song at all. */
  loose: boolean
}

/* ---------- the zip ---------- */

const MOST = 40_000_000
const NOT_WORD = 'This is not a Word document Levora can read. In Word, choose Save As and pick .docx.'

async function unpack(raw: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const zip = new DecompressionStream('deflate-raw')
  const reader = zip.readable.getReader()
  const writer = zip.writable.getWriter()
  // A damaged file fails in the reading below.
  void writer.write(raw).catch(() => {})
  void writer.close().catch(() => {})
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MOST) {
      void reader.cancel()
      throw new Error('This document is too long.')
    }
    parts.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    all.set(p, at)
    at += p.length
  }
  return all
}
async function filesOf(buffer: ArrayBuffer, wanted: string[]): Promise<Map<string, string>> {
  const view = new DataView(buffer)
  const out = new Map<string, string>()
  // The list of files is at the end, behind a comment of any length.
  let end = view.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error(NOT_WORD)
  let at = view.getUint32(end + 16, true)
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error(NOT_WORD)
    const [how, size, name, extra, note, local] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)]
    const path = new TextDecoder().decode(new Uint8Array(buffer, at + 46, name))
    if (wanted.includes(path)) {
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const raw = new Uint8Array(buffer, from, size)
      out.set(path, new TextDecoder().decode(how === 8 ? await unpack(raw) : raw))
    }
    at += 46 + name + extra + note
  }
  return out
}

/* ---------- the lines and how they look ---------- */

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
interface Looks {
  bold: boolean
  under: boolean
  color: string
  size: number
  heading: boolean
}
interface Line extends Looks {
  text: string
}
const PLAIN: Looks = { bold: false, under: false, color: '', size: 0, heading: false }
const child = (e: Element | null, name: string): Element | null => [...(e?.children ?? [])].find((c) => c.localName === name && c.namespaceURI === W) ?? null
const val = (e: Element | null): string => e?.getAttributeNS(W, 'val') ?? ''

function dressed(from: Looks, rPr: Element | null): Looks {
  const b = child(rPr, 'b')
  const u = child(rPr, 'u')
  const c = child(rPr, 'color')
  const s = child(rPr, 'sz')
  return {
    ...from,
    bold: b ? !/^(0|false|off)$/.test(val(b)) : from.bold,
    under: u ? val(u) !== 'none' : from.under,
    color: c ? val(c).toUpperCase().replace(/^(AUTO|000000)$/, '') : from.color,
    size: s ? +val(s) || 0 : from.size
  }
}
function linesOf(xml: string, styleXml: string): Line[] {
  const parse = (s: string): Document => new DOMParser().parseFromString(s, 'application/xml')
  const styles = new Map(styleXml ? [...parse(styleXml).getElementsByTagNameNS(W, 'style')].map((s) => [s.getAttributeNS(W, 'styleId') ?? '', s]) : [])
  const styled = (id: string, under: Looks, depth = 0): Looks => {
    const s = styles.get(id)
    if (!s || depth > 10) return under
    const base = styled(val(child(s, 'basedOn')), under, depth + 1)
    const heading = base.heading || /^(heading|title)/i.test(val(child(s, 'name')))
    return { ...dressed(base, child(s, 'rPr')), heading }
  }
  const doc = parse(xml)
  const out: Line[] = []
  for (const p of doc.getElementsByTagNameNS(W, 'p')) {
    // A text box is written twice, the second time for old programs.
    if (p.closest('Fallback')) continue
    const base = styled(val(child(child(p, 'pPr'), 'pStyle')), PLAIN)
    let runs: { text: string; looks: Looks }[] = []
    const made: Line[] = []
    const flush = (): void => {
      const text = runs.map((r) => r.text).join('').replace(/[\s\u00A0]+/g, ' ').trim()
      const seen = runs.filter((r) => r.text.trim())
      const same = <K extends keyof Looks>(k: K): Looks[K] | undefined => (seen.every((r) => r.looks[k] === seen[0]?.looks[k]) ? seen[0]?.looks[k] : undefined)
      made.push({ text, bold: same('bold') ?? false, under: same('under') ?? false, color: same('color') ?? '', size: same('size') ?? 0, heading: base.heading })
      runs = []
    }
    for (const r of p.getElementsByTagNameNS(W, 'r')) {
      if (r.closest('p') !== p) continue
      const rPr = child(r, 'rPr')
      const looks = dressed(styled(val(child(rPr, 'rStyle')), base), rPr)
      for (const x of r.children) {
        if (x.localName === 't') runs.push({ text: x.textContent ?? '', looks })
        else if (x.localName === 'tab') runs.push({ text: ' ', looks })
        else if (x.localName === 'br' || x.localName === 'cr') flush()
      }
    }
    flush()
    // Lines kept in one paragraph belong together, apart from the next.
    const apart: Line = { ...PLAIN, text: '' }
    out.push(...(made.length > 1 ? [apart, ...made, apart] : made))
  }
  return out
}

/* ---------- the songs ---------- */

const TIMES = /(?:^|\s|(?=[([]))[([]?\s*(?:[x×*]\s*(\d+)|(\d+)\s*(?:[x×]|ce|times)|(twice))\s*[)\]]?[.,]?\s*$/i
const NOTES = /[([]\s*(?:d\s*[./]?\s*c\.?|[x×]\s*\d+|\d+\s*(?:[x×]|ce|times)|twice)\s*[)\]]/gi
const SINGER = /^(?:solo|all|call|response|leader|lead|choir|congregation)\s*(?:\d+)?$/i
const LONG = 60

/** The line without its "(x2)", and how often it is sung. */
export function repeats(line: string): { text: string; times: number } {
  const m = TIMES.exec(line)
  const n = m ? (m[3] ? 2 : +(m[1] ?? m[2])) : 1
  return { text: (m ? line.slice(0, m.index) : line).replace(NOTES, ' ').replace(/\s+/g, ' ').trim(), times: Math.min(4, Math.max(1, n)) }
}
/** A long line as singers breathe it: at the end of a sentence, or at the comma nearest its middle. */
export function breaths(line: string): string[] {
  if (line.length <= LONG) return [line]
  const said = line.split(/(?<=[.!?;])\s+/)
  if (said.length > 1) return said.flatMap(breaths)
  const cuts = [...line.matchAll(/,\s+/g)].map((m) => m.index + 1)
  if (!cuts.length) return [line]
  const cut = cuts.reduce((a, b) => (Math.abs(b - line.length / 2) < Math.abs(a - line.length / 2) ? b : a))
  return [line.slice(0, cut), line.slice(cut).trim()].flatMap((s) => (s.length < line.length ? breaths(s) : [s]))
}
const partOf = (line: string): string | undefined => {
  const plain = repeats(line).text
  return headingOf(plain) ?? (SINGER.test(plain.replace(/:$/, '')) ? plain.replace(/:$/, '') : undefined)
}
const shouts = (s: string): boolean => /\p{Lu}.*\p{Lu}/u.test(s) && !/\p{Ll}/u.test(s)
export function titled(raw: string): string {
  const t = repeats((MARKED.exec(raw.trim())?.[1] ?? raw).replace(/^\s*\d+\s*[.):-]\s*/, '')).text.replace(/[’‘]/g, "'").replace(/[\s:.-]+$/, '')
  return (shouts(t) ? t.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : t).slice(0, 90)
}

/** What is most common among the words, so that titles are what differs. */
function usual<T>(lines: Line[], of: (l: Line) => T): T | undefined {
  const count = new Map<T, number>()
  for (const l of lines) count.set(of(l), (count.get(of(l)) ?? 0) + l.text.length)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
}
const MARKED = /^={2,}\s*([^=\s].*?)\s*={2,}$/
function titlesIn(lines: Line[]): Set<number> {
  // "=== Title ===", as in a text file, leaves nothing to guess.
  const marked = lines.flatMap((l, i) => (MARKED.test(l.text) ? [i] : []))
  if (marked.length) return new Set(marked)
  const full = lines.filter((l) => l.text)
  const color = usual(full, (l) => l.color)
  const size = usual(full, (l) => l.size) ?? 0
  const signs: ((l: Line) => boolean)[] = [
    (l) => l.heading, (l) => l.color !== '' && l.color !== color, (l) => l.size > size && size > 0, (l) => l.bold, (l) => l.under, (l) => shouts(l.text)
  ]
  const tries = signs.map((sign) => {
    const is = lines.map((l) => !!l.text && l.text.length <= 90 && !partOf(l.text) && sign(l))
    // A whole chorus in bold is no row of titles.
    const run = (i: number): boolean => is[i] && ((!!is[i - 1] && i > 1) || (!!is[i + 1] && i > 0))
    const at = new Set(is.flatMap((yes, i) => (yes && !run(i) ? [i] : [])))
    const good = [...at].filter((i) => {
      const next = lines.findIndex((l, j) => j > i && l.text)
      return next > 0 && !at.has(next)
    }).length
    return { at, good: at.size > full.length / 2 ? 0 : good }
  })
  return (tries.find((t) => t.good > 1) ?? tries.find((t) => t.good) ?? { at: new Set<number>() }).at
}
/** The words under one title, with every repeat written out. */
function wordsOf(lines: string[]): string {
  const out: string[] = []
  let verse: string[] = []
  for (const line of lines) {
    const part = line && partOf(line)
    if (!line || part) {
      out.push(...verse, '')
      verse = []
      if (part) out.push(`[${part}]`)
      continue
    }
    const { text, times } = repeats(line)
    // "(x2)" on a line of its own is for all that stands above it.
    const again = text ? breaths(text) : verse.length ? [...verse] : []
    if (!text) verse.push('')
    for (let i = text ? 0 : 1; i < times; i++) verse.push(...again)
    // A new slide after a repeat keeps the lines that follow in their pairs.
    if (times > 1) verse.push('')
  }
  return [...out, ...verse].join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
export function songsIn(lines: Line[], name: string): Found[] {
  const at = titlesIn(lines)
  const all: { title: string; lines: string[]; loose: boolean }[] = [{ title: titled(name), lines: [], loose: at.size > 0 }]
  lines.forEach((l, i) => {
    if (at.has(i)) all.push({ title: titled(l.text), lines: [], loose: false })
    else all.at(-1)!.lines.push(l.text)
  })
  const marked = lines.some((l) => MARKED.test(l.text))
  return all.map((s, i) => {
    const text = wordsOf(s.lines)
    return { title: s.title, text, loose: s.loose || !text, shown: !!text || (i > 0 && !marked) }
    // Nothing is dropped unseen: a coloured last line is no title, and can be joined to its song.
  }).filter((s) => s.shown && s.title).map(({ title, text, loose }) => ({ title, text, loose }))
}

export async function readWordFile(file: File): Promise<Found[]> {
  if (file.size > MOST) throw new Error('This document is too big.')
  let files: Map<string, string>
  try {
    files = await filesOf(await file.arrayBuffer(), ['word/document.xml', 'word/styles.xml'])
  } catch (e) {
    throw e instanceof Error && /too long/.test(e.message) ? e : new Error(NOT_WORD)
  }
  const xml = files.get('word/document.xml')
  if (!xml) throw new Error(NOT_WORD)
  const found = songsIn(linesOf(xml, files.get('word/styles.xml') ?? ''), file.name.replace(/\.docx$/i, ''))
  if (!found.some((f) => f.text)) throw new Error('There are no words in this document. If they are in a picture, type or paste them.')
  return found
}
