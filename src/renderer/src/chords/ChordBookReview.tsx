import { useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { badChords } from '@shared/band/harmony'
import { formatDuration, songSeconds } from '@shared/setlist'
import { MAX_TEMPO, MIN_TEMPO } from '@shared/types'
import { Icon } from '../components/Icon'
import { SONG_STYLES, styleMeter, styleOf, type StyleId } from '@shared/band/styles'
import { CHORD_LENGTHS, chordLength, guessTiming, keyOf, songOf, writtenBars, type ChordLine, type ChordSong, type Timing } from './chordBook'
import { factsOf } from './songFacts'
import { freeTitle, hasTune, type Chosen } from './saveChords'
import './chords.css'

interface Entry extends Chosen {
  on: boolean
}

/** The songs found in a chord book: tick the ones the church sings, and look them over. */
export function ChordBookReview({ found, have = [], onSave, onClose }: { found: ChordSong[]; /** Titles saved before, ticked again to be put right. */ have?: string[]; onSave(songs: Chosen[]): void | Promise<void>; onClose(): void }) {
  const [songs, setSongs] = useState<Entry[]>(() => found.map((song) => ({ song: { ...song, title: freeTitle(song.title) }, timing: guessTiming(song), edits: {}, on: found.length === 1 || have.some((t) => t.toLowerCase() === freeTitle(song.title).toLowerCase()) })))
  const [open, setOpen] = useState(0)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'words' | 'band'>('words')
  const [saving, setSaving] = useState(false)
  const change = (i: number, to: Partial<Entry>): void => setSongs((all) => all.map((s, j) => (j === i ? { ...s, ...to } : s)))
  const time = (i: number, to: Partial<Timing>): void => change(i, { timing: { ...songs[i].timing, ...to } })
  const q = query.trim().toLowerCase()
  const shown = songs.flatMap((s, i) => (!q || s.song.title.toLowerCase().includes(q) || s.song.parts.some((p) => p.lines.some((l) => l.text.toLowerCase().includes(q))) ? [i] : []))
  const chosen = songs.filter((s) => s.on)
  const wrong = chosen.filter((s) => !s.song.title.trim() || Object.values(s.edits).some((e) => badChords(e).length))
  const now = songs[open]
  const played = useMemo(() => songOf(now.song, now.timing, '', now.edits), [now])
  const written = useMemo(() => writtenBars(now.song, now.timing), [now])
  const key = keyOf(now.song)
  const sound = (style: StyleId): void => {
    const t = { ...now.timing, style, timeSignature: styleMeter(style), bpm: style === factsOf(now.song.title)?.style ? factsOf(now.song.title)!.bpm : styleOf(style).bpm }
    change(open, { timing: { ...t, perChord: chordLength(now.song, t) }, edits: {} })
  }
  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSave(chosen.map(({ song, timing, edits }) => ({ song: { ...song, title: song.title.trim() }, timing, edits })))
    } finally {
      setSaving(false)
    }
  }
  // Over the whole app, whichever page opened it.
  return createPortal(
    <div className="cb" role="dialog" aria-modal="true" aria-label="Chord book">
      <header>
        <h2>{songs.length === 1 ? '1 song' : `${songs.length} songs`}<small>Tick the ones you sing</small></h2>
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="cb-go" disabled={!chosen.length || wrong.length > 0 || saving} title={wrong.length ? `Check the chords of ${wrong[0].song.title}` : undefined} onClick={() => void save()}>
          <Icon name="check" size={20} />{saving ? 'Saving…' : `Save ${chosen.length} ${chosen.length === 1 ? 'song' : 'songs'}`}
        </button>
      </header>
      <div className="cb-body">
        <nav>
          <label><Icon name="search" size={18} /><input type="search" aria-label="Find in the book" placeholder="Title or a line" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <ul aria-label="Songs in the book">
            {shown.map((i) => {
              const s = songs[i]
              return (
                <li key={i} data-open={i === open}>
                  <input type="checkbox" aria-label={`Add ${s.song.title}`} checked={s.on} onChange={(e) => { change(i, { on: e.target.checked }); setOpen(i) }} />
                  <button type="button" aria-current={i === open} onClick={() => setOpen(i)}>{s.song.title}</button>
                </li>
              )
            })}
          </ul>
          {!shown.length && <p>No song in this book matches.</p>}
        </nav>
        <section aria-label={now.song.title}>
          <div className="cb-top">
            <input aria-label="Song title" maxLength={90} value={now.song.title} onChange={(e) => change(open, { song: { ...now.song, title: e.target.value } })} />
            <div role="group" aria-label="Show">
              <button type="button" aria-pressed={view === 'words'} onClick={() => setView('words')}>Words</button>
              <button type="button" aria-pressed={view === 'band'} onClick={() => setView('band')}>Bars for the band</button>
            </div>
          </div>
          <div className="cb-facts">
            {key && <b title={now.song.capo ? `Written with a capo on fret ${now.song.capo}; the band plays it as it sounds` : undefined}>{key}{now.song.capo ? <small>capo {now.song.capo}</small> : null}</b>}
            <label><input type="number" aria-label="Tempo" min={MIN_TEMPO} max={MAX_TEMPO} value={now.timing.bpm || ''} onChange={(e) => time(open, { bpm: Number(e.target.value) })} onBlur={() => time(open, { bpm: Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(now.timing.bpm) || 72)) })} />BPM</label>
            <label><select aria-label="Sound" value={now.timing.style} onChange={(e) => sound(e.target.value as StyleId)}>{SONG_STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label>{now.timing.timeSignature}</label>
            <div role="group" aria-label="Length of each chord">
              <span>Each chord lasts</span>
              {CHORD_LENGTHS.map((n) => <button key={n} type="button" aria-label={`${n} ${n === 2 ? 'bars' : 'bar'} a chord`} aria-pressed={now.timing.perChord === n} onClick={() => change(open, { timing: { ...now.timing, perChord: n }, edits: {} })}>{{ 0.25: '¼', 0.5: '½', 1: '1', 2: '2' }[n]}</button>)}
              <span>bar</span>
            </div>
            {now.timing.bpm >= MIN_TEMPO && <small>{formatDuration(songSeconds(played))}</small>}
          </div>
          {hasTune(now.song.title) && <p className="cb-tune">Levora already has this song in its own library. That one is ready to play; this copy has only the chords of your book.</p>}
          <div className="cb-song">
            {now.song.parts.map((p, i) => (
              <div key={i} data-part={p.name}>
                <h3>{p.name}{p.repeats > 1 && <small>×{p.repeats}</small>}</h3>
                {view === 'words' ? p.lines.map((l, n) => <Line key={n} line={l} />) : (
                  <Bars name={`${p.name}, part ${i + 1}`} value={now.edits[i] ?? written[i]} onChange={(v) => change(open, { edits: { ...now.edits, [i]: v } })} />
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>,
    document.body
  )
}

function Line({ line }: { line: ChordLine }) {
  if (!line.text) return <p className="cb-line">{line.chords.map((c, i) => <span key={i}><b>{c.name}</b>{'  '}</span>)}</p>
  const cuts = line.chords
  return (
    <p className="cb-line" data-bare={!cuts.length}>
      {cuts[0]?.at !== 0 && <span>{line.text.slice(0, cuts[0]?.at)}</span>}
      {cuts.map((c, i) => <span key={i} style={{ '--w': `${c.name.length * 0.55 + 0.3}em` } as CSSProperties}><b>{c.name}</b>{line.text.slice(c.at, cuts[i + 1]?.at) || ' '}</span>)}
    </p>
  )
}

function Bars({ name, value, onChange }: { name: string; value: string; onChange(v: string): void }) {
  const bad = badChords(value)
  return (
    <>
      <div className="cb-bars" aria-hidden="true">{value.split('|').map((b) => b.trim()).filter(Boolean).map((b, i) => <i key={i}>{b}</i>)}</div>
      <input aria-label={`Bars of ${name}`} aria-invalid={bad.length > 0} spellCheck={false} maxLength={400} placeholder="No chords: the drums play alone. G | D | Em C" value={value} onChange={(e) => onChange(e.target.value)} />
      {bad.length > 0 && <small role="alert">Not a chord: {bad.slice(0, 3).join(', ')}</small>}
    </>
  )
}
