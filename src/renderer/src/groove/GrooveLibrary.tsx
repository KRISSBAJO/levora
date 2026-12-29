import { useEffect, useState } from 'react'
import { GENRES, GENRE_LABEL, PART_IDS, PART_LABEL, isBuiltInGroove, type Feel, type GenreId, type Groove } from '@shared/groove'
import { TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { useGrooves, usePerformance, usePreviewPlaying, useStageTransport } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'
import type { RouteId } from '../navigation'
import { setEditGroove } from './selection'
import { styleArt } from './styleArt'
import { isFromPack } from '@shared/packs/pack'
import { coverArt } from '../market/coverArt'
import { stageGrooveId } from './useGrooveEditor'
import '../band/musicians.css'
import './library.css'

type Shelf = 'all' | 'mine' | 'packs' | GenreId
const LEVELS = [
  { label: 'Soft', intensity: 2 },
  { label: 'Medium', intensity: 3 },
  { label: 'High', intensity: 5 }
] as const
const FEELS = [['worship', 'Worship', 'glass'], ['praise', 'Praise', 'djembe']] as const

/** Words a search matches: name, genre, description, time signature, feel. */
const haystack = (g: Groove): string =>
  `${g.name} ${GENRE_LABEL[g.genre]} ${g.description} ${g.timeSignature} ${g.feel}`.toLowerCase()
const shelfName = (s: Shelf): string => (s === 'all' ? 'All grooves' : s === 'mine' ? 'My grooves' : s === 'packs' ? 'From packs' : GENRE_LABEL[s])
const partFor = (g: Groove, level: number) => (level >= 4 && g.parts.mainB?.tracks.length ? 'mainB' : 'mainA') as 'mainA' | 'mainB'

/**
 * Every groove on this computer. It opens on the styles, as pictures; a style
 * (or a search) shows its grooves to hear, put on stage or edit.
 */
export function GrooveLibrary({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { grooves } = useGrooves()
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const previewing = usePreviewPlaying()
  const performing = useStageTransport() !== 'stopped'
  const [shelf, setShelf] = useState<Shelf | null>(null)
  const [sig, setSig] = useState<TimeSignature | 'all'>('all')
  const [feel, setFeel] = useState<Feel | 'all'>('all')
  const [query, setQuery] = useState('')
  const [level, setLevel] = useState<number>(3)
  const [auditioning, setAuditioning] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => () => perf?.preview.stop(), [perf])

  const preview = (g: Groove): void => {
    if (!perf) return
    const again = previewing && auditioning === g.id
    perf.preview.stop()
    setAuditioning(again ? null : g.id)
    if (!again) void perf.preview.play({ groove: g, part: partFor(g, level), bpm: g.bpm, intensity: level })
  }
  const changeLevel = (n: number): void => {
    setLevel(n)
    // A groove being heard switches level at once.
    const g = grooves.find((x) => x.id === auditioning)
    if (perf && g && previewing) perf.preview.update({ groove: g, bpm: g.bpm, part: partFor(g, n), intensity: n })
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
  const reset = (to: Shelf | null): void => {
    perf?.preview.stop()
    setQuery('')
    setSig('all')
    setFeel('all')
    setOpen(null)
    setShelf(to)
  }

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const onShelf = (g: Groove, s: Shelf): boolean => s === 'all' || (s === 'mine' ? !isBuiltInGroove(g) && !isFromPack(g.id) : s === 'packs' ? isFromPack(g.id) : g.genre === s)
  const mine = grooves.filter((g) => onShelf(g, 'mine')).length
  const packed = grooves.some((g) => isFromPack(g.id))
  const shelves: Shelf[] = [...GENRES.map((g) => g.id), 'all', ...(packed ? (['packs'] as const) : []), ...(mine ? (['mine'] as const) : [])]
  const browsing = shelf === null && words.length === 0
  const shown = grooves.filter(
    (g) => onShelf(g, shelf ?? 'all') && (sig === 'all' || g.timeSignature === sig) && (feel === 'all' || g.feel === feel) && words.every((w) => haystack(g).includes(w))
  )

  const card = (g: Groove) => {
    const playing = previewing && auditioning === g.id
    const details = open === g.id
    return (
      <li key={g.id} data-playing={playing} data-open={details}>
        <button type="button" className="lib-play" style={styleArt(isBuiltInGroove(g) || isFromPack(g.id) ? g.genre : 'mine')} aria-label={playing ? `Stop ${g.name}` : `Preview ${g.name}`} aria-pressed={playing} disabled={performing} onClick={() => preview(g)}>
          <span><Icon name={playing ? 'stop' : 'play'} size={20} /></span>
        </button>
        <button type="button" className="lib-name" aria-expanded={details} aria-label={`About ${g.name}`} onClick={() => setOpen(details ? null : g.id)}>
          <strong>{g.name}</strong><small>{g.timeSignature} · {g.bpm} BPM</small>
        </button>
        <div className="lib-use" role="group" aria-label="On stage for">
            <Icon name="stage" size={18} />
          {FEELS.map(([f, label, icon]) => {
            const on = stageGrooveId(settings, g.timeSignature, f, grooves) === g.id
            return (
              <button key={f} type="button" aria-pressed={on} title={on ? `On stage for ${label}` : `Use for ${label}`}
                aria-label={on ? `${g.name} is on stage for ${label}` : `Use ${g.name} for ${label}`} onClick={() => useOnStage(g, f)}>
                {on ? <Icon name="check" size={16} /> : <BandIcon name={icon} size={16} />}{label}
              </button>
            )
          })}
        </div>
        {details && (
          <div className="lib-about">
            {g.description && <p>{g.description}</p>}
            <div aria-label="Parts">{PART_IDS.filter((p) => g.parts[p]?.tracks.length).map((p) => <span key={p}>{PART_LABEL[p]}</span>)}</div>
            <button type="button" className="mus-toggle" aria-label={`Edit ${g.name}`} onClick={() => edit(g)}><Icon name="grid" size={18} />Edit</button>
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="musicians library">
      <header>
        <div className="lib-title">
          {!browsing && <button type="button" aria-label="Back to all styles" title="All styles" onClick={() => reset(null)}><Icon name="chevron" size={22} /></button>}
          <h1>{browsing ? 'Groove Library' : shelf ? shelfName(shelf) : 'Results'}</h1>
        </div>
        <div className="lib-find">
          <label><Icon name="search" size={18} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Highlife, 6/8, hymn…" aria-label="Search grooves" /></label>
          <button type="button" aria-label="Open Pattern Editor" title="Pattern Editor: make your own" onClick={() => onNavigate('pattern-editor')}><Icon name="grid" size={20} /></button>
        </div>
      </header>

      {browsing ? (
        <nav className="lib-styles" aria-label="Styles">
          {shelves.map((s) => (
            <button key={s} type="button" aria-label={shelfName(s)} title={GENRES.find((g) => g.id === s)?.blurb} style={s === 'packs' ? coverArt(7) : styleArt(s)} onClick={() => reset(s)}>
              <strong>{shelfName(s)}</strong><small>{grooves.filter((g) => onShelf(g, s)).length}</small>
            </button>
          ))}
        </nav>
      ) : <>
        <div className="lib-filters">
          <div className="mus-segments" role="group" aria-label="Feel">
            <button type="button" aria-pressed={feel === 'all'} onClick={() => setFeel('all')}>Both</button>
            {FEELS.map(([f, label, icon]) => <button key={f} type="button" aria-pressed={feel === f} onClick={() => setFeel(f)}><BandIcon name={icon} size={16} />{label}</button>)}
          </div>
          <div className="mus-segments" role="group" aria-label="Time signature">
            {(['all', ...TIME_SIGNATURES] as const).map((s) => <button key={s} type="button" aria-pressed={sig === s} onClick={() => setSig(s)}>{s === 'all' ? 'Any' : s}</button>)}
          </div>
          <div className="mus-segments lib-levels" role="group" aria-label="Preview intensity">
            {LEVELS.map((l, n) => (
              <button key={l.label} type="button" aria-pressed={level === l.intensity} aria-label={l.label} title={`Hear them ${l.label.toLowerCase()}`} onClick={() => changeLevel(l.intensity)}>
                <span aria-hidden="true">{[0, 1, 2].map((k) => <i key={k} data-on={k <= n} />)}</span>
              </button>
            ))}
          </div>
        </div>
        {performing && <p className="lib-note"><Icon name="lock" size={16} />The stage is playing, so listening is off. You can still change its groove for the next bar.</p>}
        {shown.length === 0 ? (
          <div className="lib-none">
            <p>No grooves match.</p>
            <button type="button" className="mus-toggle" onClick={() => reset('all')}>Clear filters</button>
          </div>
        ) : <ul className="lib-grooves" aria-label="Grooves">{shown.map(card)}</ul>}
      </>}
    </div>
  )
}
