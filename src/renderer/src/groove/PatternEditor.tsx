import { useEffect, useRef, useState, type ReactNode } from 'react'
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
import { usePerformance, usePreviewPlaying, useStageTransport } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'
import { errorMessage } from '../ipcError'
import { stageGrooveId, useGrooveEditor, type GrooveEditor } from './useGrooveEditor'

const NAME = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.name])) as Record<InstrumentId, string>
const VELOCITY_LEVELS = [0.35, 0.6, 0.8, 1]
const VELOCITY_NAMES = ['Ghost', 'Soft', 'Normal', 'Accent']

/** Pattern Editor: build and edit grooves on a step grid, hear them loop, import MIDI. */
export function PatternEditor() {
  const editor = useGrooveEditor()
  const { groove, notice } = editor
  const [part, setPart] = useState<PartId>('mainA')

  useEffect(() => {
    if (groove && !groove.parts[part]) setPart('mainA')
  }, [groove, part])

  if (!groove) return <div className="p-8 text-muted">Loading grooves…</div>
  const pattern = groove.parts[part] ?? groove.parts.mainA!

  return (
    <div className="flex h-full min-h-[680px] flex-col gap-4 p-4 lg:p-5">
      <GrooveBar editor={editor} />
      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-3 rounded-xl border px-4 py-2.5 text-sm ${
            notice.tone === 'error' ? 'border-danger/40 text-danger' : 'border-accent/40 bg-accent-soft text-text'
          }`}
        >
          <span className="flex-1">{notice.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => editor.setNotice(null)} className="text-muted hover:text-text">
            ×
          </button>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px] gap-4">
        <section className="flex min-h-0 min-w-0 flex-col gap-3 rounded-3xl border border-line bg-surface p-4">
          <PartTabs groove={groove} part={part} onPart={setPart} editor={editor} />
          <PartEditor key={part} groove={groove} part={part} pattern={pattern} editor={editor} />
        </section>
        <FeelPanel groove={groove} editor={editor} />
      </div>
    </div>
  )
}

/* ---------- groove bar ---------- */

function GrooveBar({ editor }: { editor: GrooveEditor }) {
  const { groove, grooves } = editor
  const { settings } = useSettings()
  const [renaming, setRenaming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [newSig, setNewSig] = useState<TimeSignature | ''>('')
  if (!groove) return null
  const builtIn = isBuiltInGroove(groove)
  const onStage = (['worship', 'praise'] as const).filter((f) => stageGrooveId(settings, groove.timeSignature, f, grooves) === groove.id)

  return (
    <header className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
      <Icon name="metronome" className="text-accent" />
      {renaming ? (
        <input
          autoFocus
          aria-label="Groove name"
          defaultValue={groove.name}
          onBlur={(e) => {
            const name = e.target.value.trim()
            if (name && name !== groove.name) void editor.edit((g) => ({ ...g, name: name.slice(0, 80) }))
            setRenaming(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') setRenaming(false)
          }}
          className="h-10 w-72 rounded-xl border border-accent bg-raised px-3 font-semibold"
        />
      ) : (
        <select
          aria-label="Groove"
          value={groove.id}
          onChange={(e) => void editor.open(e.target.value)}
          className="h-10 max-w-80 rounded-xl border border-line bg-raised px-3 font-semibold"
        >
          {/* Your grooves first, then the library by style. */}
          {[
            { key: 'mine', label: 'My grooves', list: grooves.filter((g) => !isBuiltInGroove(g)) },
            ...GENRES.map((genre) => ({
              key: genre.id,
              label: genre.label,
              list: grooves.filter((g) => isBuiltInGroove(g) && g.genre === genre.id)
            }))
          ]
            .filter((group) => group.list.length > 0)
            .map((group) => (
              <optgroup key={group.key} label={group.label}>
                {group.list.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </optgroup>
            ))}
        </select>
      )}
      <span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold tabular-nums">{groove.timeSignature}</span>
      {builtIn && <span className="text-xs text-muted">Built-in · your first change makes a copy</span>}
      {onStage.length > 0 && (
        <span className="rounded-full bg-ok/15 px-2.5 py-1 text-xs font-semibold text-ok">
          On stage for {onStage.map((f) => (f === 'praise' ? 'Praise' : 'Worship')).join(' and ')}
        </span>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {newSig ? (
          <>
            <span className="text-sm text-muted">New {newSig} groove:</span>
            {(['worship', 'praise'] as const).map((f) => (
              <BarButton
                key={f}
                onClick={() => {
                  setNewSig('')
                  void editor.newGroove(newSig, f)
                }}
              >
                {f === 'praise' ? 'Praise' : 'Worship'}
              </BarButton>
            ))}
            <BarButton onClick={() => setNewSig('')}>Cancel</BarButton>
          </>
        ) : (
          <select
            aria-label="New groove"
            value=""
            onChange={(e) => setNewSig(e.target.value as TimeSignature)}
            className="h-10 rounded-xl border border-line bg-transparent px-3 text-sm font-semibold hover:bg-raised"
          >
            <option value="" disabled>
              New…
            </option>
            {TIME_SIGNATURES.map((s) => (
              <option key={s} value={s}>
                New {s} groove
              </option>
            ))}
          </select>
        )}
        <BarButton onClick={() => void editor.duplicate()}>Duplicate</BarButton>
        <BarButton disabled={builtIn} onClick={() => setRenaming(true)}>
          Rename
        </BarButton>
        {confirmDelete ? (
          <>
            <BarButton
              danger
              onClick={() => {
                setConfirmDelete(false)
                void editor.remove()
              }}
            >
              Delete "{groove.name}"
            </BarButton>
            <BarButton onClick={() => setConfirmDelete(false)}>Cancel</BarButton>
          </>
        ) : (
          <BarButton disabled={builtIn} onClick={() => setConfirmDelete(true)}>
            Delete
          </BarButton>
        )}
      </div>
    </header>
  )
}

/* ---------- parts ---------- */

function PartTabs({ groove, part, onPart, editor }: { groove: Groove; part: PartId; onPart(p: PartId): void; editor: GrooveEditor }) {
  return (
    <div role="tablist" aria-label="Parts" className="flex flex-wrap gap-1.5">
      {PART_IDS.map((id) => {
        const p = groove.parts[id]
        if (!p) {
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                // A new optional part starts as a copy of Main A (a long fill, of the short fill).
                void editor.edit((g) => ({
                  ...g,
                  parts: { ...g.parts, [id]: clonePattern((id === 'fillLong' ? g.parts.fill : g.parts.mainA) ?? g.parts.mainA!) }
                }))
                onPart(id)
              }}
              className="min-h-10 rounded-xl border border-dashed border-line px-3 text-sm text-muted hover:text-text"
            >
              + {PART_LABEL[id]}
            </button>
          )
        }
        const notes = p.tracks.reduce((n, t) => n + t.steps.filter((v) => v > 0).length, 0)
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={part === id}
            onClick={() => onPart(id)}
            className={`min-h-10 rounded-xl px-3 text-sm font-semibold ${
              part === id ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'
            }`}
          >
            {PART_LABEL[id]}
            <span className={`ml-2 text-xs font-normal tabular-nums ${part === id ? '' : 'text-muted'}`}>
              {p.bars > 1 ? `${p.bars} bars · ` : ''}
              {notes}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function PartEditor({ groove, part, pattern, editor }: { groove: Groove; part: PartId; pattern: Pattern; editor: GrooveEditor }) {
  const perf = usePerformance()
  const transport = useStageTransport()
  const previewing = usePreviewPlaying()
  const [bpm, setBpm] = useState(groove.bpm)
  const [intensity, setIntensity] = useState(3)
  const [velocity, setVelocity] = useState(2)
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

  // Stop the loop when leaving the editor or switching part.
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

  return (
    <>
      {/* Part toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <button
          type="button"
          onClick={toggle}
          disabled={!perf || (stageBusy && !previewing)}
          title={stageBusy ? 'The Live Stage is playing' : 'Space'}
          className={`flex min-h-11 min-w-28 items-center justify-center gap-2 rounded-xl px-4 font-semibold disabled:opacity-40 ${
            previewing ? 'bg-ok text-white' : 'bg-accent text-accent-ink'
          }`}
        >
          <Icon name={previewing ? 'stop' : 'play'} size={18} /> {previewing ? 'Stop' : 'Play loop'}
        </button>
        <label className="flex items-center gap-2 text-sm text-muted">
          Tempo
          <input
            type="number"
            aria-label="Preview tempo"
            min={30}
            max={260}
            value={bpm}
            onChange={(e) => setBpm(Math.min(260, Math.max(30, Number(e.target.value) || groove.bpm)))}
            className="h-10 w-20 rounded-xl border border-line bg-raised px-2 text-center font-semibold text-text tabular-nums"
          />
        </label>
        <div className="flex items-center gap-1 text-sm text-muted" role="group" aria-label="Preview intensity">
          <span className="mr-1">Intensity</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={intensity === n}
              onClick={() => setIntensity(n)}
              className={`size-9 rounded-lg text-sm font-semibold ${intensity === n ? 'bg-accent text-accent-ink' : 'border border-line text-text hover:bg-raised'}`}
            >
              {n}
            </button>
          ))}
        </div>
        {stageBusy && <span className="text-xs text-accent">Live Stage is playing: preview paused</span>}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {MULTI_BAR_PARTS.includes(part) && (
            <label className="flex items-center gap-2 text-sm text-muted">
              Bars
              <select
                aria-label="Bars"
                value={pattern.bars}
                onChange={(e) => setPattern(resizePattern(groove, pattern, Number(e.target.value)))}
                className="h-10 rounded-xl border border-line bg-raised px-2 font-semibold text-text"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          <select
            aria-label="Copy from part"
            value=""
            onChange={(e) => {
              const from = groove.parts[e.target.value as PartId]
              if (!from) return
              const copy = clonePattern(from)
              setPattern(MULTI_BAR_PARTS.includes(part) ? copy : resizePattern(groove, copy, 1))
            }}
            className="h-10 rounded-xl border border-line bg-transparent px-2 text-sm font-semibold hover:bg-raised"
          >
            <option value="" disabled>
              Copy from…
            </option>
            {PART_IDS.filter((p) => p !== part && groove.parts[p]).map((p) => (
              <option key={p} value={p}>
                {PART_LABEL[p]}
              </option>
            ))}
          </select>
          <SmallButton onClick={() => setPattern({ ...pattern, tracks: pattern.tracks.map((t) => ({ ...t, steps: t.steps.map(() => 0) })) })}>
            Clear
          </SmallButton>
          {!REQUIRED_PARTS.includes(part) && (
            <SmallButton
              onClick={() =>
                void editor.edit((g) => {
                  const parts = { ...g.parts }
                  delete parts[part]
                  return { ...g, parts }
                })
              }
            >
              Remove part
            </SmallButton>
          )}
          <SmallButton onClick={() => midiInput.current?.click()}>
            <Icon name="folder" size={16} /> Import MIDI…
          </SmallButton>
          <input
            ref={midiInput}
            type="file"
            accept=".mid,.midi,audio/midi"
            hidden
            aria-label="Import MIDI file"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void importMidi(f)
            }}
          />
        </div>
      </div>

      <StepGrid
        groove={groove}
        pattern={pattern}
        intensity={intensity}
        newVelocity={VELOCITY_LEVELS[velocity]}
        playhead={playhead}
        onChange={setPattern}
        onAudition={(id, v) => perf?.engine.audition(id, v)}
      />

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
        <select
          aria-label="Add instrument"
          value=""
          onChange={(e) => {
            const id = e.target.value as InstrumentId
            setPattern({ ...pattern, tracks: [...pattern.tracks, newTrack(groove, id, pattern.bars)] })
          }}
          className="h-10 rounded-xl border border-dashed border-line bg-transparent px-3 font-semibold hover:bg-raised"
        >
          <option value="" disabled>
            + Add instrument
          </option>
          {INSTRUMENTS.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
              {usedInstruments.has(i.id) ? ' (another row)' : ''}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1" role="group" aria-label="New note velocity">
          <span className="mr-1 text-muted">New notes</span>
          {VELOCITY_NAMES.map((n, i) => (
            <button
              key={n}
              type="button"
              aria-pressed={velocity === i}
              onClick={() => setVelocity(i)}
              className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold ${velocity === i ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
            >
              {n}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-muted">
          Click or drag to add and remove notes · right-click or Shift-click a note to change its velocity · Space plays, Esc stops
        </span>
      </div>
    </>
  )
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

  if (pattern.tracks.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line p-10 text-center text-muted">
        <span className="font-semibold text-text">This part is empty</span>
        <span className="text-sm">Add an instrument below, copy another part, or import a MIDI file.</span>
      </div>
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto" onContextMenu={(e) => e.preventDefault()}>
      <table className="border-separate border-spacing-0" aria-label="Step grid">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-surface" />
            {Array.from({ length: pattern.bars * per }, (_, i) => {
              const step = i % per
              const isBeat = step % spb === 0
              return (
                <th
                  key={i}
                  className={`h-6 text-center text-[10px] font-semibold tabular-nums ${
                    playhead && playhead.bar * per + playhead.step === i ? 'text-accent' : 'text-muted'
                  }`}
                >
                  {isBeat ? (step === 0 && pattern.bars > 1 ? `${Math.floor(i / per) + 1}.1` : step / spb + 1) : ''}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {pattern.tracks.map((track, row) => {
            const active = intensity >= track.minIntensity && intensity <= track.maxIntensity
            return (
              <tr key={row} className={active ? '' : 'opacity-40'}>
                <th scope="row" className="sticky left-0 z-10 bg-surface pr-3 text-left font-normal">
                  <div className="flex items-center gap-1.5 py-0.5">
                    <button
                      type="button"
                      aria-label={`Hear ${NAME[track.instrument]}`}
                      onClick={() => onAudition(track.instrument, 0.8)}
                      className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-text"
                    >
                      <Icon name="play" size={12} />
                    </button>
                    <select
                      aria-label={`Row ${row + 1} instrument`}
                      value={track.instrument}
                      onChange={(e) => updateTrack(row, { instrument: e.target.value as InstrumentId })}
                      className="h-8 w-32 rounded-lg border border-line bg-raised px-1.5 text-sm font-semibold"
                    >
                      {INSTRUMENTS.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                    <IntensityRange
                      label={NAME[track.instrument]}
                      min={track.minIntensity}
                      max={track.maxIntensity}
                      onChange={(minIntensity, maxIntensity) => updateTrack(row, { minIntensity, maxIntensity })}
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${NAME[track.instrument]} row`}
                      onClick={() => onChange({ ...pattern, tracks: pattern.tracks.filter((_, i) => i !== row) })}
                      className="flex size-7 items-center justify-center rounded-md text-muted hover:text-danger"
                    >
                      ×
                    </button>
                  </div>
                </th>
                {track.steps.map((v, i) => {
                  const step = i % per
                  const bar = Math.floor(i / per)
                  const here = playhead && playhead.bar === bar && playhead.step === step
                  const edge = step === 0 ? (i === 0 ? '' : 'border-l-2 border-l-muted/60') : step % group === 0 ? 'border-l border-l-line' : ''
                  const shade = Math.floor(step / group) % 2 === 1 ? 'bg-raised/40' : ''
                  return (
                    <td key={i} className={`p-0.5 ${edge} ${shade}`}>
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
                        className={`relative block h-8 w-6 overflow-hidden rounded-md border ${
                          here ? 'border-accent' : 'border-line'
                        } ${v > 0 ? 'bg-accent/15' : 'bg-bg/50 hover:bg-raised'}`}
                      >
                        {v > 0 && <span className="absolute inset-x-0 bottom-0 bg-accent" style={{ height: `${Math.max(18, v * 100)}%` }} />}
                      </button>
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function IntensityRange({ label, min, max, onChange }: { label: string; min: number; max: number; onChange(min: number, max: number): void }) {
  const opts = [1, 2, 3, 4, 5]
  return (
    <span className="flex items-center text-xs text-muted" title="Plays at these intensities">
      <select
        aria-label={`${label} from intensity`}
        value={min}
        onChange={(e) => {
          const n = Number(e.target.value)
          onChange(n, Math.max(n, max))
        }}
        className="h-8 rounded-l-lg border border-line bg-raised px-1 tabular-nums"
      >
        {opts.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      <select
        aria-label={`${label} to intensity`}
        value={max}
        onChange={(e) => {
          const n = Number(e.target.value)
          onChange(Math.min(min, n), n)
        }}
        className="h-8 rounded-r-lg border border-l-0 border-line bg-raised px-1 tabular-nums"
      >
        {opts.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </span>
  )
}

/* ---------- feel panel ---------- */

function FeelPanel({ groove, editor }: { groove: Groove; editor: GrooveEditor }) {
  const { grooves } = editor
  const set = (patch: Partial<Groove>): void => void editor.edit((g) => ({ ...g, ...patch }))
  const { settings } = useSettings()
  const swingable = groove.stepsPerBeat % 2 === 0
  return (
    <aside aria-label="Groove feel" className="flex min-h-0 flex-col gap-5 overflow-y-auto rounded-3xl border border-line bg-surface p-5">
      <div>
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">On the Live Stage</h2>
        <p className="mt-1 text-xs text-muted">
          Plays when the stage is in {groove.timeSignature} and set to that feel. Changes are heard from the next bar.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(['worship', 'praise'] as Feel[]).map((f) => {
            const on = stageGrooveId(settings, groove.timeSignature, f, grooves) === groove.id
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => void editor.useOnStage(groove, f)}
                className={`min-h-11 rounded-xl text-sm font-semibold ${on ? 'bg-ok/15 text-ok' : 'border border-line hover:bg-raised'}`}
              >
                {on ? '✓ ' : 'Use for '}
                {f === 'praise' ? 'Praise' : 'Worship'}
              </button>
            )
          })}
        </div>
      </div>

      <Field label="Feel">
        <select
          aria-label="Feel"
          value={groove.feel}
          onChange={(e) => set({ feel: e.target.value as Feel })}
          className="h-10 w-full rounded-xl border border-line bg-raised px-3 font-semibold"
        >
          <option value="worship">Worship (gentle)</option>
          <option value="praise">Praise (energetic)</option>
        </select>
      </Field>

      <Field label="Style">
        <select
          aria-label="Style"
          value={groove.genre}
          onChange={(e) => set({ genre: e.target.value as GenreId })}
          className="h-10 w-full rounded-xl border border-line bg-raised px-3 font-semibold"
        >
          {GENRES.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Description">
        <textarea
          aria-label="Description"
          rows={3}
          maxLength={240}
          value={groove.description}
          placeholder="Where it comes from, and when to use it"
          onChange={(e) => set({ description: e.target.value })}
          className="w-full resize-none rounded-xl border border-line bg-raised px-3 py-2 text-sm"
        />
      </Field>

      <Field label="Suggested tempo">
        <input
          type="number"
          aria-label="Suggested tempo"
          min={30}
          max={260}
          value={groove.bpm}
          onChange={(e) => set({ bpm: Math.min(260, Math.max(30, Number(e.target.value) || groove.bpm)) })}
          className="h-10 w-full rounded-xl border border-line bg-raised px-3 font-semibold tabular-nums"
        />
      </Field>

      <Field label="Grid">
        <select
          aria-label="Grid resolution"
          value={groove.stepsPerBeat}
          onChange={(e) => void editor.edit((g) => regrid(g, Number(e.target.value) as StepsPerBeat))}
          className="h-10 w-full rounded-xl border border-line bg-raised px-3 font-semibold"
        >
          {STEPS_PER_BEAT.map((n) => (
            <option key={n} value={n}>
              {gridName(groove.timeSignature, n)}
            </option>
          ))}
        </select>
      </Field>

      <Slider
        label="Swing"
        value={groove.swing}
        max={0.5}
        disabled={!swingable}
        format={(v) => (!swingable ? 'n/a' : v === 0 ? 'Straight' : `${Math.round(v * 200)}%`)}
        onChange={(swing) => set({ swing })}
      />
      <Slider label="Humanize timing" value={groove.humanizeMs} max={30} step={1} format={(v) => (v ? `±${v} ms` : 'Off')} onChange={(humanizeMs) => set({ humanizeMs })} />
      <Slider
        label="Humanize velocity"
        value={groove.humanizeVelocity}
        max={0.3}
        format={(v) => (v ? `±${Math.round(v * 100)}` : 'Off')}
        onChange={(humanizeVelocity) => set({ humanizeVelocity })}
      />
      <p className="text-xs text-muted">
        Rows play only inside their intensity range (shown next to each instrument), so one groove grows from soft to full.
        At intensity 4 and 5 the drummer switches to Main B when the groove has one.
      </p>
    </aside>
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
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{label}</span>
      {children}
    </label>
  )
}

function Slider(props: {
  label: string
  value: number
  max: number
  step?: number
  disabled?: boolean
  format(v: number): string
  onChange(v: number): void
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="flex justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{props.label}</span>
        <span className="font-semibold tabular-nums">{props.format(props.value)}</span>
      </span>
      <input
        type="range"
        aria-label={props.label}
        min={0}
        max={props.max}
        step={props.step ?? 0.01}
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="accent-[var(--accent)] disabled:opacity-40"
      />
    </label>
  )
}

function BarButton({ children, onClick, disabled, danger }: { children: ReactNode; onClick(): void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-h-10 rounded-xl px-3 text-sm font-semibold disabled:opacity-35 ${danger ? 'bg-danger text-white' : 'border border-line hover:bg-raised'}`}
    >
      {children}
    </button>
  )
}

function SmallButton({ children, onClick }: { children: ReactNode; onClick(): void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-10 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised">
      {children}
    </button>
  )
}
