import { useState } from 'react'
import { formatDuration, type PerformanceRecord } from '@shared/setlist'
import { useLibrary } from './LibraryContext'
import { Empty, buttonClass } from './ui'

const ENDED: Record<PerformanceRecord['endedBy'], string> = { ending: 'Ending', stop: 'Stopped', panic: 'Panic' }

/** Everything played on the Live Stage (rehearsals are not recorded). */
export function HistoryTab() {
  const lib = useLibrary()
  const [confirm, setConfirm] = useState(false)
  const rows = lib.history
  if (rows.length === 0) {
    return (
      <Empty title="Nothing played yet.">
        Each song played on the Live Stage is listed here with its service, length, tempo and how it ended. Rehearsals are not
        recorded.
      </Empty>
    )
  }
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(r.title, (counts.get(r.title) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  const panics = rows.filter((r) => r.endedBy === 'panic').length

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_18rem]">
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Performance history</caption>
          <thead className="bg-surface text-[11px] uppercase tracking-[0.14em] text-muted">
            <tr>
              <th className="px-3 py-2 font-semibold">When</th>
              <th className="px-3 py-2 font-semibold">Song</th>
              <th className="px-3 py-2 font-semibold">Service</th>
              <th className="px-3 py-2 text-right font-semibold">Length</th>
              <th className="px-3 py-2 text-right font-semibold">Tempo</th>
              <th className="px-3 py-2 font-semibold">Ended</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-3 py-2 text-muted tabular-nums">
                  {new Date(r.startedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                </td>
                <td className="px-3 py-2 font-semibold">{r.title}</td>
                <td className="px-3 py-2 text-muted">{r.setlistName || '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatDuration(r.seconds)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.bpm}</td>
                <td className={`px-3 py-2 ${r.endedBy === 'panic' ? 'text-danger' : 'text-muted'}`}>{ENDED[r.endedBy]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <aside className="flex flex-col gap-4">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Most played</h3>
          <ol className="mt-2 flex flex-col gap-1 text-sm">
            {top.map(([title, n]) => (
              <li key={title} className="flex justify-between gap-2">
                <span className="truncate">{title}</span>
                <span className="text-muted tabular-nums">{n}×</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted">
            {rows.length} performance{rows.length === 1 ? '' : 's'}
            {panics ? ` · ${panics} ended with Panic` : ''}
          </p>
        </div>
        {confirm ? (
          <div className="flex flex-col gap-2 text-sm">
            Clear the whole history? This cannot be undone.
            <div className="flex gap-2">
              <button type="button" className={`${buttonClass} border-danger text-danger`} onClick={() => void lib.clearHistory().then(() => setConfirm(false))}>
                Clear history
              </button>
              <button type="button" className={buttonClass} onClick={() => setConfirm(false)}>
                Keep
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={buttonClass} onClick={() => setConfirm(true)}>
            Clear history…
          </button>
        )}
      </aside>
    </div>
  )
}
