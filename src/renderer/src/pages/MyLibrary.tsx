import { useCallback, useEffect, useState } from 'react'
import { isBuiltIn, kitSampleIds, type Kit, type SampleInfo } from '@shared/kit'
import { bridge } from '../bridge'
import { errorMessage } from '../ipcError'
import { Icon } from '../components/Icon'
import { useSettings } from '../settings/SettingsContext'
import type { RouteId } from '../navigation'

/** Everything imported and saved on this computer: samples and kits. */
export function MyLibrary({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { settings, update } = useSettings()
  const [samples, setSamples] = useState<SampleInfo[]>([])
  const [kits, setKits] = useState<Kit[]>([])
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)

  const refresh = useCallback(async () => {
    const [s, k] = await Promise.all([bridge.listSamples(), bridge.listKits()])
    setSamples(s)
    setKits(k)
  }, [])

  useEffect(() => {
    refresh().catch((err) => setMessage({ tone: 'error', text: errorMessage(err) }))
  }, [refresh])

  const usage = new Map<string, string[]>()
  for (const k of kits) for (const id of kitSampleIds(k)) usage.set(id, [...(usage.get(id) ?? []), k.name])
  // A kit that no longer exists falls back to the built-in one, as the engine does.
  const activeId = kits.some((k) => k.id === settings?.activeKitId) ? settings!.activeKitId : 'builtin:levora-studio'
  const totalBytes = samples.reduce((n, s) => n + s.bytes, 0)
  const unused = samples.filter((s) => !usage.has(s.id))

  const removeSample = async (s: SampleInfo): Promise<void> => {
    try {
      await bridge.deleteSample(s.id)
      await refresh()
      setMessage({ tone: 'info', text: `Removed "${s.name}" from the library.` })
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) })
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 lg:px-10">
      <h1 className="text-3xl font-semibold tracking-tight">My Library</h1>
      <p className="mt-2 text-muted">Kits and samples stored on this computer. Everything here works offline.</p>

      {message && (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-xl border px-4 py-2.5 text-sm ${
            message.tone === 'error' ? 'border-danger/40 text-danger' : 'border-accent/40 bg-accent-soft'
          }`}
        >
          {message.text}
        </p>
      )}

      <section className="mt-8">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">Kits · {kits.length}</h2>
          <button type="button" onClick={() => onNavigate('drum-studio')} className="text-sm font-semibold text-accent hover:underline">
            Open Drum Studio
          </button>
        </div>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {kits.map((k) => {
            const active = activeId === k.id
            const n = kitSampleIds(k).length
            return (
              <li key={k.id} className={`rounded-2xl border bg-surface p-4 ${active ? 'border-accent' : 'border-line'}`}>
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <Icon name="drum" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{k.name}</div>
                    <div className="text-sm text-muted">
                      {isBuiltIn(k) ? 'Built-in, synthesized' : `${n} sample${n === 1 ? '' : 's'}`}
                    </div>
                  </div>
                  {active ? (
                    <span className="rounded-full bg-ok/15 px-2.5 py-1 text-xs font-semibold text-ok">Playing</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void update({ activeKitId: isBuiltIn(k) ? '' : k.id })}
                      className="min-h-10 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised"
                    >
                      Use
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">
            Samples · {samples.length} · {formatBytes(totalBytes)}
          </h2>
          {unused.length > 0 && <span className="text-sm text-muted">{unused.length} not used by any kit</span>}
        </div>
        {samples.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
            No samples yet. Import WAV files in the Drum Studio.
          </p>
        ) : (
          <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wider text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2.5 font-semibold">Name</th>
                  <th className="px-4 py-2.5 font-semibold">Length</th>
                  <th className="px-4 py-2.5 font-semibold">Format</th>
                  <th className="px-4 py-2.5 font-semibold">Size</th>
                  <th className="px-4 py-2.5 font-semibold">Used in</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {samples.map((s) => {
                  const users = usage.get(s.id) ?? []
                  return (
                    <tr key={s.id} className="border-b border-line last:border-0">
                      <td className="max-w-56 truncate px-4 py-2.5 font-medium" title={s.name}>
                        {s.name}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{s.durationSeconds.toFixed(2)} s</td>
                      <td className="px-4 py-2.5 text-muted tabular-nums">
                        {(s.sampleRate / 1000).toFixed(1)} kHz · {s.channels === 1 ? 'mono' : s.channels === 2 ? 'stereo' : `${s.channels} ch`}
                      </td>
                      <td className="px-4 py-2.5 text-muted tabular-nums">{formatBytes(s.bytes)}</td>
                      <td className="max-w-44 truncate px-4 py-2.5 text-muted">{users.length ? users.join(', ') : '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={users.length > 0}
                          title={users.length ? 'Remove it from its kits first' : undefined}
                          onClick={() => void removeSample(s)}
                          className="text-xs font-semibold text-muted hover:text-danger disabled:opacity-30"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function formatBytes(n: number): string {
  if (n === 0) return '0 KB'
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
