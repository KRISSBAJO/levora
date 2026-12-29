import { useEffect, useState } from 'react'
import { DEFAULT_REMOTE_PORT, MAX_REMOTE_PORT, MIN_REMOTE_PORT, type RemoteRole } from '@shared/remote'
import { More } from '../band/parts'
import { bridge } from '../bridge'
import { Icon } from '../components/Icon'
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

  const running = r.enabled && status?.running
  return (
    <div className="set-phones">
      <div className="set-switch">
        <span aria-hidden="true"><Icon name="phone" /></span>
        <p><strong>Phone remote</strong><small>Phones on the same Wi-Fi run the stage, watch it, or play an instrument. If one drops off, the band plays on.</small></p>
        <button type="button" role="switch" aria-checked={r.enabled} aria-label="Phone remote" onClick={() => void set({ enabled: !r.enabled })}><i /></button>
      </div>

      {r.enabled && (
        <>
          <div className="set-address" aria-live="polite">
            {status?.error ? <p role="alert" className="set-note" data-bad>{status.error}</p>
              : !running ? <p>Starting…</p>
              : status.urls.length === 0 ? <p className="set-note" data-bad>This computer is not on a network. Connect it to the church Wi-Fi.</p>
              : <><small>Open on the phone</small>{status.urls.map((u) => <strong key={u}>{u}</strong>)}<small>If Windows asks, let Levora use private networks.</small></>}
          </div>

          {running && (status.pairing ? (
            <div className="set-code">
              <div><small>Pairing code</small><strong aria-label="Pairing code">{status.pairing.code}</strong><small>Any number of phones · <Countdown until={status.pairing.expiresAt} /></small></div>
              <button type="button" className="set-soft" onClick={() => void run(() => bridge.closeRemotePairing())}>Done pairing</button>
            </div>
          ) : (
            <button type="button" className="set-go" onClick={() => void run(() => bridge.openRemotePairing())}><Icon name="plus" size={20} />Pair a phone</button>
          ))}
          {error && <p role="alert" className="set-note" data-bad>{error}</p>}

          <h2>Paired phones</h2>
          {status && status.devices.length === 0 ? <p className="set-fine">None yet.</p> : (
            <ul aria-label="Paired phones" className="set-list">
              {status?.devices.map((d) => (
                <li key={d.id}>
                  <i data-on={d.connected} title={d.connected ? 'Connected' : 'Not connected'} />
                  <p><strong>{d.name}</strong><small>{d.connected ? 'Here now' : `Last seen ${ago(d.lastSeen)}`}</small></p>
                  <select aria-label={`What ${d.name} can do`} value={d.role} onChange={(e) => void run(() => bridge.setRemoteRole(d.id, e.target.value as RemoteRole))}>
                    <option value="control">Runs the stage</option>
                    <option value="view">Only watches</option>
                  </select>
                  {confirm === d.id ? <>
                    <button type="button" className="set-danger" onClick={() => void run(() => bridge.forgetRemoteDevice(d.id)).then(() => setConfirm(null))}>Forget {d.name}</button>
                    <button type="button" onClick={() => setConfirm(null)}>Keep</button>
                  </> : <button type="button" onClick={() => setConfirm(d.id)}>Forget</button>}
                </li>
              ))}
            </ul>
          )}

          <More label="More">
            <div className="set-row"><strong>New phones can</strong>
              <select aria-label="What new phones can do" value={r.newDeviceRole} onChange={(e) => void set({ newDeviceRole: e.target.value as RemoteRole })}>
                <option value="control">Run the stage</option>
                <option value="view">Only watch</option>
              </select></div>
            <div className="set-row" title={`Change it only if another program uses ${DEFAULT_REMOTE_PORT}`}><strong>Port</strong>
              <input aria-label="Remote port" inputMode="numeric" value={port ?? String(r.port)} onChange={(e) => setPort(e.target.value)} onBlur={commitPort} onKeyDown={(e) => e.key === 'Enter' && commitPort()} /></div>
          </More>
        </>
      )}
    </div>
  )
}
