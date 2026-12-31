import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { INSTRUMENTS, type InstrumentId } from '@shared/kit'
import {
  MAX_PART_BARS,
  MULTI_BAR_PARTS,
  GENRES,
  PART_IDS,
  type GenreId,
  PART_LABEL,
  REQUIRED_PARTS,
  STEPS_PER_BEAT,
  clonePattern,
  isBuiltInGroove,
  isCompound,
  newTrack,
  regrid,
  resizePattern,
  stepsPerBar,
  type Feel,
  type Groove,
  type PartId,
  type Pattern,
  type StepsPerBeat
} from '@shared/groove'
import { parseMidi, midiToPattern } from '@shared/midi'
import { TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import { Icon } from '../components/Icon'
import { Loader } from '../components/Loader'
import { usePerformance, usePreviewPlaying, useStageTransport } from '../audio/PerformanceContext'
import { More } from '../band/parts'
import { DrumPicture, NAME, PictureColours } from '../drum/KitPads'
import { useSettings } from '../settings/SettingsContext'
import { errorMessage } from '../ipcError'
import { stageGrooveId, useGrooveEditor, type GrooveEditor } from './useGrooveEditor'
import { styleArt } from './styleArt'
import '../band/musicians.css'
import '../drum/drumStudio.css'
import './patternEditor.css'

const VELOCITY_LEVELS = [0.35, 0.6, 0.8, 1]
const VELOCITY_NAMES = ['Ghost', 'Soft', 'Normal', 'Accent']
const FEELS: readonly [Feel, string][] = [['worship', 'Worship'], ['praise', 'Praise']]
const LEVELS = [1, 2, 3, 4, 5]

/** Pattern Editor: the groove as a picture to paint, heard while you paint it. */
export function PatternEditor() {
  const editor = useGrooveEditor()
  const { groove, notice } = editor
  const [part, setPart] = useState<PartId>('mainA')

  useEffect(() => {
    if (groove && !groove.parts[part]) setPart('mainA')
  }, [groove, part])

  if (!groove) return <Loader what="Pattern Editor" />
  const pattern = groove.parts[part] ?? groove.parts.mainA!

  return (
    <div className="pe">
      <PictureColours />
      {notice && (
        <div role={notice.tone === 'error' ? 'alert' : 'status'} className="ds-notice" data-error={notice.tone === 'error'}>
          <Icon name={notice.tone === 'error' ? 'alert' : 'check'} size={18} />
          <span>{notice.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => editor.setNotice(null)}>×</button>
        </div>
      )}
      <PartEditor groove={groove} part={part} pattern={pattern} editor={editor} onPart={setPart} />
    </div>
  )
}

/* ---------- which groove ---------- */

function GrooveName({ editor, renaming, onRenamed }: { editor: GrooveEditor; renaming: boolean; onRenamed(): void }) {
  const { groove, grooves } = editor
  if (!groove) return null
  if (renaming) return (
    <input autoFocus aria-label="Groove name" className="pe-rename" maxLength={80} defaultValue={groove.name} onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        const name = e.target.value.trim()
        if (name && name !== groove.name) void editor.edit((g) => ({ ...g, name }))
        onRenamed()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') onRenamed()
      }} />
  )
  // Your grooves first, then the library by style.
  const groups = [
    { key: 'mine', label: 'My grooves', list: grooves.filter((g) => !isBuiltInGroove(g)) },
    ...GENRES.map((genre) => ({ key: genre.id, label: genre.label, list: grooves.filter((g) => isBuiltInGroove(g) && g.genre === genre.id) }))
  ].filter((g) => g.list.length > 0)
  return (
    <label className="pe-name" title="Open another groove">
      <h1>{groove.name}</h1><Icon name="chevron" size={22} />
      <select aria-label="Groove" value={groove.id} onChange={(e) => void editor.open(e.target.value)}>
        {groups.map((group) => <optgroup key={group.key} label={group.label}>{group.list.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</optgroup>)}
      </select>
    </label>
  )
}

