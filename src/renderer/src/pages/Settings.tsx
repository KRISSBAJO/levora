import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { BackupStatus, BackupSummary } from '@shared/backup'
import type { UpdateChannel, UpdateStatus } from '@shared/updates'
import {
  MAX_TEMPO,
  MIN_TEMPO,
  TIME_SIGNATURES,
  type AppInfo,
  type AppSettings,
  type LatencyMode,
  type ThemePreference
} from '@shared/types'
import { useEngineStatus, usePerformance } from '../audio/PerformanceContext'
import type { OutputDevice } from '../audio/engine'
import { BandIcon } from '../band/BandIcon'
import { bridge } from '../bridge'
import { Icon, type IconName } from '../components/Icon'
import { Loader } from '../components/Loader'
import { errorMessage } from '../ipcError'
import { coverArt } from '../market/coverArt'
import { useRemote } from '../remote/RemoteContext'
import { RemoteSettings } from '../remote/RemoteSettings'
import { useSettings } from '../settings/SettingsContext'
import stage from '../assets/stage.webp'
import '../band/musicians.css'
import './settings.css'

type Tab = 'sound' | 'playing' | 'look' | 'phones' | 'backup' | 'about'
const TABS: { id: Tab; name: string; icon: IconName; art: CSSProperties }[] = [
  { id: 'sound', name: 'Sound', icon: 'wave', art: coverArt(14) },
  { id: 'playing', name: 'Playing', icon: 'metronome', art: { backgroundImage: `url(${stage})`, backgroundSize: '200%', backgroundPosition: '66% 34%' } },
  { id: 'look', name: 'Look', icon: 'spark', art: coverArt(12) },
  { id: 'phones', name: 'Phones', icon: 'phone', art: coverArt(15) },
  { id: 'backup', name: 'Backup', icon: 'lock', art: coverArt(10) },
  { id: 'about', name: 'Updates & help', icon: 'up', art: coverArt(6) }
]
const KEPT = 'levora.settings.tab'
/** Opens Settings on one of its pages. */
export const openSettingsAt = (tab: Tab): void => sessionStorage.setItem(KEPT, tab)

/** Settings: six pictures, and one of them open at a time. */
export function Settings() {
  const { settings, error } = useSettings()
  const [tab, setTab] = useState<Tab>(() => TABS.find((t) => t.id === sessionStorage.getItem(KEPT))?.id ?? 'sound')
  const { status: phones } = useRemote()
  const backups = useBackups()
  const [update, setUpdate] = useState<UpdateStatus | null>(null)
  useEffect(() => {
    bridge.getUpdateStatus().then(setUpdate).catch(() => {})
    return bridge.onUpdateStatus(setUpdate)
  }, [])

  if (!settings) return <Loader what="Settings" />

  const connected = phones?.devices.filter((d) => d.connected).length ?? 0
  const line: Record<Tab, string> = {
    sound: `Loudness ${Math.round(settings.masterVolume * 100)}`,
    playing: `${settings.defaultTempo} BPM · ${settings.defaultTimeSignature}`,
    look: settings.theme === 'system' ? 'Same as the computer' : settings.theme === 'dark' ? 'Dark' : 'Light',
    phones: !settings.remote.enabled ? 'Off' : connected ? `${connected} connected` : 'On',
    backup: !backups.status ? '…' : !backups.status.supported ? 'Desktop app only' : backups.status.lastError ? 'Needs a look' : backups.newest ? ago(backups.newest) : 'None yet',
    about: update?.phase === 'ready' ? 'Ready to install' : update?.phase === 'available' || update?.phase === 'downloading' ? 'New version' : `Version ${update?.current ?? '…'}`
  }
  const open = (id: Tab): void => { openSettingsAt(id); setTab(id) }

  return (
    <div className="set">
      <h1>Settings</h1>
      {error && <p role="alert" className="set-note" data-bad>Could not save: {error}</p>}
      <div className="set-tabs" role="tablist" aria-label="Settings">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`set-${t.id}`} aria-selected={tab === t.id} aria-controls="set-page" style={t.art} onClick={() => open(t.id)}>
            <Icon name={t.icon} size={22} /><strong>{t.name}</strong> <small>{line[t.id]}</small>
          </button>
        ))}
      </div>
      <div className="set-page" role="tabpanel" id="set-page" aria-labelledby={`set-${tab}`} key={tab}>
        {tab === 'sound' && <SoundPage />}
        {tab === 'playing' && <PlayingPage />}
        {tab === 'look' && <LookPage />}
        {tab === 'phones' && <section className="set-card set-wide"><RemoteSettings /></section>}
        {tab === 'backup' && <BackupPage {...backups} />}
        {tab === 'about' && <AboutPage status={update} onStatus={setUpdate} />}
      </div>
    </div>
  )
}

