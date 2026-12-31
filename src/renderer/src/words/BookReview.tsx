import { useState } from 'react'
import { Icon } from '../components/Icon'
import { MOST_TITLE, previewSheet } from './sheets'
import type { Found } from './wordFile'

/** The songs found in a document, to look over before any is saved. */
export function BookReview({ found, onSave, onClose }: { found: Found[]; onSave(songs: { title: string; text: string }[]): void; onClose(): void }) {
  const [songs, setSongs] = useState(() => found.map((f) => ({ ...f, on: !f.loose, shown: false })))
  const change = (i: number, to: Partial<(typeof songs)[number]>): void => setSongs((all) => all.map((s, j) => (j === i ? { ...s, ...to } : s)))
  const chosen = songs.filter((s) => s.on && s.text.trim())
  const count = songs.filter((s) => s.text.trim()).length
  /** A line of the song above that only looked like a title. */
  const join = (i: number): void => setSongs((all) => all.flatMap((s, j) => (j === i ? [] : j === i - 1 ? [{ ...s, text: `${s.text}\n\n${all[i].title}\n${all[i].text}`.trimEnd() }] : [s])))
  return (
    <div className="words-review">
      <header>
        <h2>{count === 1 ? '1 song found' : `${count} songs found`}</h2>
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="words-start" disabled={!chosen.length || chosen.some((s) => !s.title.trim())} onClick={() => onSave(chosen.map(({ title, text }) => ({ title: title.trim(), text })))}>
          <Icon name="check" size={20} />Save {chosen.length} {chosen.length === 1 ? 'song' : 'songs'}
        </button>
      </header>
      <ul aria-label="Songs found">
        {songs.map((s, i) => {
          const pages = previewSheet(s.text)
          return (
            <li key={i} data-off={!s.on}>
              <input type="checkbox" aria-label={`Save ${s.title}`} checked={s.on} disabled={!s.text.trim()} onChange={(e) => change(i, { on: e.target.checked })} />
              <div>
                <input aria-label={`Title ${i + 1}`} maxLength={MOST_TITLE} value={s.title} onChange={(e) => change(i, { title: e.target.value })} />
                {s.shown ? <textarea aria-label={`Words of ${s.title}`} spellCheck={false} value={s.text} onChange={(e) => change(i, { text: e.target.value })} /> : <p>{pages[0]?.text ?? 'Nothing under this line'}</p>}
              </div>
              <div>
                <small>{pages.length} {pages.length === 1 ? 'slide' : 'slides'}</small>
                <button type="button" aria-expanded={s.shown} onClick={() => change(i, { shown: !s.shown })}>{s.shown ? 'Close' : 'See the words'}</button>
                {i > 0 && <button type="button" title="This is not a title" onClick={() => join(i)}>Join to the song above</button>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
