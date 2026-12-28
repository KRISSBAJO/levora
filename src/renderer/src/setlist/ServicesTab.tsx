import type { After } from '@shared/band/flow'
import { AFTER_WORDS } from '../live/SongFlow'
import { useState, type CSSProperties } from 'react'
import { Icon } from '../components/Icon'
import { cover, covers, todayISO as today, when } from './covers'
import {
  SETLIST_FILE_EXTENSION,
  createSetlist,
  formatDuration,
  packSetlist,
  setlistFromTemplate,
  songItem,
  songSeconds,
  spontaneousItem,
  templateFromSetlist,
  unpackSetlist,
  type Setlist,
  type SetlistItem,
  type Song
} from '@shared/setlist'
import { MAX_TEMPO, MIN_TEMPO, TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import type { Feel } from '@shared/groove'
import { bridge } from '../bridge'
import { errorMessage as ipcMessage } from '../ipcError'
import { useLibrary } from './LibraryContext'
import { Hero, ReorderList, moveItem, useAutosave } from './ui'

/** Seconds a slot takes (spontaneous worship counts as unknown). */
export function itemSeconds(item: SetlistItem, songs: Map<string, Song>): number {
  const song = songs.get(item.songId)
  return item.kind === 'song' && song ? songSeconds(song, item.bpm ?? song.bpm) : 0
}

export function ServicesTab({
  selected,
  onSelect,
  onPlay,
  onSongs
}: {
  selected: string
  onSelect(id: string): void
  onPlay(setlistId: string, index: number): void
  onSongs(songId?: string): void
}) {
  const lib = useLibrary()
  const [choosing, setChoosing] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const list = [...lib.setlists].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.name.localeCompare(b.name))
  const setlist = lib.setlists.find((s) => s.id === selected) ?? null

  const create = async (templateId: string): Promise<void> => {
    const t = lib.templates.find((x) => x.id === templateId)
    const name = t ? `${t.name} ${today()}` : 'New service'
    const s = await lib.save('setlist', t ? setlistFromTemplate(t, '', name, today()) : createSetlist('', name, today()))
    setChoosing(false)
    onSelect(s.id)
  }

  const importFile = async (): Promise<void> => {
    setNotice(null)
    try {
      const file = await bridge.openTextFile({ extension: SETLIST_FILE_EXTENSION, filterName: 'Levora setlist' })
      if (!file) return
      // Fresh ids for everything, so an import never overwrites what is already here.
      const { setlist: s, songs } = unpackSetlist(file.text, () => crypto.randomUUID())
      for (const song of songs) await lib.save('song', song)
      const saved = await lib.save('setlist', s)
      onSelect(saved.id)
      setNotice({ tone: 'ok', text: `Imported "${saved.name}" with ${songs.length} song${songs.length === 1 ? '' : 's'}.` })
    } catch (e) {
      setNotice({ tone: 'error', text: ipcMessage(e) })
    }
  }

  return (
    <div className="sl-stack">
      {notice && <p className="sl-notice" data-tone={notice.tone} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
      {setlist ? (
        <ServiceEditor key={setlist.id} setlist={setlist} art={cover(setlist.id)} onBack={() => onSelect('')} onPlay={onPlay} onSongs={onSongs} onDeleted={() => onSelect('')} onNotice={setNotice} />
      ) : choosing ? (
        <div role="dialog" aria-label="Start a service from" className="sl-stack">
          <div className="sl-bar">
            <button type="button" className="sl-icon" aria-label="Back to services" onClick={() => setChoosing(false)}><Icon name="chevron" size={22} /></button>
            <h2>Start from</h2>
          </div>
          <ul className="sl-cards">
            <li><button type="button" data-new onClick={() => void create('')}><Icon name="plus" size={34} /><span><strong>Blank service</strong></span></button></li>
            {lib.templates.map((t) => (
              <li key={t.id}>
                <button type="button" style={cover(t.id)} onClick={() => void create(t.id)}>
                  <span><strong>{t.name}</strong><small>{t.slots.length} slots</small></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <ul className="sl-cards" aria-label="Services">
            <li><button type="button" data-new onClick={() => setChoosing(true)}><Icon name="plus" size={34} /><span><strong>New service</strong></span></button></li>
            {list.map((s) => (
              <li key={s.id}>
                <button type="button" style={cover(s.id)} data-stage={lib.stageSetlist?.id === s.id || undefined} onClick={() => onSelect(s.id)}>
                  {lib.stageSetlist?.id === s.id && <em>On stage</em>}
                  <span><strong>{s.name}</strong><small>{[when(s.date), `${s.items.length} item${s.items.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</small></span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="sl-quiet" onClick={() => void importFile()}><Icon name="folder" size={18} />Import a service</button>
        </>
      )}
    </div>
  )
}

function ServiceEditor({
  setlist,
  onPlay,
  onSongs,
  onDeleted,
  onNotice,
  art,
  onBack
}: {
  setlist: Setlist
  art: CSSProperties
  onBack(): void
  onPlay(id: string, index: number): void
  onSongs(songId?: string): void
  onDeleted(): void
  onNotice(n: { tone: 'ok' | 'error'; text: string } | null): void
}) {
  const lib = useLibrary()
  const [draft, change, saving] = useAutosave<Setlist>(setlist, (s) => lib.save('setlist', s))
  const [confirmDelete, setConfirmDelete] = useState(false)
  if (!draft) return null
  const songs = new Map(lib.songs.map((s) => [s.id, s]))
  const sortedSongs = [...lib.songs].sort((a, b) => a.title.localeCompare(b.title))
  const set = (patch: Partial<Setlist>): void => change((d) => ({ ...d, ...patch }))
  const setItem = (i: number, patch: Partial<SetlistItem>): void =>
    change((d) => ({ ...d, items: d.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) }))
  const total = draft.items.reduce((n, i) => n + itemSeconds(i, songs), 0)
  const open = draft.items.filter((i) => i.kind === 'song' && !songs.has(i.songId)).length
  const onStage = lib.stageSetlist?.id === draft.id

  const exportFile = async (): Promise<void> => {
    onNotice(null)
    try {
      const result = await bridge.saveTextFile({
        defaultName: draft.name,
        extension: SETLIST_FILE_EXTENSION,
        filterName: 'Levora setlist',
        content: packSetlist(draft, lib.songs)
      })
      if (result.saved) onNotice({ tone: 'ok', text: `Exported to ${result.path}` })
    } catch (e) {
      onNotice({ tone: 'error', text: ipcMessage(e) })
    }
  }

  const saveTemplate = async (): Promise<void> => {
    const t = await lib.save('template', templateFromSetlist(draft, lib.songs, '', `${draft.name} (template)`))
    onNotice({ tone: 'ok', text: `Saved as template "${t.name}".` })
  }

  const pictures = covers(draft.items.map((i) => i.songId || i.id))
  return (
    <section aria-label={`Service: ${draft.name}`} className="sl-stack">
      <Hero art={art} back="All services" onBack={onBack} name={draft.name} label="Service name" saving={saving} onName={(name) => set({ name })}>
        <button type="button" className="sl-go" disabled={draft.items.length === 0} onClick={() => onPlay(draft.id, onStage ? lib.stageIndex : 0)}>
          <Icon name="play" size={20} className="fill-current" />{onStage ? 'Open on stage' : 'Load on stage'}
        </button>
        <input type="date" aria-label="Service date" value={draft.date} onChange={(e) => set({ date: e.target.value })} />
        <span className="sl-fact">{formatDuration(total)}{draft.items.some((i) => i.kind === 'spontaneous') ? ' +' : ''}</span>
        {open > 0 && <span className="sl-fact" data-warn>{open} slot{open === 1 ? '' : 's'} still to fill</span>}
      </Hero>

      {draft.items.length > 0 && (
        <ReorderList
          items={draft.items}
          keyOf={(i) => i.id}
          label="Order of service"
          itemLabel={(it, i) => `${i + 1}. ${songs.get(it.songId)?.title ?? it.label ?? 'item'}`}
          onMove={(from, to) => change((d) => ({ ...d, items: moveItem(d.items, from, to) }))}
        >
          {(it, i) => {
            const song = songs.get(it.songId)
            const n = i + 1
            const free = it.kind === 'spontaneous'
            return (
              <div className="sl-row" data-now={(onStage && lib.stageIndex === i) || undefined}>
                <i className="sl-thumb" style={song || free ? pictures[i] : undefined} data-empty={!(song || free) || undefined}>{free ? <Icon name="hands" size={24} /> : n}</i>
                <div className="sl-name">
                  {free ? (
                    <input aria-label={`Item ${n} label`} value={it.label} onChange={(e) => setItem(i, { label: e.target.value })} />
                  ) : (
                    <select aria-label={`Item ${n} song`} value={song ? it.songId : ''} data-empty={!song || undefined} onChange={(e) => setItem(i, { songId: e.target.value })}>
                      <option value="">{it.label ? `${it.label}: choose a song` : 'Choose a song'}</option>
                      {sortedSongs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                    </select>
                  )}
                  {free ? (
                    <small>
                      <select aria-label={`Item ${n} feel`} value={it.feel} onChange={(e) => setItem(i, { feel: e.target.value as Feel })}>
                        <option value="worship">Worship</option>
                        <option value="praise">Praise</option>
                      </select>
                      <select aria-label={`Item ${n} time signature`} value={it.timeSignature} onChange={(e) => setItem(i, { timeSignature: e.target.value as TimeSignature })}>
                        {TIME_SIGNATURES.map((t) => <option key={t}>{t}</option>)}
                      </select>
                    </small>
                  ) : song && <small>{[it.label, song.key, song.timeSignature, formatDuration(itemSeconds(it, songs))].filter(Boolean).join(' · ')}</small>}
                </div>
                {(song || free) && (
                  <label className="sl-bpm">
                    <input
                      type="number"
                      aria-label={`Item ${n} tempo`}
                      title="Tempo for this service"
                      placeholder={song ? String(song.bpm) : 'BPM'}
                      min={MIN_TEMPO}
                      max={MAX_TEMPO}
                      value={it.bpm ?? (free ? 66 : '')}
                      onChange={(e) => setItem(i, { bpm: e.target.value ? Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(Number(e.target.value)) || 66)) : free ? 66 : null })}
                    />
                    BPM
                  </label>
                )}
                {i < draft.items.length - 1 && (
                  <select className="sl-after" aria-label={`After item ${n}`} title={AFTER_WORDS[it.after ?? 'stop'].hint} value={it.after ?? 'stop'}
                    onChange={(e) => setItem(i, { after: e.target.value as After })}>
                    <option value="stop">Then stop</option>
                    <option value="pad">Then hold a pad</option>
                    <option value="straight">Then straight on</option>
                  </select>
                )}
                {song && <button type="button" className="sl-icon" aria-label={`Edit ${song.title}`} title="Edit the song" onClick={() => onSongs(song.id)}><Icon name="sliders" size={19} /></button>}
                <button type="button" className="sl-icon" data-danger aria-label={`Remove item ${n}`} title="Remove" onClick={() => change((d) => ({ ...d, items: d.items.filter((_, j) => j !== i) }))}><Icon name="close" size={19} /></button>
              </div>
            )
          }}
        </ReorderList>
      )}

      <div className="sl-add">
        <button type="button" onClick={() => change((d) => ({ ...d, items: [...d.items, songItem('')] }))}><Icon name="plus" size={22} />Song</button>
        <button type="button" onClick={() => change((d) => ({ ...d, items: [...d.items, spontaneousItem()] }))}><Icon name="hands" size={22} />Spontaneous worship</button>
        {lib.songs.length === 0 && <button type="button" onClick={() => onSongs()}><Icon name="wave" size={22} />Add songs first</button>}
      </div>

      <details className="sl-more" open={draft.notes ? true : undefined}>
        <summary><Icon name="gear" size={19} />Notes and more</summary>
        <textarea aria-label="Service notes" placeholder="Notes" rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        <div className="sl-foot">
          <button type="button" onClick={() => void saveTemplate()}>Save as template</button>
          <button type="button" onClick={() => void lib.save('setlist', { ...draft, id: '', name: `${draft.name} (copy)` }).then(() => onNotice({ tone: 'ok', text: 'Duplicated.' }))}>Duplicate</button>
          <button type="button" onClick={() => void exportFile()}>Export</button>
          {confirmDelete ? (
            <span>
              Its songs stay in the library.
              <button type="button" data-danger onClick={() => void lib.remove('setlist', draft.id).then(() => {
                if (onStage) lib.setStage('')
                onDeleted()
              })}>Delete service</button>
              <button type="button" onClick={() => setConfirmDelete(false)}>Keep</button>
            </span>
          ) : <button type="button" data-danger onClick={() => setConfirmDelete(true)}>Delete</button>}
        </div>
      </details>
    </section>
  )
}