/* ---------- pieces ---------- */

const at = (value: number, min: number, max: number): CSSProperties => ({ '--at': `${((value - min) / (max - min)) * 100}%` }) as CSSProperties

/** One thing to turn on or off. */
function Switch({ icon, label, about, checked, onChange }: { icon: ReactNode; label: string; about: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <div className="set-switch">
      <span aria-hidden="true">{icon}</span>
      <p><strong>{label}</strong><small>{about}</small></p>
      <button type="button" role="switch" aria-label={label} aria-checked={checked} onClick={() => onChange(!checked)}><i /></button>
    </div>
  )
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange(v: T): void }) {
  return (
    <div className="mus-segments" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  )
}

function Loudness({ label, icon, value, onChange }: { label: string; icon: ReactNode; value: number; onChange(v: number): void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <label className="set-loud">
      <span>{icon}<strong>{label}</strong><b>{Math.round(draft * 100)}</b></span>
      <input type="range" aria-label={label} min={0} max={100} value={Math.round(draft * 100)} style={at(draft, 0, 1)}
        onChange={(e) => setDraft(Number(e.target.value) / 100)} onPointerUp={() => onChange(draft)} onKeyUp={() => onChange(draft)} onBlur={() => draft !== value && onChange(draft)} />
    </label>
  )
}

/* ---------- sound ---------- */

const SPEED: { id: LatencyMode; name: string; about: string; dots: number }[] = [
  { id: 'interactive', name: 'Fast', about: 'Best for playing by hand', dots: 1 },
  { id: 'balanced', name: 'Balanced', about: 'For most computers', dots: 2 },
  { id: 'playback', name: 'Safe', about: 'If you hear crackles', dots: 3 }
]

function SoundPage() {
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const status = useEngineStatus(perf?.engine)
  const [devices, setDevices] = useState<OutputDevice[]>([])
  const refresh = (): void => {
    perf?.engine.listOutputDevices().then(setDevices).catch(() => setDevices([]))
  }
  useEffect(refresh, [perf]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!settings) return null
  const missing = settings.outputDeviceId !== '' && !devices.some((d) => d.deviceId === settings.outputDeviceId)

  return <>
    <section className="set-card" aria-label="Speakers">
      <h2>Speakers</h2>
      <div className="set-pick">
        <BandIcon name="speaker" size={20} />
        <select aria-label="Output device" value={settings.outputDeviceId} onFocus={refresh} onChange={(e) => void update({ outputDeviceId: e.target.value })}>
          <option value="">This computer's usual output</option>
          {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
          {missing && <option value={settings.outputDeviceId}>Disconnected device</option>}
        </select>
        <button type="button" aria-label="Look for speakers again" title="Look again" onClick={refresh}><Icon name="repeat" size={18} /></button>
      </div>
      {status?.deviceWarning && <p className="set-note" data-bad role="alert">{status.deviceWarning}</p>}
      <button type="button" className="set-go" onClick={() => void perf?.engine.testSound()}><Icon name="play" size={20} className="fill-current" />Play test sound</button>
      <p className="set-fine">{engineLine(status)}</p>
    </section>
    <section className="set-card" aria-label="Loudness">
      <h2>Loudness</h2>
      <Loudness label="Master volume" icon={<BandIcon name="speaker" size={20} />} value={settings.masterVolume} onChange={(masterVolume) => void update({ masterVolume })} />
      <Loudness label="Click volume" icon={<Icon name="metronome" size={20} />} value={settings.clickVolume} onChange={(clickVolume) => void update({ clickVolume })} />
      <button type="button" className="set-link" onClick={() => { window.location.hash = '/mixer' }}><Icon name="sliders" size={17} />Every instrument is on the Mixer</button>
    </section>
    <section className="set-card set-wide" aria-label="Speed">
      <h2>How quickly sound answers<small>Changes after the next Stop</small></h2>
      <div className="set-three" role="radiogroup" aria-label="Latency">
        {SPEED.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={settings.latencyMode === s.id} aria-label={s.name} onClick={() => void update({ latencyMode: s.id })}>
            <span className="set-dots" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} data-on={n <= s.dots} />)}</span><strong>{s.name}</strong><small>{s.about}</small>
          </button>
        ))}
      </div>
    </section>
  </>
}

