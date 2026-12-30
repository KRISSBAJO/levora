import { useEffect, useMemo, useRef, useState } from 'react'
import type { Setlist, Song } from '@shared/setlist'
import { Icon } from '../components/Icon'
import { addText, findSongs } from '../display/songMatch'
import type { Sheet } from './sheets'

/** Every song with words: tap to put it on today's list. */
export function SheetPicker({ sheets, today, setlists, songs, onAdd, onDrop, onNew, onChanged, onClose }: {
  sheets: Sheet[]; today: string[]; setlists: Setlist[]; songs: Song[]
  onAdd(titles: string[]): void; onDrop(title: string): void; onNew(title: string): void; onChanged(): void; onClose(): void
}) {
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.querySelector('input')?.focus(), [])
  const q = query.trim()
  const found = useMemo(() => {
    if (!q) return sheets
    // By title first, then by any line the operator remembers.
    const byTitle = sheets.filter((s) => s.title.toLowerCase().includes(q.toLowerCase()))
    const byLine = findSongs(sheets.map((s) => ({ title: s.title, pages: s.pages.map((p) => p.text) })), q).map((m) => sheets.find((s) => s.title === m.title)!)
    return [...new Set([...byTitle, ...byLine])]
  }, [sheets, q])
  /** Nothing typed, or a song we have: the next new song is another one. */
  const isTitle = !q || sheets.some((s) => s.title.toLowerCase() === q.toLowerCase())
  const services = setlists.map((l) => ({
    id: l.id, name: l.name, titles: l.items.flatMap((i) => (i.kind === 'song' ? (songs.find((s) => s.id === i.songId)?.title ?? []) : []))
  })).filter((l) => l.titles.length)

  async function read(files: File[]): Promise<void> {
    const bad: string[] = []
    const good: string[] = []
    for (const f of files) {
      try {
        await addText(f)
        good.push(f.name.slice(0, -4).trim())
      } catch (e) {
        bad.push(`${f.name}: ${(e as Error).message}`)
      }
    }
    onChanged()
    if (good.length) onAdd(good)
    setMessage([good.length ? `Added ${good.length} ${good.length === 1 ? 'song' : 'songs'}.` : '', ...bad].filter(Boolean).join(' '))
  }

  return (
    <div className="words-picker" role="dialog" aria-modal="true" aria-label="Add songs" ref={box}>
      <header>
        <label><Icon name="search" size={20} /><input type="search" aria-label="Find a song" placeholder="Title, or a line you remember" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <button type="button" className="words-start" onClick={onClose}>Done</button>
      </header>
      <div className="words-ways">
        <button type="button" onClick={() => onNew(isTitle ? '' : q)}><Icon name="plus" size={20} />{isTitle ? 'New song' : `Write “${q}”`}</button>
        <label><Icon name="folder" size={20} />Text files<input type="file" multiple accept=".txt" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void read(files) }} /></label>
        {services.map((l) => <button key={l.id} type="button" onClick={() => { onAdd(l.titles); setMessage(`Added the songs of ${l.name}.`) }}><Icon name="list" size={20} />{l.name}</button>)}
      </div>
      {message && <p role="status">{message}</p>}
      <ul aria-label="Songs with words">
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
      </ul>
      {!found.length && <div className="words-empty"><h2>{q ? `No words for “${q}” yet` : 'No songs yet'}</h2></div>}
    </div>
  )
}
