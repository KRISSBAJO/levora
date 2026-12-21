import { useState } from 'react'
import { PART_IDS, PART_LABEL, isBuiltInGroove, type Feel, type Groove } from '@shared/groove'
import { TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import { Icon } from '../components/Icon'
import { useGrooves, usePerformance, usePreviewPlaying, useStageTransport } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'
import type { RouteId } from '../navigation'
import { setEditGroove } from './selection'
import { stageGrooveId } from './useGrooveEditor'

const SIG_USE: Record<TimeSignature, string> = {
  '4/4': 'Praise and contemporary worship',
  '3/4': 'Hymns and traditional worship',
  '6/8': 'African worship and gospel',
  '12/8': 'Gospel ballads and blues',
  '2/4': 'March and traditional praise'
}

/** Every groove on this computer, by time signature: hear it, put it on stage, edit it. */
export function GrooveLibrary({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { grooves } = useGrooves()
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const previewing = usePreviewPlaying()
  const transport = useStageTransport()
  const [filter, setFilter] = useState<TimeSignature | 'all'>('all')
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
    void perf.preview.play({ groove: g, part: 'mainA', bpm: g.bpm, intensity: 3 })
  }

  const useOnStage = (g: Groove, feel: Feel): void => {
    if (!settings) return
    const slots = structuredClone(settings.grooveSlots)
    slots[g.timeSignature][feel] = g.id
    void update({ grooveSlots: slots })
  }

  const edit = (g: Groove): void => {
    perf?.preview.stop()
    setEditGroove(g.id)
    onNavigate('pattern-editor')
  }

  const sigs = filter === 'all' ? TIME_SIGNATURES : [filter]

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 lg:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Groove Library</h1>
          <p className="mt-2 text-muted">
            Choose what the drummer plays for Worship and Praise in each time signature. Changes reach the stage on the next bar.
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

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Time signature">
        {(['all', ...TIME_SIGNATURES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={filter === s}
            onClick={() => setFilter(s)}
            className={`min-h-10 rounded-xl px-4 text-sm font-semibold ${filter === s ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
          >
            {s === 'all' ? 'All' : s}
          </button>
        ))}
      </div>

      {transport !== 'stopped' && (
        <p className="mt-4 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2.5 text-sm">
          The Live Stage is playing, so previews are off. You can still change grooves: the drummer switches on the next bar.
        </p>
      )}

      {sigs.map((sig) => {
        const list = grooves.filter((g) => g.timeSignature === sig)
        return (
          <section key={sig} className="mt-8">
            <h2 className="flex items-baseline gap-3">
              <span className="text-xl font-semibold">{sig}</span>
              <span className="text-sm text-muted">{SIG_USE[sig]}</span>
            </h2>
            <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((g) => {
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
                        <div className="truncate font-semibold">{g.name}</div>
                        <div className="text-sm text-muted">
                          {g.feel === 'praise' ? 'Praise' : 'Worship'} · {g.bpm} BPM{isBuiltInGroove(g) ? ' · built-in' : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {PART_IDS.filter((p) => g.parts[p] && g.parts[p]!.tracks.length > 0).map((p) => (
                        <span key={p} className="rounded-md bg-raised px-1.5 py-0.5 text-[11px] text-muted">
                          {PART_LABEL[p]}
                        </span>
                      ))}
                    </div>
                    <div className="mt-auto flex flex-wrap gap-2">
                      {(['worship', 'praise'] as Feel[]).map((f) => {
                        const on = stageGrooveId(settings, sig, f, grooves) === g.id
                        return (
                          <button
                            key={f}
                            type="button"
                            aria-pressed={on}
                            onClick={() => useOnStage(g, f)}
                            className={`min-h-9 flex-1 rounded-lg px-2 text-xs font-semibold ${on ? 'bg-ok/15 text-ok' : 'border border-line hover:bg-raised'}`}
                          >
                            {on ? `✓ ${f === 'praise' ? 'Praise' : 'Worship'}` : `Use for ${f === 'praise' ? 'Praise' : 'Worship'}`}
                          </button>
                        )
                      })}
                      <button
                        type="button"
                        onClick={() => edit(g)}
                        className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-raised"
                      >
                        Edit
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      <p className="mt-10 text-sm text-muted">
        The built-in grooves are a starting set written for Levora. The curated African and international library arrives in
        Phase 6.
      </p>
    </div>
  )
}