/* ---------- playing ---------- */

function PlayingPage() {
  const { settings, update } = useSettings()
  const [draft, setDraft] = useState(String(settings?.defaultTempo ?? ''))
  useEffect(() => setDraft(String(settings?.defaultTempo ?? '')), [settings?.defaultTempo])
  if (!settings) return null
  const tempo = settings.defaultTempo
  const commit = (): void => {
    const n = Number(draft)
    if (Number.isFinite(n) && draft.trim() !== '') {
      const next = Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(n)))
      setDraft(String(next))
      if (next !== tempo) void update({ defaultTempo: next })
    } else setDraft(String(tempo))
  }
  const step = (d: number): void => void update({ defaultTempo: Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, tempo + d)) })
  return <>
    <section className="set-card" aria-label="A new song starts at">
      <h2>A new song starts at</h2>
      <div className="set-tempo">
        <button type="button" aria-label="Slower" onClick={() => step(-1)}><Icon name="minus" size={22} /></button>
        <label><input aria-label="Default tempo" inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} /><small>BPM</small></label>
        <button type="button" aria-label="Faster" onClick={() => step(1)}><Icon name="plus" size={22} /></button>
      </div>
      <Choice label="Default time signature" value={settings.defaultTimeSignature} options={TIME_SIGNATURES.map((t) => [t, t] as const)} onChange={(defaultTimeSignature) => void update({ defaultTimeSignature })} />
    </section>
    <section className="set-card" aria-label="While the band plays">
      <h2>While the band plays</h2>
      <Switch icon={<Icon name="metronome" />} label="Metronome during songs" about="The click goes on after the count-in (K)" checked={settings.metronome} onChange={(metronome) => void update({ metronome })} />
      <Switch icon={<Icon name="lock" />} label="Confirm before quitting" about="Levora asks before it closes on a playing band" checked={settings.confirmQuitDuringPerformance} onChange={(confirmQuitDuringPerformance) => void update({ confirmQuitDuringPerformance })} />
    </section>
  </>
}

/* ---------- look ---------- */

function LookPage() {
  const { settings, update } = useSettings()
  if (!settings) return null
  const looks: [ThemePreference, string][] = [['dark', 'Dark'], ['light', 'Light'], ['system', 'Same as the computer']]
  return (
    <section className="set-card set-wide" aria-label="Look">
      <div className="set-looks" role="radiogroup" aria-label="Theme">
        {looks.map(([id, name]) => (
          <button key={id} type="button" role="radio" aria-checked={settings.theme === id} onClick={() => void update({ theme: id })}>
            <span className="set-window" data-look={id} aria-hidden="true"><i /><b><u style={{ backgroundImage: `url(${stage})` }} /><u /><u /></b></span><strong>{name}</strong>
          </button>
        ))}
      </div>
      <Switch icon={<Icon name="list" />} label="Navigation labels" about="Names beside the pictures in the menu (Ctrl+B)" checked={settings.sidebarExpanded} onChange={(sidebarExpanded) => void update({ sidebarExpanded })} />
    </section>
  )
}

/* ---------- backup ---------- */

const REASON: Record<BackupSummary['reason'], string> = {
  manual: 'Saved by hand',
  automatic: 'Automatic',
  'before-restore': 'Before a restore'
}

