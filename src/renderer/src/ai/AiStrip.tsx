import { describeAction } from '@shared/ai/director'
import { useSettings } from '../settings/SettingsContext'
import { useAi, useDirector, useListening } from './AiContext'

const pct = (n: number): string => `${Math.round(n * 100)} %`

/**
 * The AI on the Live Stage: what it hears, what it suggests (one tap to
 * accept), what it just did, and an Off switch that always works.
 */
export function AiStrip() {
  const ai = useAi()
  const { settings } = useSettings()
  const d = useDirector()
  const { snap } = useListening()
  const mode = settings?.ai.mode ?? 'off'
  if (!ai || mode === 'off') return null
  const lastAuto = d.log.find((l) => l.kind === 'auto' && Date.now() - l.at < 6000)
  return (
    <div role="region" aria-label="AI drummer" className="flex min-h-11 items-center gap-2 overflow-hidden rounded-xl border border-line bg-surface px-2 py-1.5 text-sm">
      <span className="shrink-0 rounded-lg bg-accent-soft px-2 py-1 text-xs font-bold uppercase tracking-wider text-accent">
        AI · {mode === 'auto' ? 'Auto' : 'Suggest'}
      </span>
      {d.dormant ? (
        <span className="text-muted">Paused after Stop or Panic. It wakes when you play.</span>
      ) : (
        snap && (
          <span className="shrink-0 text-xs text-muted tabular-nums" title="What the AI hears">
            {snap.active ? `Hears ${snap.tempo && snap.tempo.confidence >= 0.5 ? `${Math.round(snap.tempo.bpm)} BPM · ` : ''}energy ${snap.energyLevel}/5` : 'Hears nothing'}
          </span>
        )
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto" aria-live="polite">
        {d.suggestions.map((s) => (
          <span key={s.id} className="flex shrink-0 items-center gap-1 rounded-lg border border-accent/50 bg-bg/50 py-0.5 pl-2 pr-0.5">
            <span className="font-semibold">{s.label}</span>
            <span className="hidden max-w-[16rem] truncate text-xs text-muted xl:inline" title={`${s.reason} · ${pct(s.confidence)} sure`}>
              {s.reason}
            </span>
            <button type="button" onPointerDown={() => ai.accept(s.id)} className="min-h-8 rounded-md bg-accent px-2.5 text-xs font-bold text-accent-ink">
              Do it
            </button>
            <button type="button" aria-label={`Dismiss ${s.label}`} onClick={() => ai.dismiss(s.id)} className="min-h-8 rounded-md px-2 text-muted hover:text-text">
              ✕
            </button>
          </span>
        ))}
        {!d.suggestions.length && lastAuto && <span className="truncate text-xs text-accent">Did: {lastAuto.text}</span>}
        {!d.suggestions.length && !lastAuto && ai.lastCue && Date.now() - ai.lastCue.at < 6000 && (
          <span className="truncate text-xs text-muted">
            Heard “{ai.lastCue.heard}” → {describeAction(ai.lastCue.cue.action)}
          </span>
        )}
      </div>
      <button type="button" onPointerDown={() => ai.turnOff()} className="min-h-8 shrink-0 rounded-lg border border-line px-3 text-xs font-bold hover:bg-raised">
        AI off
      </button>
    </div>
  )
}
