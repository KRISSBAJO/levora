import { detectKey } from '@shared/band/coordination'
import { badChords, keyDistance, parseChordLine, transposeKey, transposeLine } from '@shared/band/harmony'
import { useState, type CSSProperties } from 'react'
import { ChordBookTile } from '../chords/ChordBookTile'
import { Icon } from '../components/Icon'
import { cover } from './covers'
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
import { SONG_STYLES, styleFeel, styleMeter, type StyleId } from '@shared/band/styles'
import { useLibrary } from './LibraryContext'
import { exampleSongs } from './examples'
import { Field, Hero, ReorderList, inputClass, moveItem, smallInput, useAutosave } from './ui'

/** Song library: every song with its tempo, meter, grooves and arrangement. */
export function SongsTab({ selected, onSelect, onRehearse }: { selected: string; onSelect(id: string): void; onRehearse(id: string): void }) {
  const lib = useLibrary()
  const [query, setQuery] = useState('')
  const all = [...lib.songs].sort((a, b) => a.title.localeCompare(b.title))
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = all
    .filter((s) => words.every((w) => `${s.title} ${s.artist} ${s.key} ${s.timeSignature} ${s.feel}`.toLowerCase().includes(w)))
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

  if (song) return <SongEditor key={song.id} song={song} art={cover(song.id)} onBack={() => onSelect('')} onRehearse={() => onRehearse(song.id)} />
  return (
    <div className="sl-stack">
      {all.length > 7 && (
        <label className="sl-search"><Icon name="search" size={20} />
          <input type="search" aria-label="Search songs" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      <ul className="sl-cards" data-small aria-label="Songs">
        <li><button type="button" data-new onClick={() => void create()}><Icon name="plus" size={34} /><span><strong>New song</strong></span></button></li>
        <ChordBookTile songs={lib.songs} save={(s) => lib.save('song', s)} />
        {all.length === 0 && <li><button type="button" data-new onClick={() => void addExamples()}><Icon name="wave" size={34} /><span><strong>Add the example songs</strong></span></button></li>}
        {shown.map((s) => (
          <li key={s.id}>
            <button type="button" style={cover(s.id)} onClick={() => onSelect(s.id)}>
              {s.key && <b>{s.key}</b>}
              <span><strong>{s.title}</strong><small>{s.bpm} BPM · {s.timeSignature} · {formatDuration(songSeconds(s))}</small></span>
            </button>
          </li>
        ))}
      </ul>
      {all.length > 0 && shown.length === 0 && <p className="sl-notice">No song matches “{query}”.</p>}
    </div>
  )
}

function SongEditor({ song, art, onBack, onRehearse }: { song: Song; art: CSSProperties; onBack(): void; onRehearse(): void }) {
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

  const LONGEST = Math.max(...draft.sections.map((s) => s.bars * s.repeats), 1)
  return (
    <section aria-label={`Song: ${draft.title}`} className="sl-stack">
      <Hero art={art} back="All songs" onBack={onBack} name={draft.title} label="Song title" saving={saving} onName={(title) => set({ title })}>
        <button type="button" className="sl-go" onClick={onRehearse}><Icon name="play" size={20} className="fill-current" />Rehearse on stage</button>
        <input aria-label="Artist" placeholder="Artist" value={draft.artist} onChange={(e) => set({ artist: e.target.value })} />
        <span className="sl-fact">{formatDuration(songSeconds(draft))}{draft.sections.some((s) => s.hold) ? ' + held sections' : ''}</span>
      </Hero>

      <div className="sl-facts">
        <label><input aria-label="Key" placeholder="–" value={draft.key} onChange={(e) => set({ key: e.target.value })} />Key</label>
        <label>
          <input type="number" aria-label="Tempo" min={MIN_TEMPO} max={MAX_TEMPO} value={draft.bpm}
            onChange={(e) => set({ bpm: Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Number(e.target.value) || draft.bpm)) })} />
          BPM
        </label>
        <label>
          <select aria-label="Sound" value={draft.style ?? ''} onChange={(e) => {
            const style = (e.target.value || undefined) as StyleId | undefined
            set(style ? { style, timeSignature: styleMeter(style), feel: styleFeel(style), grooves: { worship: '', praise: '' } } : { style })
          }}>
            <option value="">Stage band</option>
            {SONG_STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          Sound
        </label>
        <label>
          <select aria-label="Song time signature" value={draft.timeSignature} onChange={(e) => set({ timeSignature: e.target.value as TimeSignature, grooves: { worship: '', praise: '' } })}>
            {TIME_SIGNATURES.map((t) => <option key={t}>{t}</option>)}
          </select>
          Time
        </label>
        <label>
          <select aria-label="Starting feel" value={draft.feel} onChange={(e) => set({ feel: e.target.value as Feel })}>
            <option value="worship">Worship</option>
            <option value="praise">Praise</option>
          </select>
          Feel
        </label>
        <div role="group" aria-label="Starting intensity">
          <span>{[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`Start at intensity ${n}`} aria-pressed={draft.intensity === n} data-on={n <= draft.intensity} style={{ height: `${28 + n * 14}%` }} onClick={() => set({ intensity: n })} />
          ))}</span>
          Energy
        </div>
      </div>

      <div className="sl-map" aria-hidden="true">
        {draft.sections.map((s) => (
          <i key={s.id} data-kind={kindOf(s.name)} style={{ flexGrow: s.bars * s.repeats, height: `${50 + (50 * (s.intensity ?? draft.intensity)) / 5}%` }}>
            {s.bars * s.repeats * 6 >= LONGEST ? s.name : ''}
          </i>
        ))}
      </div>

      <div>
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
        <div className="sl-add" aria-label="Add section">
          {['Verse', 'Chorus', 'Bridge', 'Tag', 'Vamp', 'Outro'].map((name) => (
            <button
              key={name}
              type="button"
              onClick={() =>
                change((d) => ({
                  ...d,
                  sections: [...d.sections, name === 'Vamp' ? { ...newSection('Vamp', 4), hold: true } : newSection(name, name === 'Outro' || name === 'Tag' ? 4 : 8)]
                }))
              }
            >
              <Icon name="plus" size={18} />{name}
            </button>
          ))}
        </div>
      </div>

      <details className="sl-more" open={draft.notes ? true : undefined}>
        <summary><Icon name="gear" size={19} />Grooves, notes and more</summary>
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
        <textarea aria-label="Song notes" placeholder="Notes for the band" rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        <div className="sl-foot">
          {confirmDelete ? (
            <span>
              {usedIn.length ? `Used in ${usedIn.length} service${usedIn.length > 1 ? 's' : ''}.` : ''}
              <button type="button" data-danger onClick={() => void lib.remove('song', draft.id).then(onBack)}>Delete song</button>
              <button type="button" onClick={() => setConfirmDelete(false)}>Keep</button>
            </span>
          ) : <button type="button" data-danger onClick={() => setConfirmDelete(true)}>Delete song…</button>}
        </div>
      </details>
    </section>
  )
}