const when = (iso: string): string => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? 'Unknown date' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
const size = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const ago = (iso: string): string => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000)
  return days <= 0 ? 'Saved today' : days === 1 ? 'Saved yesterday' : `Saved ${days} days ago`
}

function useBackups() {
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const refresh = useCallback(() => {
    bridge.getBackupStatus().then(setStatus).catch(() => {})
  }, [])
  useEffect(refresh, [refresh])
  return { status, refresh, newest: status?.entries.find((e) => e.reason !== 'before-restore')?.createdAt ?? null }
}

/** What a backup holds, as pictures with numbers. */
function Holds({ summary: { counts, desk } }: { summary: BackupSummary }) {
  const things = ([
    ['list', counts.songs, 'song'],
    ['flag', counts.setlists, 'service'],
    ['drum', counts.kits, 'kit'],
    ['wave', counts.samples, 'drum sound'],
    ['grid', counts.grooves, 'groove'],
    ['keys', desk?.scenes ?? 0, 'saved keys sound'],
    ['play', desk?.parts ?? 0, 'recorded part'],
    ['spark', desk?.sounds ?? 0, 'recorded sound']
  ] satisfies [IconName, number, string][]).filter(([, n]) => n > 0)
  if (!things.length) return <p>It holds settings only: no songs, kits or sounds yet.</p>
  return <ul className="set-holds" aria-label="Backup contents">{things.map(([icon, n, what]) => <li key={what}><Icon name={icon} size={18} />{plural(n, what)}</li>)}</ul>
}

