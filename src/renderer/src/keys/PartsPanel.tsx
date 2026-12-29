import { useState } from 'react'
import type { HandPart } from '@shared/band/handPart'
import { secondsIn, type DeskState, type PartDesk } from '../audio/partDesk'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { Cover } from './SoundShelf'

const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** The notes of a part, drawn small. */
export function Roll({ part }: { part: HandPart }) {
  // In the order they were played, wherever in the song that was.
  const bars = new Map<string, number>()
  const at = part.notes.map((n) => {
    const k = `${n.section}/${n.visit}/${n.bar}`
    if (!bars.has(k)) bars.set(k, part.withBand ? bars.size : n.bar - 1)
    return bars.get(k)! * part.perBar + n.beat
  })
  const all = Math.max(...at, 1) + 1
  const lows = part.notes.map((n) => n.midi)
  const [lo, hi] = [Math.min(...lows), Math.max(...lows)]
  // A long part has more notes than can be seen at this size.
  const every = Math.ceil(part.notes.length / 500)
  return (
    <svg className="ks-roll" viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true">
      {part.notes.map((n, i) => (i % every ? null : <rect key={i} x={(at[i] / all) * 300} y={38 - ((n.midi - lo) / Math.max(12, hi - lo)) * 34} width={Math.max(1.6, (Math.min(n.length, part.perBar) / all) * 300)} height="3" rx="1" opacity={0.45 + n.velocity * 0.55} />))}
    </svg>
  )
}

interface Props {
  desk: PartDesk
  state: DeskState
  song: string
  /** The newest take, to look at first. */
  fresh: string | null
  onRecord(withBand: boolean): void
  onClose(): void
}

/** What has been recorded: hear it, and give it to the band. */
export function PartsPanel({ desk, state, song, fresh, onRecord, onClose }: Props) {
  const [sure, setSure] = useState<string | null>(null)
  const here = song || 'Free play'
  return (
    <section className="ks-shelf ks-parts" aria-label="Your parts" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <header>
        <button type="button" className="ks-rec" onClick={() => onRecord(true)} title={`The band counts in and plays ${here}. Its own keys rest.`}><i />Record with the band</button>
        <button type="button" className="ks-soft" onClick={() => onRecord(false)} title="Starts with your first note"><i />On my own</button>
        <button type="button" className="ks-soft ks-done" onClick={onClose}>Done</button>
      </header>
      {desk.unsaved && <p className="ks-warn" role="alert">The last change could not be saved. It will be lost when Levora closes.</p>}
      <ul>
        {state.parts.map((p) => {
          const on = state.hearing === p.id
          const title = p.song || 'Free play'
          // Played with a song, it can only be heard back in that song.
          const away = p.withBand && p.song !== song
          return (
            <li key={p.id} data-fresh={p.id === fresh} data-given={p.given}>
              <button type="button" className="ks-hear" disabled={away} aria-label={on ? `Stop ${p.name}` : `Hear ${p.name}`} title={away ? `Put ${title} on the stage to hear this` : undefined} onClick={() => { if (on) desk.hush(); else void desk.hear(p.id) }}><Icon name={on ? 'stop' : 'play'} size={20} /></button>
              <span className="ks-thumb"><Cover scene={p.scenes[0]} /></span>
              <div>
                <input aria-label="Name of this part" defaultValue={p.name} maxLength={40} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.name) desk.change(p.id, { name: v }); else e.target.value = p.name }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
                <small>{p.withBand || p.given ? title : 'On my own'} · {time(secondsIn(p))}</small>
              </div>
              <Roll part={p} />
              <button type="button" className="ks-give" role="switch" aria-checked={p.given} aria-label={`The band plays ${p.name}`} disabled={away && !p.given}
                title={p.given ? `Played whenever the band plays ${title}` : away ? `Put ${title} on the stage first` : p.withBand ? `Plays in ${here}, in place of the band’s own keys` : `Goes round and round in ${here}, in place of the band’s own keys`}
                onClick={() => desk.give(p.id, !p.given)}><BandIcon name="chords" size={17} />{p.given ? 'Band has it' : 'Give to band'}</button>
              <button type="button" className="ks-bin" data-sure={sure === p.id} aria-label={sure === p.id ? `Yes, delete ${p.name}` : `Delete ${p.name}`} onBlur={() => setSure(null)} onClick={() => { if (sure === p.id) desk.remove(p.id); else setSure(p.id) }}>{sure === p.id ? 'Delete?' : '×'}</button>
            </li>
          )
        })}
      </ul>
      {state.ready && !state.parts.length && <div className="ks-none"><Icon name="keys" size={44} /><strong>Record your part</strong><span>Play it once. Hear it back. Then let the band play it.</span></div>}
    </section>
  )
}
