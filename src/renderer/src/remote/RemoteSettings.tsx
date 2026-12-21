import { useEffect, useState } from 'react'
import { DEFAULT_REMOTE_PORT, MAX_REMOTE_PORT, MIN_REMOTE_PORT, type RemoteRole } from '@shared/remote'
import { bridge } from '../bridge'
import { useSettings } from '../settings/SettingsContext'
import { useRemote } from './RemoteContext'

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const s = Math.max(0, Math.round((until - now) / 1000))
  return <>{s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left` : 'expired'}</>
}

const ago = (iso: string): string => {
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (!Number.isFinite(s)) return ''
  if (s < 90) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString()
}

/** Settings › Phone remote: turn it on, pair phones, choose what each may do. */
export function RemoteSettings() {
  const { settings, update } = useSettings()
  const { status } = useRemote()
  const [error, setError] = useState<string | null>(null)
  const [port, setPort] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  if (!settings) return null
  const r = settings.remote
  const set = (patch: Partial<typeof r>): Promise<void> => update({ remote: { ...r, ...patch } })

  if (status && !status.supported) {
    return <p className="py-4 text-sm text-muted">The phone remote works in the Levora desktop app, which can open a port on the local network.</p>
  }

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }
  const commitPort = (): void => {
    if (port === null) return
    const n = Number(port)
    if (Number.isInteger(n) && n >= MIN_REMOTE_PORT && n <= MAX_REMOTE_PORT) void set({ port: n })
    setPort(null)
  }

  return (
    <div className="flex flex-col divide-y divide-line">
      <div className="flex flex-wrap items-center justify-between gap-4 py-4">
        <div className="min-w-0">
          <div className="font-semibold">Phone remote</div>
          <p className="mt-0.5 max-w-xl text-sm text-muted">
            The worship leader can start, stop, change the feel or trigger a fill from a phone on the same Wi-Fi. No app and no internet:
            phones open a page Levora serves. If the connection drops, the drummer keeps playing.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={r.enabled}
          aria-label="Phone remote"
          onClick={() => void set({ enabled: !r.enabled })}
          className={`h-8 w-14 rounded-full p-1 transition-colors ${r.enabled ? 'bg-accent' : 'bg-raised'}`}
        >
          <span className={`block size-6 rounded-full bg-white transition-transform ${r.enabled ? 'translate-x-6' : ''}`} />
        </button>
      </div>

      {r.enabled && (
        <>
          <div className="flex flex-col gap-2 py-4" aria-live="polite">
            {status?.error ? (
              <p role="alert" className="text-sm text-danger">
                {status.error}
              </p>
            ) : status?.running ? (
              <>
                <span className="text-sm text-muted">On each phone, connect to the same Wi-Fi and open:</span>
                {status.urls.length ? (
                  status.urls.map((u) => (
                    <span key={u} className="select-all font-mono text-2xl font-semibold tracking-tight text-accent">
                      {u}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-danger">This computer is not on a network. Connect it to the church Wi-Fi.</span>
                )}
                <span className="text-xs text-muted">
                  The first time, Windows may ask whether Levora can use private networks: allow it, or phones cannot connect.
                </span>
              </>
            ) : (
              <span className="text-sm text-muted">Starting…</span>
            )}
          </div>

          {status?.running && (
            <div className="flex flex-wrap items-center gap-4 py-4">
              {status.pairing ? (
                <>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Pairing code</div>
                    <div aria-label="Pairing code" className="font-mono text-5xl font-bold tracking-[0.2em] tabular-nums">
                      {status.pairing.code}
                    </div>
                    <div className="text-xs text-muted">
                      Several phones can use it · <Countdown until={status.pairing.expiresAt} />
                    </div>
                  </div>
                  <button type="button" onClick={() => void run(() => bridge.closeRemotePairing())} className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
                    Done pairing
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => void run(() => bridge.openRemotePairing())} className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink">
                  Pair a phone
                </button>
              )}
              <label className="ml-auto flex items-center gap-2 text-sm">
                <span className="text-muted">New phones can</span>
                <select
                  aria-label="What new phones can do"
                  value={r.newDeviceRole}
                  onChange={(e) => void set({ newDeviceRole: e.target.value as RemoteRole })}
                  className="h-10 rounded-xl border border-line bg-raised px-3 font-semibold"
                >
                  <option value="control">Control the stage</option>
                  <option value="view">Only watch</option>
                </select>
              </label>
            </div>
          )}

          {error && (
            <p role="alert" className="py-2 text-sm text-danger">
              {error}
            </p>
          )}

          <div className="py-4">
            <div className="text-sm font-semibold">Paired phones</div>
            {status && status.devices.length === 0 ? (
              <p className="mt-1 text-sm text-muted">None yet.</p>
            ) : (
              <ul aria-label="Paired phones" className="mt-2 flex flex-col gap-1.5">
                {status?.devices.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-raised px-3 py-2 text-sm">
                    <span className={`size-2 rounded-full ${d.connected ? 'bg-ok' : 'bg-line'}`} title={d.connected ? 'Connected' : 'Not connected'} />
                    <span className="font-semibold">{d.name}</span>
                    <span className="text-xs text-muted">{d.connected ? 'connected now' : `last seen ${ago(d.lastSeen)}`}</span>
                    <select
                      aria-label={`What ${d.name} can do`}
                      value={d.role}
                      onChange={(e) => void run(() => bridge.setRemoteRole(d.id, e.target.value as RemoteRole))}
                      className="ml-auto h-9 rounded-lg border border-line bg-surface px-2 text-sm"
                    >
                      <option value="control">Control</option>
                      <option value="view">Watch only</option>
                    </select>
                    {confirm === d.id ? (
                      <span className="flex items-center gap-1">
                        <button type="button" onClick={() => void run(() => bridge.forgetRemoteDevice(d.id)).then(() => setConfirm(null))} className="rounded-lg px-2 py-1 font-semibold text-danger hover:bg-surface">
                          Forget {d.name}
                        </button>
                        <button type="button" onClick={() => setConfirm(null)} className="rounded-lg px-2 py-1 text-muted hover:bg-surface">
                          Keep
                        </button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setConfirm(d.id)} className="rounded-lg px-2 py-1 text-muted hover:bg-surface hover:text-danger">
                        Forget
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <div className="font-semibold">Port</div>
              <p className="mt-0.5 text-sm text-muted">Change only if another program uses {DEFAULT_REMOTE_PORT}.</p>
            </div>
            <input
              aria-label="Remote port"
              inputMode="numeric"
              value={port ?? String(r.port)}
              onChange={(e) => setPort(e.target.value)}
              onBlur={commitPort}
              onKeyDown={(e) => e.key === 'Enter' && commitPort()}
              className="h-11 w-24 rounded-xl border border-line bg-raised px-3 text-center font-semibold tabular-nums"
            />
          </div>
        </>
      )}
    </div>
  )
}
