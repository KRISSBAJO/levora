import { detectKey } from '@shared/band/coordination'
import { badChords, keyDistance, parseChordLine, transposeKey, transposeLine } from '@shared/band/harmony'
import { useState } from 'react'
import {
  MAX_SECTION_BARS,
  SECTION_NAMES,
  TRANSITIONS,
  TRANSITION_LABEL,
  createSong,
  formatDuration,
  localId,
  newSection,
  songBars,
  songSeconds,
  type Song,
  type SongSection
} from '@shared/setlist'
import { MAX_TEMPO, MIN_TEMPO, TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import type { Feel } from '@shared/groove'
import { useGrooves } from '../audio/PerformanceContext'
import { builtInGrooveId } from '@shared/builtinGrooves'
import { useLibrary } from './LibraryContext'
import { exampleSongs } from './examples'
import { Empty, Field, ReorderList, buttonClass, inputClass, moveItem, primaryClass, smallInput, useAutosave } from './ui'

/** Song library: every song with its tempo, meter, grooves and arrangement. */
export function SongsTab({ selected, onSelect, onRehearse }: { selected: string; onSelect(id: string): void; onRehearse(id: string): void }) {
  const lib = useLibrary()
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = lib.songs
    .filter((s) => words.every((w) => `${s.title} ${s.artist} ${s.key} ${s.timeSignature} ${s.feel}`.toLowerCase().includes(w)))
    .sort((a, b) => a.title.localeCompare(b.title))
  const song = lib.songs.find((s) => s.id === selected) ?? null

  const create = async (): Promise<void> => {
    const s = await lib.save('song', createSong(''))
    onSelect(s.id)
  }
  const addExamples = async (): Promise<void> => {
    let first = ''
    for (const s of exampleSongs()) {
      const saved = await lib.save('song', s)
      first ||= saved.id
    }
    onSelect(first)
  }

  return (
    <div className="grid min-h-0 gap-4 lg:grid-cols-[18rem_1fr]">
      <aside className="flex min-h-0 flex-col gap-3">
        <div className="flex gap-2">
          <button type="button" className={`${primaryClass} flex-1`} onClick={() => void create()}>
            + New song
          </button>
        </div>
        <input
          type="search"
          aria-label="Search songs"
          placeholder="Search songs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={inputClass}
        />
        {lib.songs.length === 0 ? (
          <Empty title="No songs yet">
            Add your church's songs with their tempo and arrangement.
            <button type="button" className={`${buttonClass} mt-3`} onClick={() => void addExamples()}>
              Add the example songs
            </button>
          </Empty>
        ) : (
          <ul aria-label="Songs" className="flex flex-col gap-1 overflow-y-auto">
            {shown.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={s.id === selected ? 'true' : undefined}
                  onClick={() => onSelect(s.id)}
                  className={`w-full rounded-xl px-3 py-2 text-left ${s.id === selected ? 'bg-accent-soft text-accent' : 'hover:bg-raised'}`}
                >
                  <div className="truncate font-semibold">{s.title}</div>
                  <div className="text-xs text-muted">
                    {s.bpm} BPM · {s.timeSignature} · {s.feel === 'praise' ? 'Praise' : 'Worship'} · {formatDuration(songSeconds(s))}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      {song ? (
        <SongEditor key={song.id} song={song} onRehearse={() => onRehearse(song.id)} onDeleted={() => onSelect('')} />
      ) : (
        <Empty title={lib.songs.length ? 'Choose a song to edit its arrangement.' : 'Your songs appear here.'} />
      )}
    </div>
  )
}

function SongEditor({ song, onRehearse, onDeleted }: { song: Song; onRehearse(): void; onDeleted(): void }) {
  const lib = useLibrary()
  const { grooves } = useGrooves()
  const [draft, change, saving] = useAutosave<Song>(song, (s) => lib.save('song', s))
  const [confirmDelete, setConfirmDelete] = useState(false)
  if (!draft) return null
  const set = (patch: Partial<Song>): void => change((d) => ({ ...d, ...patch }))
  const setSection = (i: number, patch: Partial<SongSection>): void =>
    change((d) => ({ ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) }))
  const usedIn = lib.setlists.filter((l) => l.items.some((i) => i.songId === draft.id))

  const grooveChoices = (feel: Feel) => grooves.filter((g) => g.timeSignature === draft.timeSignature && g.feel === feel)

  return (
    <section aria-label={`Song: ${draft.title}`} className="flex min-w-0 flex-col gap-5 rounded-3xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start gap-3">
        <input
          aria-label="Song title"
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
          className="h-12 min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-2 text-2xl font-semibold hover:border-line focus:border-accent"
        />
        <span className="self-center text-xs text-muted" aria-live="polite">
          {saving ? 'Saving…' : 'Saved'}
        </span>
        <button type="button" className={buttonClass} onClick={onRehearse}>
          Rehearse on stage
        </button>
        {confirmDelete ? (
          <span className="flex items-center gap-2 text-sm">
            {usedIn.length ? `Used in ${usedIn.length} service${usedIn.length > 1 ? 's' : ''}.` : ''} Delete?
            <button
              type="button"
              className={`${buttonClass} border-danger text-danger`}
              onClick={() => void lib.remove('song', draft.id).then(onDeleted)}
            >
              Delete song
            </button>
            <button type="button" className={buttonClass} onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className={buttonClass} onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
        <Field label="Artist">
          <input aria-label="Artist" value={draft.artist} onChange={(e) => set({ artist: e.target.value })} className={inputClass} />
        </Field>
        <Field label="Key">
          <input aria-label="Key" placeholder="G" value={draft.key} onChange={(e) => set({ key: e.target.value })} className={inputClass} />
        </Field>
        <Field label="Tempo">
          <input
            type="number"
            aria-label="Tempo"
            min={MIN_TEMPO}
            max={MAX_TEMPO}
            value={draft.bpm}
            onChange={(e) => set({ bpm: Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Number(e.target.value) || draft.bpm)) })}
            className={`${inputClass} tabular-nums`}
          />
        </Field>
        <Field label="Time signature">
          <select
            aria-label="Song time signature"
            value={draft.timeSignature}
            onChange={(e) => set({ timeSignature: e.target.value as TimeSignature, grooves: { worship: '', praise: '' } })}
            className={inputClass}
          >
            {TIME_SIGNATURES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Starts in">
          <select aria-label="Starting feel" value={draft.feel} onChange={(e) => set({ feel: e.target.value as Feel })} className={inputClass}>
            <option value="worship">Worship</option>
            <option value="praise">Praise</option>
          </select>
        </Field>
        <Field label="Starting intensity">
          <select
            aria-label="Starting intensity"
            value={draft.intensity}
            onChange={(e) => set({ intensity: Number(e.target.value) })}
            className={inputClass}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {(['worship', 'praise'] as Feel[]).map((feel) => (
          <Field key={feel} label={`${feel === 'praise' ? 'Praise' : 'Worship'} groove`}>
            <select
              aria-label={`${feel === 'praise' ? 'Praise' : 'Worship'} groove`}
              value={draft.grooves[feel]}
              onChange={(e) => set({ grooves: { ...draft.grooves, [feel]: e.target.value } })}
              className={inputClass}
            >
              <option value="">Stage default ({grooves.find((g) => g.id === builtInGrooveId(draft.timeSignature, feel))?.name ?? 'built-in'})</option>
              {grooveChoices(feel).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
        ))}
        <Field label="After the last section">
          <select aria-label="Song end" value={draft.end} onChange={(e) => set({ end: e.target.value as Song['end'] })} className={inputClass}>
            <option value="ending">Play the ending and stop</option>
            <option value="loop">Keep looping (end by hand)</option>
          </select>
        </Field>
      </div>

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Arrangement</h3>
          <span className="text-sm text-muted tabular-nums">
            {songBars(draft)} bars · {formatDuration(songSeconds(draft))}
            {draft.sections.some((s) => s.hold) ? ' + held sections' : ''}
          </span>
        </div>
        <SongChords
          song={draft}
          onTranspose={(semis) =>
            change((d) => {
              const key = d.key.trim() ? transposeKey(d.key, semis) : ''
              return { ...d, key, sections: d.sections.map((x) => ({ ...x, chords: x.chords ? transposeLine(x.chords, semis, key || (semis < 0 ? 'F' : '')) : x.chords })) }
            })
          }
          onUseKey={(key) => set({ key })}
        />
        <div className="mt-3">
          <ReorderList
            items={draft.sections}
            keyOf={(s) => s.id}
            label="Arrangement"
            itemLabel={(s, i) => `${s.name} (section ${i + 1})`}
            onMove={(from, to) => change((d) => ({ ...d, sections: moveItem(d.sections, from, to) }))}
          >
            {(s, i) => <SectionRow section={s} index={i} onChange={(p) => setSection(i, p)} onRemove={
              draft.sections.length > 1 ? () => change((d) => ({ ...d, sections: d.sections.filter((_, j) => j !== i) })) : undefined
            } onDuplicate={() => change((d) => ({ ...d, sections: [...d.sections.slice(0, i + 1), { ...s, id: localId() }, ...d.sections.slice(i + 1)] }))} />}
          </ReorderList>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Add section">
          {['Verse', 'Chorus', 'Bridge', 'Tag', 'Vamp', 'Outro'].map((name) => (
            <button
              key={name}
              type="button"
              className={buttonClass}
              onClick={() =>
                change((d) => ({
                  ...d,
                  sections: [...d.sections, name === 'Vamp' ? { ...newSection('Vamp', 4), hold: true } : newSection(name, name === 'Outro' || name === 'Tag' ? 4 : 8)]
                }))
              }
            >
              + {name}
            </button>
          ))}
        </div>
      </div>

      <Field label="Notes for the band">
        <textarea
          aria-label="Song notes"
          rows={3}
          value={draft.notes}
          onChange={(e) => set({ notes: e.target.value })}
          className="w-full resize-y rounded-xl border border-line bg-raised px-3 py-2 text-sm"
        />
      </Field>
    </section>
  )
}

/** Times a section can play in a row; Hold loops it with no limit until the operator moves on. */
const REPEAT_CHOICES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32]

function SectionRow({
  section: s,
  index,
  onChange,
  onRemove,
  onDuplicate
}: {
  section: SongSection
  index: number
  onChange(p: Partial<SongSection>): void
  onRemove?: () => void
  onDuplicate(): void
}) {
  const n = index + 1
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        aria-label={`Section ${n} name`}
        list="levora-section-names"
        value={s.name}
        onChange={(e) => onChange({ name: e.target.value })}
        className={`${smallInput} w-28 font-semibold`}
      />
      <datalist id="levora-section-names">
        {SECTION_NAMES.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <label className="flex items-center gap-1 text-sm text-muted">
        <input
          type="number"
          aria-label={`Section ${n} bars`}
          min={1}
          max={MAX_SECTION_BARS}
          value={s.bars}
          onChange={(e) => onChange({ bars: Math.min(MAX_SECTION_BARS, Math.max(1, Math.round(Number(e.target.value)) || s.bars)) })}
          className={`${smallInput} w-14 text-text tabular-nums`}
        />
        bars
      </label>
      <select
        aria-label={`Section ${n} plays`}
        value={s.hold ? 'hold' : String(s.repeats)}
        onChange={(e) =>
          e.target.value === 'hold' ? onChange({ hold: true, repeats: 1 }) : onChange({ hold: false, repeats: Number(e.target.value) })
        }
        className={smallInput}
      >
        {REPEAT_CHOICES.map((r) => (
          <option key={r} value={r}>
            {r === 1 ? 'Once' : `×${r}`}
          </option>
        ))}
        {!REPEAT_CHOICES.includes(s.repeats) && !s.hold && <option value={s.repeats}>×{s.repeats}</option>}
        <option value="hold">Hold: until released</option>
      </select>
      <select
        aria-label={`Section ${n} feel`}
        value={s.feel ?? ''}
        onChange={(e) => onChange({ feel: (e.target.value || null) as Feel | null })}
        className={smallInput}
      >
        <option value="">Feel —</option>
        <option value="worship">Worship</option>
        <option value="praise">Praise</option>
      </select>
      <select
        aria-label={`Section ${n} intensity`}
        value={s.intensity ?? ''}
        onChange={(e) => onChange({ intensity: e.target.value ? Number(e.target.value) : null })}
        className={smallInput}
      >
        <option value="">Intensity —</option>
        {[1, 2, 3, 4, 5].map((x) => (
          <option key={x} value={x}>
            Intensity {x}
          </option>
        ))}
      </select>
      <select
        aria-label={`Section ${n} transition`}
        value={s.transition}
        onChange={(e) => onChange({ transition: e.target.value as SongSection['transition'] })}
        className={smallInput}
      >
        {TRANSITIONS.map((t) => (
          <option key={t} value={t}>
            {t === 'none' ? 'Then: nothing' : `Then: ${TRANSITION_LABEL[t]}`}
          </option>
        ))}
      </select>
      <ChordField n={n} value={s.chords} onChange={(chords) => onChange({ chords })} />
      <span className="ml-auto flex gap-1">
        <button type="button" aria-label={`Duplicate section ${n}`} onClick={onDuplicate} className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-raised hover:text-text">
          Copy
        </button>
        {onRemove && (
          <button type="button" aria-label={`Remove section ${n}`} onClick={onRemove} className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-raised hover:text-danger">
            Remove
          </button>
        )}
      </span>
    </div>
  )
}

/** The key the song's chords are in, and moving the whole song to another key. */
function SongChords({ song, onTranspose, onUseKey }: { song: Song; onTranspose(semis: number): void; onUseKey(key: string): void }) {
  const chords = song.sections.flatMap((s) => parseChordLine(s.chords).flat())
  if (!chords.length) return null
  const key = detectKey(chords)
  const differs = key && song.key.trim() && keyDistance(song.key, key.name) !== 0
  return (
    <div role="group" aria-label="Song chords" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-raised px-3 py-2 text-sm">
      {key && (
        <span aria-label="Key from the chords">
          The chords are in <strong className="text-text">{key.name}</strong>
          {differs ? ` (the song says ${song.key})` : ''}
        </span>
      )}
      {key && (!song.key.trim() || differs) && (
        <button type="button" className="min-h-8 rounded-lg border border-line px-2.5 font-semibold hover:bg-bg" onClick={() => onUseKey(key.name)}>
          Use {key.name}
        </button>
      )}
      <span className="ml-auto flex items-center gap-1">
        <span className="text-muted">Transpose song</span>
        <button type="button" aria-label="Transpose song down a semitone" onClick={() => onTranspose(-1)} className="min-h-8 rounded-lg border border-line px-2.5 font-semibold hover:bg-bg">
          −½
        </button>
        <button type="button" aria-label="Transpose song up a semitone" onClick={() => onTranspose(1)} className="min-h-8 rounded-lg border border-line px-2.5 font-semibold hover:bg-bg">
          +½
        </button>
      </span>
    </div>
  )
}

/** A section's chords for the band, one bar per "|". */
function ChordField({ n, value, onChange }: { n: number; value: string; onChange(v: string): void }) {
  const bad = badChords(value)
  return (
    <label className="flex min-w-[12rem] flex-1 basis-full items-center gap-2 text-sm text-muted sm:basis-auto">
      Chords
      <input
        aria-label={`Section ${n} chords`}
        value={value}
        placeholder="G D | Em C"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={bad.length > 0}
        className={`${smallInput} min-w-0 flex-1 font-mono text-text ${bad.length ? 'border-danger' : ''}`}
      />
      {bad.length > 0 && <span className="shrink-0 text-xs text-danger">Not a chord: {bad.slice(0, 2).join(', ')}</span>}
    </label>
  )
}