/** What can be done with a whole groove, out of the way until needed. */
function GrooveMenu({ editor, onRename, onImport }: { editor: GrooveEditor; onRename(): void; onImport(): void }) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState<'all' | 'new' | 'delete'>('all')
  const [sig, setSig] = useState<TimeSignature>('4/4')
  const box = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const close = (): void => { setOpen(false); setPage('all') }
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent): void => { if (!box.current?.contains(e.target as Node)) close() }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])
  const groove = editor.groove!
  const builtIn = isBuiltInGroove(groove)
  const item = (label: string, icon: Parameters<typeof Icon>[0]['name'], act: () => void, own = false, danger = false) =>
    <button type="button" className={danger ? 'ds-danger' : undefined} disabled={own && builtIn} title={own && builtIn ? 'Make a copy first: Levora’s own grooves stay as they are' : undefined} onClick={act}><Icon name={icon} size={18} />{label}</button>
  return (
    <div className="ds-menu" ref={box} onKeyDown={(e) => { if (e.key === 'Escape' && open) { close(); opener.current?.focus() } }}>
      <button ref={opener} type="button" className="pe-round" aria-label="Groove menu" title="New, copy, rename, bring in, delete" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}><Icon name="folder" size={20} /></button>
      {open && <div>
        {page === 'new' ? (
          <div className="pe-new">
            <strong>New groove in</strong>
            <div className="mus-segments" role="radiogroup" aria-label="Time signature">{TIME_SIGNATURES.map((t) => <button key={t} type="button" role="radio" aria-checked={sig === t} onClick={() => setSig(t)}>{t}</button>)}</div>
            <div>{FEELS.map(([f, label]) => <button key={f} type="button" onClick={() => { close(); void editor.newGroove(sig, f) }}>{label}</button>)}</div>
          </div>
        ) : page === 'delete' ? (
          <div className="ds-sure"><p>Delete {groove.name}?</p><button type="button" onClick={close}>Keep</button><button type="button" className="ds-delete" onClick={() => { close(); void editor.remove() }}>Delete</button></div>
        ) : <>
          {item('New groove…', 'plus', () => setPage('new'))}
          {item('Make a copy', 'grid', () => { close(); void editor.duplicate() })}
          {item('Rename', 'message', () => { close(); onRename() }, true)}
          {item('Bring in a MIDI file…', 'down', () => { close(); onImport() })}
          <hr />
          {item('Delete', 'alert', () => setPage('delete'), true, true)}
        </>}
      </div>}
    </div>
  )
}

/* ---------- parts ---------- */

/** A part, drawn small: every note where it falls. */
function Mini({ pattern }: { pattern: Pattern }) {
  const steps = pattern.tracks[0]?.steps.length ?? 16
  const rows = Math.max(pattern.tracks.length, 4)
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      {pattern.tracks.map((t, y) => t.steps.map((v, x) => v > 0 && <rect key={`${y}-${x}`} x={(x / steps) * 100 + 0.4} y={(y / rows) * 30 + 0.6} width={100 / steps - 0.8} height={30 / rows - 1.2} rx="0.8" opacity={0.35 + v * 0.65} />))}
    </svg>
  )
}

function PartTabs({ groove, part, onPart, editor }: { groove: Groove; part: PartId; onPart(p: PartId): void; editor: GrooveEditor }) {
  return (
    <div role="tablist" aria-label="Parts" className="pe-parts">
      {PART_IDS.map((id) => {
        const p = groove.parts[id]
        if (!p) return (
          <button key={id} type="button" className="pe-add" title={`Give this groove a ${PART_LABEL[id].toLowerCase()} of its own`} onClick={() => {
            // A new optional part starts as a copy of Main A (a long fill, of the short fill).
            void editor.edit((g) => ({ ...g, parts: { ...g.parts, [id]: clonePattern((id === 'fillLong' ? g.parts.fill : g.parts.mainA) ?? g.parts.mainA!) } }))
            onPart(id)
          }}><Icon name="plus" size={18} />{PART_LABEL[id]}</button>
        )
        return (
          <button key={id} type="button" role="tab" aria-selected={part === id} onClick={() => onPart(id)}>
            <Mini pattern={p} /><strong>{PART_LABEL[id]}</strong>{p.bars > 1 && <small>{p.bars} bars</small>}
          </button>
        )
      })}
    </div>
  )
}