/** Which colour a section wears, by what it is called. */
function kindOf(name: string): string {
  const n = name.toLowerCase()
  return ['chorus', 'verse', 'bridge', 'vamp', 'intro', 'outro', 'tag'].find((k) => n.includes(k)) ?? 'other'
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
  const [more, setMore] = useState(false)
  const extra = [s.feel === 'praise' ? 'Praise' : s.feel ? 'Worship' : '', s.intensity ? `Energy ${s.intensity}` : '', s.transition === 'none' ? '' : `Then ${TRANSITION_LABEL[s.transition]}`].filter(Boolean).join(' · ')
  return (
    <div className="sl-part" data-kind={kindOf(s.name)}>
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
      <ChordField n={n} value={s.chords} onChange={(chords) => onChange({ chords })} />
      <span className="ml-auto flex gap-1">
        <button type="button" className="sl-icon" aria-label={`More for section ${n}`} aria-expanded={more} title="Feel, energy and what comes after" onClick={() => setMore((m) => !m)}><Icon name="sliders" size={18} /></button>
        <button type="button" className="sl-icon" aria-label={`Duplicate section ${n}`} title="Duplicate" onClick={onDuplicate}><Icon name="plus" size={18} /></button>
        {onRemove && <button type="button" className="sl-icon" data-danger aria-label={`Remove section ${n}`} title="Remove" onClick={onRemove}><Icon name="close" size={18} /></button>}
      </span>
      {more ? <div className="sl-extra">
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
        <option value="">Energy —</option>
        {[1, 2, 3, 4, 5].map((x) => (
          <option key={x} value={x}>
            Energy {x}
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
      </div> : extra && <small className="sl-extra">{extra}</small>}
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
