import { useState } from 'react'
import { transposeLine } from '@shared/band/harmony'
import { Icon } from '../components/Icon'
import { BandIcon } from '../band/BandIcon'

const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
/** Four turns that carry most church songs, in C. */
const TURNS = [
  { name: 'Anthem', line: 'C | G | Am | F' },
  { name: 'Praise', line: 'C | F | G | F' },
  { name: 'Tender', line: 'Am | F | C | G' },
  { name: 'Hymn', line: 'C | F | C | G' }
]
const moved = (line: string, by: number, key: string): string => (by % 12 ? transposeLine(line, by, key) : line)

/** Chords for the band when the song has none of its own: a key and a turn, both one tap. */
export function ChordPick({ sounding, now, shift, disabled, onPick, onWrite }: {
  /** The chords the band has now, as they are heard. */
  sounding: string[]
  now: string | null
  /** How far the band is moved up from what is written. */
  shift: number
  disabled: boolean
  onPick(line: string): void
  onWrite(): void
}) {
  const [open, setOpen] = useState(false)
  const heard = sounding.join(' | ')
  const found = TURNS.flatMap((t) => KEYS.map((_, i) => ({ t, i }))).find(({ t, i }) => moved(t.line, i, KEYS[i]) === heard)
  const [key, setKey] = useState<number | null>(null)
  const k = key ?? found?.i ?? 7
  const pick = (line: string, i: number): void => onPick(moved(line, (i - shift + 120) % 12, KEYS[(i - shift + 120) % 12]))
  return <div className="cp">
    <button className="cp-open" aria-expanded={open} data-empty={!sounding.length} disabled={disabled} onClick={() => setOpen(!open)}>
      <BandIcon name="chords" size={18} />{sounding.length ? sounding.slice(0, 4).map((c, i) => <b key={i} data-now={c === now}>{c}</b>) : 'Give the band chords'}
    </button>
    {open && <section aria-label="Chords for the band">
      <header><h3>Which key?</h3><button aria-label="Close chords" onClick={() => setOpen(false)}><Icon name="close" size={18} /></button></header>
      <div className="cp-keys" role="group" aria-label="Key">{KEYS.map((n, i) => <button key={n} aria-pressed={i === k} onClick={() => { setKey(i); if (found) pick(found.t.line, i) }}>{n}</button>)}</div>
      <div className="cp-turns" role="group" aria-label="Chords">{TURNS.map((t) => { const line = moved(t.line, k, KEYS[k]); return <button key={t.name} aria-pressed={line === heard} onClick={() => { setKey(k); pick(t.line, k) }}><strong>{t.name}</strong><span>{line.split(' | ').map((c, i) => <i key={i}>{c}</i>)}</span></button> })}</div>
      <button className="cp-write" onClick={onWrite}>Write my own</button>
    </section>}
  </div>
}