function BackupPage({ status, refresh, newest }: ReturnType<typeof useBackups>) {
  const { settings, update } = useSettings()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ bad?: boolean; text: string } | null>(null)
  const [checked, setChecked] = useState<{ token: string; summary: BackupSummary } | null>(null)
  const [all, setAll] = useState(false)
  const run = async (work: () => Promise<string | null>): Promise<void> => {
    setBusy(true)
    setMessage(null)
    try {
      const done = await work()
      if (done) setMessage({ text: done })
    } catch (err) {
      setMessage({ bad: true, text: errorMessage(err) })
    } finally {
      setBusy(false)
      refresh()
    }
  }
  if (!settings || !status) return null
  if (!status.supported) return <section className="set-card set-wide"><p>Backups are made by the Levora desktop app. This preview keeps its library in the browser.</p></section>
  const { backup } = settings
  const { entries } = status

  return <>
    <section className="set-safe set-wide" aria-label="Backup" data-bad={!!status.lastError || !newest || !backup.auto}>
      <i style={coverArt(10)} aria-hidden="true" />
      <div>
        <p>{status.lastError ? 'The last one failed' : !newest ? 'Nothing saved yet' : backup.auto ? 'Kept up to date on this computer' : 'Automatic backups are off'}</p>
        <h2>{newest ? ago(newest) : 'Make your first backup'}</h2>
        <p>Songs, services, kits, grooves, keys scenes, recorded parts, your own sounds and settings, in one file.</p>
        <div>
          <button type="button" className="set-go" disabled={busy} onClick={() => void run(async () => {
            const r = await bridge.backupNow()
            return r.saved ? `Backup saved to ${r.path}` : null
          })}><Icon name="down" size={19} />{busy ? 'Working…' : 'Save a backup…'}</button>
          <button type="button" disabled={busy} onClick={() => void run(async () => {
            const c = await bridge.checkBackupFile()
            if (c) setChecked(c)
            return null
          })}><Icon name="repeat" size={19} />Restore from a file…</button>
        </div>
      </div>
    </section>
    {status.lastError && <p role="alert" className="set-note set-wide" data-bad>The last automatic backup failed: {status.lastError}</p>}
    {message && <p role={message.bad ? 'alert' : 'status'} className="set-note set-wide" data-bad={message.bad}>{message.text}</p>}

    {checked && (
      <div role="alertdialog" aria-label="Restore this backup?" className="set-restore set-wide">
        <h2>Restore this backup?</h2>
        <p>{when(checked.summary.createdAt)} · {REASON[checked.summary.reason]} · Levora {checked.summary.appVersion} · {size(checked.summary.bytes)}</p>
        <Holds summary={checked.summary} />
        <p>It takes the place of everything in Levora on this computer. What is here now is saved first, so you can go back.
          {!checked.summary.desk && ' This older backup has no recorded parts, keys scenes or sounds of your own, so the ones here stay.'}</p>
        <div>
          <button type="button" className="set-soft" autoFocus onClick={() => setChecked(null)}>Cancel</button>
          <button type="button" className="set-danger" disabled={busy} onClick={() => void run(async () => {
            await bridge.restoreBackup(checked.token)
            return 'Restoring… Levora is restarting.'
          })}>Restore and restart</button>
        </div>
      </div>
    )}

    <section className="set-card" aria-label="On its own">
      <h2>On its own</h2>
      <Switch icon={<Icon name="repeat" />} label="Automatic backups" about="Once a day, never while the band plays" checked={backup.auto} onChange={(auto) => void update({ backup: { ...backup, auto } })} />
      <div className="set-row"><strong>Keep the last</strong>
        <Choice label="Automatic backups to keep" value={String(backup.keep)} options={(['5', '10', '20', '30'] as const).map((n) => [n, n] as const)} onChange={(n) => void update({ backup: { ...backup, keep: Number(n) } })} /></div>
      <p className="set-fine">These stay on this computer. Once a month, save one to a USB stick.</p>
    </section>
    <section className="set-card" aria-label="Go back to">
      <h2>Go back to<button type="button" disabled={busy} title="Make one now, in Levora's own folder" onClick={() => void run(async () => {
        await bridge.backupToFolder()
        return 'Backup added.'
      })}>Back up now</button></h2>
      {entries.length === 0 ? <p className="set-fine">The first one is made shortly after Levora starts.</p> : (
        <ul aria-label="Backups in the folder" className="set-list">
          {(all ? entries : entries.slice(0, 4)).map((b) => (
            <li key={b.name}><p><strong>{when(b.createdAt)}</strong><small>{REASON[b.reason]} · {size(b.bytes)}</small></p>
              <button type="button" disabled={busy} aria-label={`Restore the backup from ${when(b.createdAt)}`} onClick={() => void run(async () => {
                setChecked(await bridge.checkFolderBackup(b.name))
                return null
              })}>Restore…</button></li>
          ))}
        </ul>
      )}
      <div className="set-row">
        {entries.length > 4 && <button type="button" className="set-link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${entries.length}`}</button>}
        <button type="button" className="set-link" onClick={() => void bridge.openBackupsFolder()}><Icon name="folder" size={17} />Open the folder</button>
      </div>
    </section>
  </>
}

/* ---------- updates and help ---------- */

function updateLine(u: UpdateStatus): string {
  switch (u.phase) {
    case 'unsupported':
      return 'Updates come with the installed app. This build does not update itself.'
    case 'idle':
      return 'Not checked yet.'
    case 'checking':
      return 'Checking for a new version…'
    case 'up-to-date':
      return `Levora is up to date${u.checkedAt ? ` (checked ${when(u.checkedAt)})` : ''}.`
    case 'available':
      return u.waitingForPerformance
        ? `Version ${u.version} is available. It downloads when the performance ends.`
        : `Version ${u.version} is available. It downloads when nothing is playing.`
    case 'downloading':
      return `Downloading version ${u.version ?? ''}… ${u.percent ?? 0}%`
    case 'ready':
      return `Version ${u.version} is ready. It installs when Levora closes, or restart now.`
    case 'error':
      return u.error ?? 'The update check failed.'
  }
}

