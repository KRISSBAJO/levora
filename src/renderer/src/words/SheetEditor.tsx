import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import type { Look } from '../display/looks'
import { Slide } from '../display/Slide'
import { MOST_TITLE, previewSheet, removeSheet, saveSheet, sheetText, type Sheet } from './sheets'

/** Paste a song on the left, see its slides on the right. */
export function SheetEditor({ sheet, title: was, look, onSaved, onRemoved, onClose }: {
  sheet: Sheet | null; title: string; look: Look
  onSaved(title: string): void; onRemoved(): void; onClose(): void
}) {
  const start = useMemo(() => (sheet ? sheetText(sheet) : ''), [sheet])
  const [title, setTitle] = useState(was)
  const [text, setText] = useState(start)
  const [error, setError] = useState('')
  const pages = useMemo(() => previewSheet(text), [text])
  const changed = text !== start || title !== was
  const own = !!sheet?.own
  function save(): void {
    try {
      saveSheet(title, text, own ? was : '')
      onSaved(title.trim().slice(0, MOST_TITLE))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <div className="words-editor">
      <header>
        <button type="button" onClick={() => { if (!changed || window.confirm('Leave without saving this song?')) onClose() }}><Icon name="chevron" size={20} />Back</button>
        <input aria-label="Song title" placeholder="Song title" maxLength={MOST_TITLE} value={title} onChange={(e) => setTitle(e.target.value)} />
        {own && <button type="button" onClick={() => { if (window.confirm(`Delete the words of ${was}?`)) { removeSheet(was); onRemoved() } }}>Delete</button>}
        <button type="button" className="words-start" disabled={!changed} onClick={save}><Icon name="check" size={20} />Save</button>
      </header>
      {error && <p role="alert">{error}</p>}
      <div>
        <textarea aria-label="Words" spellCheck={false} placeholder={'[Verse 1]\nPaste or type the words here\n\n[Chorus]\nTwo lines make a slide\nAn empty line starts a new one\n\n[Verse 2]\n…\n\n[Chorus]\n\n(A part named again is sung again)'} value={text} onChange={(e) => { setText(e.target.value); setError('') }} />
        <ol aria-label="Slides">
          {pages.map((p, i) => <li key={i}><div className="screen-mini"><Slide data={{ text: p.text, blank: false, look: { ...look, theme: 'Midnight', logo: '', church: '' } }} /></div><small>{i + 1}{p.part && ` · ${p.part}`}</small></li>)}
        </ol>
      </div>
    </div>
  )
}