function PartEditor({ groove, part, pattern, editor, onPart }: { groove: Groove; part: PartId; pattern: Pattern; editor: GrooveEditor; onPart(p: PartId): void }) {
  const perf = usePerformance()
  const { settings } = useSettings()
  const transport = useStageTransport()
  const previewing = usePreviewPlaying()
  const [bpm, setBpm] = useState(groove.bpm)
  const [intensity, setIntensity] = useState(3)
  const [velocity, setVelocity] = useState(2)
  const [renaming, setRenaming] = useState(false)
  const [playhead, setPlayhead] = useState<{ bar: number; step: number } | null>(null)
  const midiInput = useRef<HTMLInputElement>(null)
  const stageBusy = transport !== 'stopped'

  const setPattern = (p: Pattern): void => void editor.edit((g) => ({ ...g, parts: { ...g.parts, [part]: p } }))

  // The preview tempo follows the groove's suggested tempo when another groove is opened or it is changed.
  useEffect(() => setBpm(groove.bpm), [groove.id, groove.bpm])

  // Keep the loop in step with edits, tempo and intensity.
  useEffect(() => {
    perf?.preview.update({ groove, part, bpm, intensity })
  }, [perf, groove, part, bpm, intensity])

  // Stop the loop when leaving the editor. Switching part plays on, with the new part.
  useEffect(() => () => perf?.preview.stop(), [perf])

  // Playhead: what is being heard right now.
  useEffect(() => {
    if (!previewing || !perf) {
      setPlayhead(null)
      return
    }
    let raf = 0
    let last = ''
    const frame = (): void => {
      const pos = perf.preview.position()
      const key = pos ? `${pos.bar}:${pos.step}` : ''
      if (key !== last) {
        last = key
        setPlayhead(pos)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [previewing, perf])

  const toggle = (): void => {
    if (!perf) return
    if (previewing) perf.preview.stop()
    else if (!stageBusy) void perf.preview.play({ groove, part, bpm, intensity })
  }

  // Space plays/stops the loop, Esc always stops it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return
      if (e.key === 'Escape') perf?.preview.stop()
      if (e.key === ' ' && !e.repeat) {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const importMidi = async (file: File): Promise<void> => {
    try {
      const midi = parseMidi(await file.arrayBuffer())
      const maxBars = MULTI_BAR_PARTS.includes(part) ? MAX_PART_BARS : 1
      const result = midiToPattern(midi, groove, maxBars)
      setPattern(result.pattern)
      const extra = [
        result.unmapped && `${result.unmapped} note${result.unmapped === 1 ? '' : 's'} had no drum sound`,
        result.truncated && `${result.truncated} past bar ${maxBars} left out`,
        result.timeSignature && result.timeSignature !== groove.timeSignature && `the file is in ${result.timeSignature}, this groove is ${groove.timeSignature}`
      ].filter(Boolean)
      editor.setNotice({
        tone: 'info',
        text: `Imported ${result.placed} notes from ${file.name} into ${PART_LABEL[part]} (${result.pattern.bars} bar${result.pattern.bars === 1 ? '' : 's'}).${extra.length ? ` Note: ${extra.join('; ')}.` : ''}`
      })
    } catch (err) {
      editor.setNotice({ tone: 'error', text: `${file.name}: ${errorMessage(err)}` })
    }
  }

  const usedInstruments = new Set(pattern.tracks.map((t) => t.instrument))
  const tempo = (n: number): void => setBpm(Math.min(260, Math.max(30, n || groove.bpm)))

  return (
    <>
      <header className="pe-front">
        <i style={styleArt(groove.genre)} aria-hidden="true" />
        <button type="button" className="pe-play" data-on={previewing} onClick={toggle} disabled={!perf || (stageBusy && !previewing)} aria-label={previewing ? 'Stop' : 'Play loop'} title={stageBusy ? 'The Live Stage is playing' : 'Space'}><Icon name={previewing ? 'stop' : 'play'} size={30} className="fill-current" /></button>
        <div className="pe-title">
          <GrooveName editor={editor} renaming={renaming} onRenamed={() => setRenaming(false)} />
          <p>{groove.timeSignature} · {stageBusy ? 'The Live Stage is playing' : isBuiltInGroove(groove) ? 'Levora’s own: your first change makes a copy' : 'Yours, saved as you go'}</p>
        </div>
        <div className="pe-tempo">
          <button type="button" aria-label="Slower" onClick={() => tempo(bpm - 1)}><Icon name="minus" size={19} /></button>
          <label><input type="number" aria-label="Preview tempo" min={30} max={260} value={bpm} onChange={(e) => tempo(Number(e.target.value))} /><small>BPM</small></label>
          <button type="button" aria-label="Faster" onClick={() => tempo(bpm + 1)}><Icon name="plus" size={19} /></button>
          {bpm !== groove.bpm && <button type="button" className="pe-keep" title={`This groove is kept at ${groove.bpm}`} onClick={() => void editor.edit((g) => ({ ...g, bpm }))}>Keep</button>}
        </div>
        <div className="pe-force" role="group" aria-label="Preview intensity" title="How hard the band is playing">
          {LEVELS.map((n) => <button key={n} type="button" aria-label={`Intensity ${n}`} aria-pressed={intensity === n} data-on={n <= intensity} onClick={() => setIntensity(n)}><i /></button>)}
        </div>
        <GrooveMenu editor={editor} onRename={() => setRenaming(true)} onImport={() => midiInput.current?.click()} />
        <input ref={midiInput} type="file" accept=".mid,.midi,audio/midi" hidden aria-label="Import MIDI file" onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void importMidi(f)
        }} />
      </header>

      <PartTabs groove={groove} part={part} onPart={onPart} editor={editor} />

      <div className="pe-main">
        <section className="pe-paper" aria-label={PART_LABEL[part]}>
          <div className="pe-tools">
            <div className="pe-brush" role="group" aria-label="New note velocity">
              {VELOCITY_NAMES.map((n, i) => <button key={n} type="button" aria-pressed={velocity === i} title={`New notes are ${n.toLowerCase()}`} onClick={() => setVelocity(i)}><i style={{ height: `${VELOCITY_LEVELS[i] * 100}%` }} />{n}</button>)}
            </div>
            <label className="pe-pill"><Icon name="plus" size={17} />
              <select aria-label="Add instrument" value="" onChange={(e) => setPattern({ ...pattern, tracks: [...pattern.tracks, newTrack(groove, e.target.value as InstrumentId, pattern.bars)] })}>
                <option value="" disabled>Add a drum</option>
                {INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}{usedInstruments.has(i.id) ? ' (another row)' : ''}</option>)}
              </select></label>
            {MULTI_BAR_PARTS.includes(part) && (
              <label className="pe-pill"><select aria-label="Bars" value={pattern.bars} onChange={(e) => setPattern(resizePattern(groove, pattern, Number(e.target.value)))}>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? '1 bar' : `${n} bars`}</option>)}
              </select></label>
            )}
            <label className="pe-pill"><select aria-label="Copy from part" value="" onChange={(e) => {
              const from = groove.parts[e.target.value as PartId]
              if (!from) return
              const copy = clonePattern(from)
              setPattern(MULTI_BAR_PARTS.includes(part) ? copy : resizePattern(groove, copy, 1))
            }}>
              <option value="" disabled>Copy from…</option>
              {PART_IDS.filter((p) => p !== part && groove.parts[p]).map((p) => <option key={p} value={p}>{PART_LABEL[p]}</option>)}
            </select></label>
            <Sure key={`clear-${part}`} label="Clear" about="Takes every note off this part" onYes={() => setPattern({ ...pattern, tracks: pattern.tracks.map((t) => ({ ...t, steps: t.steps.map(() => 0) })) })} />
            {!REQUIRED_PARTS.includes(part) && <Sure key={`remove-${part}`} label="Remove part" about={`Takes the ${PART_LABEL[part].toLowerCase()} out of this groove`} onYes={() => void editor.edit((g) => {
              const parts = { ...g.parts }
              delete parts[part]
              return { ...g, parts }
            })} />}
          </div>
          <StepGrid key={part} groove={groove} pattern={pattern} intensity={intensity} newVelocity={VELOCITY_LEVELS[velocity]} playhead={playhead} onChange={setPattern} onAudition={(id, v) => perf?.engine.audition(id, v)} />
          <p className="pe-hint">Drag to paint. Shift-click a note to play it harder.</p>
        </section>

        <aside aria-label="Groove feel" className="mus-panel pe-side">
          <Side groove={groove} editor={editor} settings={settings} />
        </aside>
      </div>
    </>
  )
}