/** Updates that never interrupt a service, and what support asks for. */
function AboutPage({ status, onStatus }: { status: UpdateStatus | null; onStatus(s: UpdateStatus): void }) {
  const { settings, update, reset } = useSettings()
  const performing = usePerformance()?.controller
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [message, setMessage] = useState<{ bad?: boolean; text: string } | null>(null)
  const [sure, setSure] = useState(false)
  useEffect(() => {
    bridge.getInfo().then(setInfo).catch(() => {})
  }, [])
  if (!settings) return null
  const { updates }: AppSettings = settings
  const busy = status?.phase === 'checking' || status?.phase === 'downloading'
  const playing = !!performing && performing.getState().transport !== 'stopped'
  const fail = (e: unknown): void => setMessage({ bad: true, text: errorMessage(e) })

  return <>
    {message && <p role={message.bad ? 'alert' : 'status'} className="set-note set-wide" data-bad={message.bad}>{message.text}</p>}
    <section className="set-card" aria-label="Updates">
      <h2>Levora {status?.current ?? ''}</h2>
      <p>{status ? updateLine(status) : 'Loading…'}</p>
      {status?.phase === 'downloading' && <div className="set-bar" role="progressbar" aria-label="Update download" aria-valuenow={status.percent ?? 0} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${status.percent ?? 0}%` }} /></div>}
      {status?.notes && ['available', 'downloading', 'ready'].includes(status.phase) && <details open className="set-new"><summary>What's new in {status.version}</summary><p>{status.notes}</p></details>}
      <div className="set-row">
        {status?.phase === 'ready' && <button type="button" className="set-go" disabled={playing} title={playing ? 'Stop the performance first' : undefined} onClick={() => { setMessage(null); bridge.installUpdate().catch(fail) }}>Restart and update</button>}
        <button type="button" className="set-soft" disabled={!status || status.phase === 'unsupported' || busy} onClick={() => { setMessage(null); bridge.checkForUpdates().then(onStatus).catch(fail) }}>Check now</button>
      </div>
      <Switch icon={<Icon name="down" />} label="Update automatically" about="Never while the band plays" checked={updates.auto} onChange={(auto) => void update({ updates: { ...updates, auto } })} />
      <div className="set-row"><strong>Versions</strong>
        <Choice<UpdateChannel> label="Update channel" value={updates.channel} options={[['stable', 'Stable'], ['beta', 'Beta']]} onChange={(channel) => void update({ updates: { ...updates, channel } })} /></div>
      <p className="set-fine">Stable is for services. Beta gets new things first.</p>
    </section>
    <section className="set-card" aria-label="Help">
      <h2>If something is wrong</h2>
      <button type="button" className="set-do" aria-label="Save a support report…" onClick={() => {
        setMessage(null)
        bridge.saveSupportReport().then((r) => { if (r.saved) setMessage({ text: `Report saved to ${r.path}` }) }).catch(fail)
      }}><Icon name="message" size={22} /><strong>Save a support report…</strong><small>Your setup and recent errors. No songs or names.</small></button>
      <button type="button" className="set-do" aria-label="Open Levora's folder" onClick={() => void bridge.openDataFolder()} title={info?.databasePath}><Icon name="folder" size={22} /><strong>Open Levora's folder</strong><small>Where everything is kept on this computer</small></button>
      {sure ? (
        <div className="set-row set-sure"><strong>Put every setting back?</strong>
          <button type="button" className="set-soft" autoFocus onClick={() => setSure(false)}>Cancel</button>
          <button type="button" className="set-danger" onClick={() => { void reset(); setSure(false) }}>Reset</button></div>
      ) : <button type="button" className="set-do" aria-label="Reset settings…" onClick={() => setSure(true)}><Icon name="repeat" size={22} /><strong>Reset settings…</strong><small>Your songs, kits and sounds stay</small></button>}
      {info?.recoveredFromBackup && <p className="set-note" role="status">Your library was damaged, so Levora opened its last good copy at this start.</p>}
      <p className="set-fine">{info ? `${info.platform} · Electron ${info.electron} · library v${info.schemaVersion}` : '…'}</p>
    </section>
  </>
}

function engineLine(status: ReturnType<typeof useEngineStatus>): string {
  if (!status || status.state === 'unavailable') return 'No audio output detected.'
  if (status.sampleRate === 0) return 'The audio device starts when you play.'
  const mb = (status.sampleMemoryBytes / (1024 * 1024)).toFixed(1)
  return `${Math.round(status.sampleRate / 1000)} kHz · ${status.outputLatencyMs} ms output latency · ${mb} MB of samples loaded · ${status.recoveries} recoveries`
}
