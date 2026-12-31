import { useEffect, useMemo, useRef, useState } from 'react'
import type { Setlist, Song } from '@shared/setlist'
import { ChordBookReview } from '../chords/ChordBookReview'
import { bookOf, type ChordSong } from '../chords/chordBook'
import { readPdf } from '../chords/pdfText'
import { saveChords } from '../chords/saveChords'
import { Icon } from '../components/Icon'
import { praiseTitles } from '../display/praiseList'
import { addText, findSongs } from '../display/songMatch'
import { BookReview } from './BookReview'
import { readBook, readSheet, saveSheet, sheetText, writeSheet, type Sheet } from './sheets'
import { readWordFile, type Found } from './wordFile'

const PRAISE = new Set(praiseTitles.map((s) => s.title))

/** Every song with words: tap to put it on today's list. */
export function SheetPicker({ sheets, today, setlists, songs, praise, onPraise, onAdd, onDrop, onNew, onFill, onChanged, onSong, onClose }: {
  sheets: Sheet[]; today: string[]; setlists: Setlist[]; songs: Song[]
  /** Only the praise songs Levora knows by name. */
  praise: boolean; onPraise(on: boolean): void
  onAdd(titles: string[]): void; onDrop(title: string): void; onNew(title: string): void; onFill(title: string): void; onChanged(): void; onSong(song: Song): Promise<unknown>; onClose(): void
}) {
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [review, setReview] = useState<Found[] | null>(null)
  const [chords, setChords] = useState<ChordSong[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.querySelector('input')?.focus(), [])
  const q = query.trim()
  const found = useMemo(() => {
    const from = praise ? sheets.filter((s) => PRAISE.has(s.title)) : sheets
    if (!q) return from
    // By title first, then by any line the operator remembers.
    const byTitle = from.filter((s) => s.title.toLowerCase().includes(q.toLowerCase()))
    const byLine = findSongs(from.map((s) => ({ title: s.title, pages: s.pages.map((p) => p.text) })), q).map((m) => from.find((s) => s.title === m.title)!)
    return [...new Set([...byTitle, ...byLine])]
  }, [sheets, q, praise])
  /** Praise songs whose words the church has yet to add. */
  const waiting = useMemo(() => [...PRAISE].filter((t) => !sheets.some((s) => s.title === t)).sort((a, b) => a.localeCompare(b)), [sheets])
  const bare = waiting.filter((t) => t.toLowerCase().includes(q.toLowerCase()))
  /** Nothing typed, or a song we have: the next new song is another one. */
  const isTitle = !q || [...sheets.map((s) => s.title), ...PRAISE].some((t) => t.toLowerCase() === q.toLowerCase())
  const services = setlists.map((l) => ({
    id: l.id, name: l.name, titles: l.items.flatMap((i) => (i.kind === 'song' ? (songs.find((s) => s.id === i.songId)?.title ?? []) : []))
  })).filter((l) => l.titles.length)

  /** Adds every song of one file. Words already here are only replaced when the operator says so. */
  function addBook(book: NonNullable<ReturnType<typeof readBook>>): string {
    const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
    const titled = new Map<string, { title: string; text: string; known?: Sheet }>()
    for (const s of book.songs) {
      const known = sheets.find((x) => same(x.title, s.title))
      const title = known?.title ?? [...PRAISE].find((t) => same(t, s.title)) ?? s.title
      // Two songs of one name in the same file: both are kept.
      let name = title
      for (let n = 2; titled.has(name) && titled.get(name)!.text !== s.text; n++) name = `${title} (${n})`
      titled.set(name, { text: s.text, title: name, known: name === title ? known : sheets.find((x) => x.title === name) })
    }
    const changed = [...titled.values()].filter((s) => !s.known || writeSheet(readSheet(s.text)) !== sheetText(s.known))
    const over = changed.filter((s) => s.known)
    const replace = over.length > 0 && window.confirm(`Replace the words you already have for ${over.length === 1 ? over[0].title : `${over.length} songs`}?`)
    const kept = replace ? [] : over
    const saving = changed.filter((s) => !kept.includes(s))
    for (const s of saving) saveSheet(s.title, s.text, s.known?.own ? s.title : '')
    return [
      saving.length ? `Saved ${saving.length} ${saving.length === 1 ? 'song' : 'songs'}. Tap the ones you will sing.` : 'No new words in this file.',
      book.bare ? `${book.bare} ${book.bare === 1 ? 'title has' : 'titles have'} no words yet.` : ''
    ].filter(Boolean).join(' ')
  }

  async function read(files: File[]): Promise<void> {
    const bad: string[] = []
    const good: string[] = []
    const books: string[] = []
    const found: Found[] = []
    const charts: ChordSong[] = []
    for (const f of files) {
      try {
        if (/\.pdf$/i.test(f.name)) {
          setMessage(`Reading ${f.name}…`)
          charts.push(...bookOf(await readPdf(f, (n, of) => setMessage(`Reading page ${n} of ${of}…`)), f.name))
          continue
        }
        if (/\.docx?$/i.test(f.name)) {
          found.push(...(await readWordFile(f)))
          continue
        }
        const book = /\.txt$/i.test(f.name) && f.size < 4_000_000 ? readBook(await f.text()) : null
        if (book) {
          books.push(addBook(book))
          continue
        }
        await addText(f)
        good.push(f.name.slice(0, -4).trim())
      } catch (e) {
        bad.push(`${f.name}: ${(e as Error).message}`)
      }
    }
    if (found.length) setReview(found)
    if (charts.length) setChords(charts)
    onChanged()
    if (good.length) onAdd(good)
    setMessage([good.length ? `Added ${good.length} ${good.length === 1 ? 'song' : 'songs'}.` : '', ...books, ...bad].filter(Boolean).join(' '))
  }

  return (
    <div className="words-picker" role="dialog" aria-modal="true" aria-label="Add songs" ref={box}>
      {chords && !review && <ChordBookReview found={chords} have={songs.map((s) => s.title)} onClose={() => setChords(null)} onSave={async (chosen) => {
        try {
          setMessage(await saveChords(chosen, songs, onSong, (q) => window.confirm(q)))
          setQuery('')
        } catch (e) {
          setMessage((e as Error).message)
        }
        setChords(null)
        onChanged()
      }} />}
      {review ? <BookReview found={review} onClose={() => setReview(null)} onSave={(songs) => { setMessage(addBook({ songs, bare: 0 })); setReview(null); setQuery(''); onChanged() }} /> : <>
      <header>
        <label><Icon name="search" size={20} /><input type="search" aria-label="Find a song" placeholder="Title, or a line you remember" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <button type="button" className="words-start" onClick={onClose}>Done</button>
      </header>
      <div className="words-ways">
        <button type="button" aria-pressed={praise} onClick={() => onPraise(!praise)}><Icon name="drum" size={20} />Praise songs<small>{PRAISE.size - waiting.length} of {PRAISE.size} ready</small></button>
        <button type="button" onClick={() => onNew(isTitle ? '' : q)}><Icon name="plus" size={20} />{isTitle ? 'New song' : `Write “${q}”`}</button>
        <label><Icon name="folder" size={20} />Upload songs<input type="file" multiple accept=".txt,.docx,.doc,.pdf" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void read(files) }} /></label>
        {services.map((l) => <button key={l.id} type="button" onClick={() => { onAdd(l.titles); setMessage(`Added the songs of ${l.name}.`) }}><Icon name="list" size={20} />{l.name}</button>)}
      </div>
      {message && <p role="status">{message}</p>}
      <ul aria-label="Songs">
        {found.map((s) => {
          const on = today.includes(s.title)
          return (
            <li key={s.title}>
              <button type="button" aria-pressed={on} aria-label={s.title} onClick={() => (on ? onDrop(s.title) : onAdd([s.title]))}>
                <strong>{s.title}</strong><span>{s.pages[0]?.text}</span><i><Icon name={on ? 'check' : 'plus'} size={18} /></i>
              </button>
            </li>
          )
        })}
        {bare.map((t) => (
          <li key={t}>
            <button type="button" className="bare" aria-label={`Add the words of ${t}`} onClick={() => onFill(t)}><strong>{t}</strong><b><Icon name="plus" size={16} />Add words</b></button>
          </li>
        ))}
      </ul>
      {!found.length && !bare.length && <div className="words-empty"><h2>{q ? `No words for “${q}” yet` : 'No songs yet'}</h2></div>}
      </>}
    </div>
  )
}