/** Asks once more, in place, before notes go. */
function Sure({ label, about, onYes }: { label: string; about: string; onYes(): void }) {
  const [sure, setSure] = useState(false)
  return <button type="button" className="pe-pill" data-sure={sure} title={about} onBlur={() => setSure(false)} onClick={() => { if (sure) onYes(); setSure(!sure) }}>{sure ? `${label}?` : label}</button>
}

/* ---------- the grid ---------- */

function StepGrid({
  groove,
  pattern,
  intensity,
  newVelocity,
  playhead,
  onChange,
  onAudition
}: {
  groove: Groove
  pattern: Pattern
  intensity: number
  newVelocity: number
  playhead: { bar: number; step: number } | null
  onChange(p: Pattern): void
  onAudition(id: InstrumentId, velocity: number): void
}) {
  const per = stepsPerBar(groove)
  const spb = groove.stepsPerBeat
  const group = isCompound(groove.timeSignature) ? 3 * spb : spb
  const paint = useRef<{ value: number } | null>(null)
  // Edits made during one drag, applied on top of the pattern so fast drags never lose cells.
  const draft = useRef<Pattern>(pattern)
  draft.current = pattern

  useEffect(() => {
    const up = (): void => {
      paint.current = null
    }
    window.addEventListener('pointerup', up)
    return () => window.removeEventListener('pointerup', up)
  }, [])

  const setCell = (row: number, idx: number, value: number): void => {
    const p = draft.current
    if (p.tracks[row].steps[idx] === value) return
    const tracks = p.tracks.map((t, i) => (i === row ? { ...t, steps: t.steps.map((v, j) => (j === idx ? value : v)) } : t))
    draft.current = { ...p, tracks }
    onChange(draft.current)
  }

  const updateTrack = (row: number, patch: Partial<Pattern['tracks'][number]>): void =>
    onChange({ ...pattern, tracks: pattern.tracks.map((t, i) => (i === row ? { ...t, ...patch } : t)) })

  // A part of several bars turns its own page as it plays.
  const paper = useRef<HTMLDivElement>(null)
  const nowBar = playhead?.bar
  useEffect(() => {
    const el = paper.current
    if (el && nowBar !== undefined && el.scrollWidth > el.clientWidth) el.scrollLeft = (nowBar / pattern.bars) * (el.scrollWidth - 220)
  }, [nowBar, pattern.bars])
  const now = playhead ? playhead.bar * per + playhead.step : -1

  if (pattern.tracks.length === 0) {
    return <div className="pe-empty"><Icon name="drum" size={44} /><strong>Nothing here yet</strong><span>Add a drum, or copy another part.</span></div>
  }

  return (
    <div className="pe-grid" ref={paper} onContextMenu={(e) => e.preventDefault()}>
      <table aria-label="Step grid" style={{ minWidth: 220 + pattern.bars * per * 27 }}>
        <thead>
          <tr>
            <td />
            {Array.from({ length: pattern.bars * per }, (_, i) => {
              const step = i % per
              return <th key={i} data-now={now === i}>{step % spb !== 0 ? '' : step === 0 && pattern.bars > 1 ? `${Math.floor(i / per) + 1}.1` : step / spb + 1}</th>
            })}
          </tr>
        </thead>
        <tbody>
          {pattern.tracks.map((track, row) => (
            <tr key={row} data-rest={intensity < track.minIntensity || intensity > track.maxIntensity}>
              <th scope="row">
                <div>
                  <button type="button" className="pe-drum" data-hit={now >= 0 && track.steps[now] > 0} aria-label={`Hear ${NAME[track.instrument]}`} onClick={() => onAudition(track.instrument, 0.8)}><DrumPicture id={track.instrument} /></button>
                  <span>
                    <select aria-label={`Row ${row + 1} instrument`} title="Change this drum" value={track.instrument} onChange={(e) => updateTrack(row, { instrument: e.target.value as InstrumentId })}>
                      {INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                    </select>
                    <IntensityRange label={NAME[track.instrument]} min={track.minIntensity} max={track.maxIntensity} onChange={(minIntensity, maxIntensity) => updateTrack(row, { minIntensity, maxIntensity })} />
                  </span>
                  <button type="button" className="pe-off" aria-label={`Remove ${NAME[track.instrument]} row`} title="Take this drum off" onClick={() => onChange({ ...pattern, tracks: pattern.tracks.filter((_, i) => i !== row) })}>×</button>
                </div>
              </th>
              {track.steps.map((v, i) => {
                const step = i % per
                const bar = Math.floor(i / per)
                return (
                  <td key={i} data-now={now === i} data-edge={step === 0 && i > 0 ? 'bar' : step % group === 0 && i > 0 ? 'beat' : undefined} data-shade={Math.floor(step / group) % 2 === 1}>
                    <button
                      type="button"
                      aria-label={`${NAME[track.instrument]}, bar ${bar + 1}, step ${step + 1}${v ? `, velocity ${Math.round(v * 100)}` : ', off'}`}
                      aria-pressed={v > 0}
                      onPointerDown={(e) => {
                        e.preventDefault()
                        if (e.button === 2 || e.shiftKey) {
                          if (v > 0) {
                            const next = VELOCITY_LEVELS.find((l) => l > v + 0.01) ?? VELOCITY_LEVELS[0]
                            setCell(row, i, next)
                            onAudition(track.instrument, next)
                          }
                          return
                        }
                        const value = v > 0 ? 0 : newVelocity
                        paint.current = { value }
                        setCell(row, i, value)
                        if (value) onAudition(track.instrument, value)
                      }}
                      onPointerEnter={() => {
                        if (paint.current) setCell(row, i, paint.current.value)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          e.stopPropagation()
                          setCell(row, i, v > 0 ? 0 : newVelocity)
                        }
                      }}
                    >{v > 0 && <i style={{ height: `${Math.max(22, v * 100)}%` }} />}</button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** When a drum joins in, as five bars from soft to full. Pressing an end one takes it off, any other moves the nearer end. */
function IntensityRange({ label, min, max, onChange }: { label: string; min: number; max: number; onChange(min: number, max: number): void }) {
  const press = (n: number): void => {
    if (n < min) onChange(n, max)
    else if (n > max) onChange(min, n)
    else if (min === max) return
    else if (n === min) onChange(min + 1, max)
    else if (n === max) onChange(min, max - 1)
    else if (n - min < max - n) onChange(n, max)
    else onChange(min, n)
  }
  return (
    <span className="pe-when" role="group" aria-label={`When ${label} plays`} title="When it joins in, from soft to full">
      {LEVELS.map((n) => <button key={n} type="button" aria-label={`${label} at intensity ${n}`} aria-pressed={n >= min && n <= max} onClick={() => press(n)}><i /></button>)}
    </span>
  )
}

/* ---------- the groove itself ---------- */

function Side({ groove, editor, settings }: { groove: Groove; editor: GrooveEditor; settings: ReturnType<typeof useSettings>['settings'] }) {
  const set = (patch: Partial<Groove>): void => void editor.edit((g) => ({ ...g, ...patch }))
  const swingable = groove.stepsPerBeat % 2 === 0
  const stage = useMemo(() => FEELS.map(([f]) => stageGrooveId(settings, groove.timeSignature, f, editor.grooves) === groove.id), [settings, groove.timeSignature, groove.id, editor.grooves])
  return (
    <>
      <div className="pe-stage" role="group" aria-label="On the Live Stage">
        <h3>The band plays it for</h3>
        {FEELS.map(([f, label], i) => (
          <button key={f} type="button" aria-pressed={stage[i]} title={`Plays when the stage is in ${groove.timeSignature} and set to ${label}`} onClick={() => void editor.useOnStage(groove, f)}>
            <Icon name={stage[i] ? 'check' : f === 'praise' ? 'spark' : 'wave'} size={20} />{label}
          </button>
        ))}
      </div>
      <Slide label="Swing" value={groove.swing} max={0.5} disabled={!swingable} show={!swingable ? 'Not on this grid' : groove.swing === 0 ? 'Straight' : `${Math.round(groove.swing * 200)}%`} onChange={(swing) => set({ swing })} />
      <Slide label="Loose timing" value={groove.humanizeMs} max={30} step={1} show={groove.humanizeMs ? `±${groove.humanizeMs} ms` : 'Exact'} onChange={(humanizeMs) => set({ humanizeMs })} />
      <Slide label="Loose touch" value={groove.humanizeVelocity} max={0.3} show={groove.humanizeVelocity ? `±${Math.round(groove.humanizeVelocity * 100)}` : 'Even'} onChange={(humanizeVelocity) => set({ humanizeVelocity })} />
      <div className="pe-style">
        <i style={styleArt(groove.genre)} aria-hidden="true" />
        <Field label="Style"><select aria-label="Style" value={groove.genre} onChange={(e) => set({ genre: e.target.value as GenreId })}>{GENRES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></Field>
      </div>
      <More label="More">
        <div className="pe-extra">
          <Field label="Kind"><select aria-label="Feel" value={groove.feel} onChange={(e) => set({ feel: e.target.value as Feel })}><option value="worship">Worship (gentle)</option><option value="praise">Praise (energetic)</option></select></Field>
          <Field label="Steps"><select aria-label="Grid resolution" value={groove.stepsPerBeat} onChange={(e) => void editor.edit((g) => regrid(g, Number(e.target.value) as StepsPerBeat))}>{STEPS_PER_BEAT.map((n) => <option key={n} value={n}>{gridName(groove.timeSignature, n)}</option>)}</select></Field>
          <Field label="Notes"><textarea aria-label="Description" rows={3} maxLength={240} value={groove.description} placeholder="Where it comes from, and when to use it" onChange={(e) => set({ description: e.target.value })} /></Field>
        </div>
      </More>
    </>
  )
}

function gridName(sig: TimeSignature, spb: number): string {
  const compound = sig.endsWith('/8')
  const base = compound ? 8 : 4
  const names: Record<number, string> = { 4: 'quarter', 8: 'eighth', 12: 'eighth-triplet', 16: 'sixteenth', 24: 'sixteenth-triplet', 32: 'thirty-second', 48: 'triplet' }
  const n = base * spb
  return `${spb} per beat (${names[n] ?? `1/${n}`} notes)`
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="pe-field"><small>{label}</small>{children}</label>
}

function Slide({ label, value, max, step = 0.01, disabled, show, onChange }: { label: string; value: number; max: number; step?: number; disabled?: boolean; show: string; onChange(v: number): void }) {
  return (
    <label className="pe-slide"><span><strong>{label}</strong>{show}</span>
      <input type="range" aria-label={label} aria-valuetext={show} min={0} max={max} step={step} value={value} disabled={disabled} style={{ '--at': `${(value / max) * 100}%` } as CSSProperties} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}
