import { useState } from 'react'
import { GENRES, GENRE_IDS, GENRE_LABEL, PART_IDS, PART_LABEL, isBuiltInGroove, type Feel, type GenreId, type Groove } from '@shared/groove'
import { TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import { Icon } from '../components/Icon'
import { useGrooves, usePerformance, usePreviewPlaying, useStageTransport } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'
import type { RouteId } from '../navigation'
import { setEditGroove } from './selection'
import { stageGrooveId } from './useGrooveEditor'

type Shelf = 'all' | 'mine' | GenreId
const LEVELS = [
  { label: 'Soft', intensity: 2 },
  { label: 'Medium', intensity: 3 },
  { label: 'High', intensity: 5 }
] as const

/** Words a search matches: name, genre, description, time signature, feel. */
const haystack = (g: Groove): string =>
  `${g.name} ${GENRE_LABEL[g.genre]} ${g.description} ${g.timeSignature} ${g.feel}`.toLowerCase()

/**
 * Every groove on this computer, shelved by genre: search, hear it soft,
 * medium or high, put it on stage for Worship or Praise, or edit it.
 */
export function GrooveLibrary({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { grooves } = useGrooves()
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const previewing = usePreviewPlaying()
  const transport = useStageTransport()
  const [shelf, setShelf] = useState<Shelf>('all')
  const [sig, setSig] = useState<TimeSignature | 'all'>('all')
  const [feel, setFeel] = useState<Feel | 'all'>('all')
  const [query, setQuery] = useState('')
  const [level, setLevel] = useState<number>(3)
  const [auditioning, setAuditioning] = useState<string | null>(null)

  const preview = (g: Groove): void => {
    if (!perf) return
    if (previewing && auditioning === g.id) {
      perf.preview.stop()
      setAuditioning(null)
      return
    }
    perf.preview.stop()
    setAuditioning(g.id)
    void perf.preview.play({ groove: g, part: level >= 4 && g.parts.mainB?.tracks.length ? 'mainB' : 'mainA', bpm: g.bpm, intensity: level })
  }

  const changeLevel = (n: number): void => {
    setLevel(n)
    // A groove being heard switches level at once.
    const g = grooves.find((x) => x.id === auditioning)
    if (perf && g && previewing) perf.preview.update({ groove: g, bpm: g.bpm, part: n >= 4 && g.parts.mainB?.tracks.length ? 'mainB' : 'mainA', intensity: n })
  }

  const useOnStage = (g: Groove, f: Feel): void => {
    if (!settings) return
    const slots = structuredClone(settings.grooveSlots)
    slots[g.timeSignature][f] = g.id
    void update({ grooveSlots: slots })
  }

  const edit = (g: Groove): void => {
    perf?.preview.stop()
    setEditGroove(g.id)
    onNavigate('pattern-editor')
  }

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (g: Groove, ignoreShelf = false): boolean =>
    (ignoreShelf || shelf === 'all' || (shelf === 'mine' ? !isBuiltInGroove(g) : g.genre === shelf)) &&
    (sig === 'all' || g.timeSignature === sig) &&
    (feel === 'all' || g.feel === feel) &&
    words.every((w) => haystack(g).includes(w))
  const shown = grooves.filter((g) => matches(g))
  const count = (s: Shelf): number =>
    grooves.filter((g) => matches(g, true) && (s === 'all' || (s === 'mine' ? !isBuiltInGroove(g) : g.genre === s))).length
  const mine = grooves.filter((g) => !isBuiltInGroove(g)).length
  const sections = GENRES.map((genre) => ({ genre, list: shown.filter((g) => g.genre === genre.id) })).filter((x) => x.list.length > 0)

  const card = (g: Groove) => {
    const playingThis = previewing && auditioning === g.id
    return (
      <li key={g.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            aria-label={playingThis ? `Stop ${g.name}` : `Preview ${g.name}`}
            disabled={transport !== 'stopped'}
            onClick={() => preview(g)}
            className={`flex size-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-40 ${
              playingThis ? 'bg-ok text-white' : 'bg-accent-soft text-accent hover:bg-accent hover:text-accent-ink'
            }`}
          >
            <Icon name={playingThis ? 'stop' : 'play'} size={18} />
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold" title={g.name}>
              {g.name}
            </div>
            <div className="text-sm text-muted">
              {g.feel === 'praise' ? 'Praise' : 'Worship'} · {g.timeSignature} · {g.bpm} BPM
              {isBuiltInGroove(g) ? '' : ' · yours'}
            </div>
          </div>
        </div>
        {g.description && <p className="line-clamp-2 text-sm text-muted">{g.description}</p>}
        <div className="flex flex-wrap gap-1" aria-label="Parts">
          {PART_IDS.filter((p) => g.parts[p] && g.parts[p]!.tracks.length > 0).map((p) => (
            <span key={p} className="rounded-md bg-raised px-1.5 py-0.5 text-[11px] text-muted">
              {PART_LABEL[p]}
            </span>
          ))}
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          {(['worship', 'praise'] as Feel[]).map((f) => {
            const on = stageGrooveId(settings, g.timeSignature, f, grooves) === g.id
            const label = f === 'praise' ? 'Praise' : 'Worship'
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                aria-label={on ? `${g.name} is on stage for ${label}` : `Use ${g.name} for ${label}`}
                onClick={() => useOnStage(g, f)}
                className={`min-h-9 flex-1 rounded-lg px-2 text-xs font-semibold ${on ? 'bg-ok/15 text-ok' : 'border border-line hover:bg-raised'}`}
              >
                {on ? `✓ ${label}` : `Use for ${label}`}
              </button>
            )
          })}
          <button
            type="button"
            aria-label={`Edit ${g.name}`}
            onClick={() => edit(g)}
            className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-raised"
          >
            Edit
          </button>
        </div>
      </li>
    )
  }

  const chip = (on: boolean): string =>
    `min-h-9 rounded-xl px-3 text-sm font-semibold ${on ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 lg:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Groove Library</h1>
          <p className="mt-2 text-muted">
            {grooves.length - mine} grooves in {GENRES.length} styles{mine ? `, and ${mine} of yours` : ''}. Choose what the drummer plays
            for Worship and Praise; the stage switches on the next bar.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('pattern-editor')}
          className="min-h-11 rounded-xl border border-line px-4 font-semibold hover:bg-raised"
        >
          Open Pattern Editor
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 min-w-64 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-accent">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search: highlife, 6/8, shuffle, hymn…"
            aria-label="Search grooves"
            className="h-10 flex-1 bg-transparent outline-none placeholder:text-muted"
          />
        </label>
        <div className="flex gap-1.5" role="group" aria-label="Time signature">
          {(['all', ...TIME_SIGNATURES] as const).map((s) => (
            <button key={s} type="button" aria-pressed={sig === s} onClick={() => setSig(s)} className={chip(sig === s)}>
              {s === 'all' ? 'Any' : s}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Feel">
          {(['all', 'worship', 'praise'] as const).map((f) => (
            <button key={f} type="button" aria-pressed={feel === f} onClick={() => setFeel(f)} className={chip(feel === f)}>
              {f === 'all' ? 'Both' : f === 'praise' ? 'Praise' : 'Worship'}
            </button>
          ))}
        </div>
      </div>

      <nav className="mt-4 flex flex-wrap gap-1.5" aria-label="Styles">
        {(['all', ...GENRE_IDS, ...(mine ? (['mine'] as const) : [])] as Shelf[]).map((s) => {
          const n = count(s)
          return (
            <button
              key={s}
              type="button"
              aria-pressed={shelf === s}
              onClick={() => setShelf(s)}
              className={`${chip(shelf === s)} flex items-center gap-1.5 ${n === 0 && shelf !== s ? 'opacity-50' : ''}`}
            >
              {s === 'all' ? 'All styles' : s === 'mine' ? 'My grooves' : GENRE_LABEL[s]}
              <span className={`text-xs tabular-nums ${shelf === s ? 'text-accent-ink/70' : 'text-muted'}`}>{n}</span>
            </button>
          )
        })}
      </nav>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>Preview at</span>
        <div className="flex gap-1" role="group" aria-label="Preview intensity">
          {LEVELS.map((l) => (
            <button
              key={l.label}
              type="button"
              aria-pressed={level === l.intensity}
              onClick={() => changeLevel(l.intensity)}
              className={`min-h-8 rounded-lg px-3 text-xs font-semibold ${level === l.intensity ? 'bg-raised text-text ring-1 ring-accent' : 'hover:bg-raised'}`}
            >
              {l.label}
            </button>
          ))}
        </div>
        <span>intensity: hear how each groove builds.</span>
      </div>

      {transport !== 'stopped' && (
        <p className="mt-4 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2.5 text-sm">
          The Live Stage is playing, so previews are off. You can still change grooves: the drummer switches on the next bar.
        </p>
      )}

      {shown.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-line p-10 text-center">
          <p className="font-semibold">No grooves match.</p>
          <button
            type="button"
            className="mt-3 min-h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised"
            onClick={() => {
              setQuery('')
              setSig('all')
              setFeel('all')
              setShelf('all')
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        sections.map(({ genre, list }) => (
          <section key={genre.id} className="mt-8" aria-label={genre.label}>
            <h2 className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-xl font-semibold">{genre.label}</span>
              <span className="text-sm text-muted">{genre.blurb}</span>
            </h2>
            <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map(card)}</ul>
          </section>
        ))
      )}

      <p className="mt-10 max-w-3xl text-sm text-muted">
        The built-in grooves are programmed patterns written for Levora in the spirit of each style, not recordings. Every groove
        has an intro, two main variations, short and long fills, a break and an ending, and a soft, medium and high version.
        Edit any of them to make it yours.
      </p>
    </div>
  )
}
