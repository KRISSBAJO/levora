import type { After } from '@shared/band/flow'
import { AFTER_WORDS } from '../live/SongFlow'
import { useState } from 'react'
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
import { Empty, Field, ReorderList, buttonClass, inputClass, moveItem, primaryClass, smallInput, useAutosave } from './ui'

const today = (): string => new Date().toISOString().slice(0, 10)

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
    <div className="grid min-h-0 gap-4 lg:grid-cols-[18rem_1fr]">
      <aside className="flex min-h-0 flex-col gap-3">
        <div className="flex gap-2">
          <button type="button" className={`${primaryClass} flex-1`} aria-expanded={choosing} onClick={() => setChoosing((c) => !c)}>
            + New service
          </button>
          <button type="button" className={buttonClass} onClick={() => void importFile()}>
            Import
          </button>
        </div>
        {choosing && (
          <div role="dialog" aria-label="Start a service from" className="rounded-2xl border border-accent/50 bg-surface p-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Start from</p>
            <ul className="mt-2 flex flex-col gap-1">
              <li>
                <button type="button" onClick={() => void create('')} className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-raised">
                  <span className="font-semibold">Blank service</span>
                </button>
              </li>
              {lib.templates.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => void create(t.id)} className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-raised">
                    <span className="font-semibold">{t.name}</span>
                    <span className="block text-xs text-muted">{t.slots.length} slots</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {notice && (
          <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${notice.tone === 'error' ? 'text-danger' : 'text-ok'}`}>
            {notice.text}
          </p>
        )}
        {list.length === 0 ? (
          <Empty title="No services yet">Start one from a template, then put songs in each slot.</Empty>
        ) : (
          <ul aria-label="Services" className="flex flex-col gap-1 overflow-y-auto">
            {list.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={s.id === selected ? 'true' : undefined}
                  onClick={() => onSelect(s.id)}
                  className={`w-full rounded-xl px-3 py-2 text-left ${s.id === selected ? 'bg-accent-soft text-accent' : 'hover:bg-raised'}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold">{s.name}</span>
                    {lib.stageSetlist?.id === s.id && <span className="rounded-full bg-ok/15 px-2 text-[11px] font-semibold text-ok">On stage</span>}
                  </div>
                  <div className="text-xs text-muted">
                    {s.date || 'No date'} · {s.items.length} item{s.items.length === 1 ? '' : 's'}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      {setlist ? (
        <ServiceEditor key={setlist.id} setlist={setlist} onPlay={onPlay} onSongs={onSongs} onDeleted={() => onSelect('')} onNotice={setNotice} />
      ) : (
        <Empty title={list.length ? 'Choose a service to plan it.' : 'Your services appear here.'} />
      )}
    </div>
  )
}

function ServiceEditor({
  setlist,
  onPlay,
  onSongs,
  onDeleted,
  onNotice
}: {
  setlist: Setlist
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

  return (
    <section aria-label={`Service: ${draft.name}`} className="flex min-w-0 flex-col gap-5 rounded-3xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start gap-3">
        <input
          aria-label="Service name"
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
          className="h-12 min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-2 text-2xl font-semibold hover:border-line focus:border-accent"
        />
        <span className="self-center text-xs text-muted" aria-live="polite">
          {saving ? 'Saving…' : 'Saved'}
        </span>
        <button type="button" className={primaryClass} disabled={draft.items.length === 0} onClick={() => onPlay(draft.id, onStage ? lib.stageIndex : 0)}>
          {onStage ? 'Open on stage' : 'Load on stage'}
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <Field label="Date">
          <input type="date" aria-label="Service date" value={draft.date} onChange={(e) => set({ date: e.target.value })} className={inputClass} />
        </Field>
        <div className="pb-2 text-sm text-muted tabular-nums">
          {draft.items.length} item{draft.items.length === 1 ? '' : 's'} · about {formatDuration(total)} of songs
          {draft.items.some((i) => i.kind === 'spontaneous') ? ' + spontaneous worship' : ''}
          {open ? ` · ${open} slot${open === 1 ? '' : 's'} still to fill` : ''}
        </div>
      </div>

      {draft.items.length === 0 ? (
        <Empty title="This service is empty.">Add songs and spontaneous worship below, then drag them into order.</Empty>
      ) : (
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
            return (
              <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
                <span className={`text-center font-semibold tabular-nums ${onStage && lib.stageIndex === i ? 'text-ok' : 'text-muted'}`}>{n}</span>
                {it.kind === 'song' ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <select
                      aria-label={`Item ${n} song`}
                      value={song ? it.songId : ''}
                      onChange={(e) => setItem(i, { songId: e.target.value })}
                      className={`${smallInput} min-w-0 flex-1 font-semibold ${song ? '' : 'border-dashed text-muted'}`}
                    >
                      <option value="">{it.label ? `${it.label}: choose a song` : 'Choose a song'}</option>
                      {sortedSongs.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} · {s.bpm} BPM · {s.timeSignature}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      aria-label={`Item ${n} tempo`}
                      title="Tempo for this service (empty: the song's tempo)"
                      placeholder={song ? String(song.bpm) : 'BPM'}
                      min={MIN_TEMPO}
                      max={MAX_TEMPO}
                      value={it.bpm ?? ''}
                      onChange={(e) =>
                        setItem(i, { bpm: e.target.value ? Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(Number(e.target.value)))) : null })
                      }
                      className={`${smallInput} w-20 shrink-0 tabular-nums`}
                    />
                  </div>
                ) : (
                  <div className="flex min-w-0 items-center gap-2">
                    <input
                      aria-label={`Item ${n} label`}
                      value={it.label}
                      onChange={(e) => setItem(i, { label: e.target.value })}
                      className={`${smallInput} min-w-0 flex-1 font-semibold`}
                    />
                    <select aria-label={`Item ${n} feel`} value={it.feel} onChange={(e) => setItem(i, { feel: e.target.value as Feel })} className={`${smallInput} shrink-0`}>
                      <option value="worship">Worship</option>
                      <option value="praise">Praise</option>
                    </select>
                    <select
                      aria-label={`Item ${n} time signature`}
                      value={it.timeSignature}
                      onChange={(e) => setItem(i, { timeSignature: e.target.value as TimeSignature })}
                      className={`${smallInput} shrink-0`}
                    >
                      {TIME_SIGNATURES.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      aria-label={`Item ${n} tempo`}
                      min={MIN_TEMPO}
                      max={MAX_TEMPO}
                      value={it.bpm ?? 66}
                      onChange={(e) => setItem(i, { bpm: Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(Number(e.target.value)) || 66)) })}
                      className={`${smallInput} w-20 shrink-0 tabular-nums`}
                    />
                  </div>
                )}
                <div className="col-start-2 flex min-w-0 items-center gap-3 text-xs text-muted">
                  <span className="truncate">
                    {it.kind === 'spontaneous'
                      ? 'Spontaneous worship · loops until you move on'
                      : [it.label, song ? formatDuration(itemSeconds(it, songs)) : 'No song yet'].filter(Boolean).join(' · ')}
                  </span>
                  {i < draft.items.length - 1 && (
                    <select aria-label={`After item ${n}`} title={AFTER_WORDS[it.after ?? 'stop'].hint} value={it.after ?? 'stop'}
                      onChange={(e) => setItem(i, { after: e.target.value as After })} className={`${smallInput} ml-auto shrink-0`}>
                      <option value="stop">Then stop</option>
                      <option value="pad">Then hold a pad</option>
                      <option value="straight">Then straight on</option>
                    </select>
                  )}
                  {song && (
                    <button type="button" className={`${i < draft.items.length - 1 ? '' : 'ml-auto'} shrink-0 rounded-lg px-2 py-0.5 hover:bg-raised hover:text-text`} onClick={() => onSongs(song.id)}>
                      Arrangement
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove item ${n}`}
                    onClick={() => change((d) => ({ ...d, items: d.items.filter((_, j) => j !== i) }))}
                    className={`${song || i < draft.items.length - 1 ? '' : 'ml-auto'} shrink-0 rounded-lg px-2 py-0.5 hover:bg-raised hover:text-danger`}
                  >
                    Remove
                  </button>
                </div>
              </div>
            )
          }}
        </ReorderList>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} onClick={() => change((d) => ({ ...d, items: [...d.items, songItem('')] }))}>
          + Song
        </button>
        <button type="button" className={buttonClass} onClick={() => change((d) => ({ ...d, items: [...d.items, spontaneousItem()] }))}>
          + Spontaneous worship
        </button>
        {lib.songs.length === 0 && (
          <button type="button" className={buttonClass} onClick={() => onSongs()}>
            Add songs to the library first
          </button>
        )}
      </div>

      <Field label="Notes">
        <textarea
          aria-label="Service notes"
          rows={2}
          value={draft.notes}
          onChange={(e) => set({ notes: e.target.value })}
          className="w-full resize-y rounded-xl border border-line bg-raised px-3 py-2 text-sm"
        />
      </Field>

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button type="button" className={buttonClass} onClick={() => void exportFile()}>
          Export
        </button>
        <button type="button" className={buttonClass} onClick={() => void saveTemplate()}>
          Save as template
        </button>
        <button
          type="button"
          className={buttonClass}
          onClick={() => void lib.save('setlist', { ...draft, id: '', name: `${draft.name} (copy)` }).then(() => onNotice({ tone: 'ok', text: 'Duplicated.' }))}
        >
          Duplicate
        </button>
        {confirmDelete ? (
          <span className="flex items-center gap-2 text-sm">
            Delete this service? Its songs stay in the library.
            <button
              type="button"
              className={`${buttonClass} border-danger text-danger`}
              onClick={() =>
                void lib.remove('setlist', draft.id).then(() => {
                  if (onStage) lib.setStage('')
                  onDeleted()
                })
              }
            >
              Delete service
            </button>
            <button type="button" className={buttonClass} onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className={`${buttonClass} ml-auto`} onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
      </div>
    </section>
  )
}
