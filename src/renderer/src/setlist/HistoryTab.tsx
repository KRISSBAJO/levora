import { useState } from 'react'
import { formatDuration, type PerformanceRecord } from '@shared/setlist'
import { useLibrary } from './LibraryContext'
import { Icon } from '../components/Icon'
import { cover } from './covers'
import { Empty } from './ui'

const ENDED: Record<PerformanceRecord['endedBy'], string> = { ending: 'Ending', stop: 'Stopped', panic: 'Panic' }

/** Everything played on the Live Stage (rehearsals are not recorded). */
export function HistoryTab() {
  const lib = useLibrary()
  const [confirm, setConfirm] = useState(false)
  const rows = lib.history
  if (rows.length === 0) {
    return (
      <Empty title="Nothing played yet.">Songs you play on the Live Stage appear here.</Empty>
    )
  }
  const counts = new Map<string, number>()
  for (const r of rows) counts.set(r.title, (counts.get(r.title) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  const ids = new Map(rows.map((r) => [r.title, r.songId || r.title]))

  return (
    <div className="sl-stack">
      <ol className="sl-cards" data-small aria-label="Most played">
        {top.map(([title, n]) => (
          <li key={title}><div style={cover(ids.get(title)!)}><b>{n}×</b><span><strong>{title}</strong></span></div></li>
        ))}
      </ol>
      <ul className="sl-log" aria-label="Performance history">
        {rows.map((r) => (
          <li key={r.id}>
            <i style={cover(r.songId || r.title)} aria-hidden="true" />
            <span><strong>{r.title}</strong><small>{r.setlistName || 'Free play'}</small></span>
            <small>{new Date(r.startedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small>
            <small>{formatDuration(r.seconds)}</small>
            <small>{r.bpm} BPM</small>
            <small data-panic={r.endedBy === 'panic' || undefined}>{ENDED[r.endedBy]}</small>
          </li>
        ))}
      </ul>
      <div className="sl-foot">
        {confirm ? (
          <span>
            This cannot be undone.
            <button type="button" data-danger onClick={() => void lib.clearHistory().then(() => setConfirm(false))}>Clear history</button>
            <button type="button" onClick={() => setConfirm(false)}>Keep</button>
          </span>
        ) : <button type="button" onClick={() => setConfirm(true)}><Icon name="close" size={17} />Clear history…</button>}
      </div>
    </div>
  )
}
