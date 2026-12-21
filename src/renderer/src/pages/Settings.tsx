import { RemoteSettings } from '../remote/RemoteSettings'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { BackupStatus, BackupSummary } from '@shared/backup'
import type { UpdateChannel, UpdateStatus } from '@shared/updates'
import {
  MAX_TEMPO,
  MIN_TEMPO,
  TIME_SIGNATURES,
  type AppInfo,
  type LatencyMode,
  type ThemePreference
} from '@shared/types'
import { useEngineStatus, usePerformance } from '../audio/PerformanceContext'
import type { OutputDevice } from '../audio/engine'
import { bridge } from '../bridge'
import { errorMessage } from '../ipcError'
import { useSettings } from '../settings/SettingsContext'

export function Settings() {
  const { settings, update, reset, error } = useSettings()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  useEffect(() => {
    bridge.getInfo().then(setInfo).catch(() => {})
  }, [])

  if (!settings) return <p className="p-10 text-muted">Loading settings…</p>

  return (
    <div className="mx-auto max-w-3xl px-6 py-8 lg:px-10">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-danger/40 p-3 text-sm text-danger">
          Could not save: {error}
        </p>
      )}

      <Section title="Appearance">
        <Field label="Theme" hint="System follows your computer's light or dark mode.">
          <Segmented<ThemePreference>
            label="Theme"
            value={settings.theme}
            options={[
              ['dark', 'Dark'],
              ['light', 'Light'],
              ['system', 'System']
            ]}
            onChange={(theme) => void update({ theme })}
          />
        </Field>
        <Field label="Navigation labels" hint="Collapse to icons for more stage space. Shortcut: Ctrl+B.">
          <Toggle
            label="Navigation labels"
            checked={settings.sidebarExpanded}
            onChange={(sidebarExpanded) => void update({ sidebarExpanded })}
          />
        </Field>
      </Section>

      <Section title="Performance defaults">
        <Field label="Default tempo" hint={`${MIN_TEMPO}–${MAX_TEMPO} BPM`}>
          <TempoInput value={settings.defaultTempo} onCommit={(defaultTempo) => void update({ defaultTempo })} />
        </Field>
        <Field label="Default time signature">
          <Segmented
            label="Default time signature"
            value={settings.defaultTimeSignature}
            options={TIME_SIGNATURES.map((t) => [t, t] as const)}
            onChange={(defaultTimeSignature) => void update({ defaultTimeSignature })}
          />
        </Field>
        <Field label="Confirm before quitting" hint="Asks first if you close Levora while it is playing (takes effect with the Live Stage, Phase 5).">
          <Toggle
            label="Confirm before quitting"
            checked={settings.confirmQuitDuringPerformance}
            onChange={(confirmQuitDuringPerformance) => void update({ confirmQuitDuringPerformance })}
          />
        </Field>
      </Section>

      <AudioSettings />

      <Section title="Phone remote">
        <RemoteSettings />
      </Section>

      <Section title="Storage">
        <Field label="Library location" hint={info?.databasePath}>
          <button
            type="button"
            onClick={() => void bridge.openDataFolder()}
            className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised"
          >
            Open folder
          </button>
        </Field>
        {info?.recoveredFromBackup && (
          <p className="pb-4 text-sm text-accent">
            Your library was restored from its automatic backup at the last start.
          </p>
        )}
        <Field label="Reset settings" hint="Restores the defaults. Kits, patterns and setlists are not affected.">
          {confirmReset ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void reset()
                  setConfirmReset(false)
                }}
                className="min-h-11 rounded-xl bg-danger px-4 text-sm font-semibold text-white"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-11 rounded-xl border border-line px-4 text-sm"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised"
            >
              Reset settings…
            </button>
          )}
        </Field>
      </Section>

      <UpdateSettingsSection />

      <BackupSettings />

      <Section title="About">
        <dl className="grid grid-cols-2 gap-y-2 py-4 text-sm sm:grid-cols-[180px_1fr]">
          <dt className="text-muted">Version</dt>
          <dd>{info?.version ?? '…'}</dd>
          <dt className="text-muted">Platform</dt>
          <dd>{info?.platform ?? '…'}</dd>
          <dt className="text-muted">Electron</dt>
          <dd>{info?.electron ?? '…'}</dd>
          <dt className="text-muted">Library schema</dt>
          <dd>v{info?.schemaVersion ?? '…'}</dd>
        </dl>
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-muted">{title}</h2>
      <div className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface px-5">{children}</div>
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-4">
      <div className="min-w-0">
        <div className="font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange(v: T): void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-raised p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === value}
          onClick={() => onChange(v)}
          className={`min-h-10 min-w-14 rounded-lg px-3 text-sm font-medium transition-colors ${
            v === value ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-8 w-14 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-raised'}`}
    >
      <span
        className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[left] ${checked ? 'left-7' : 'left-1'}`}
      />
    </button>
  )
}

function TempoInput({ value, onCommit }: { value: number; onCommit(v: number): void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = (): void => {
    const n = Number(draft)
    if (Number.isFinite(n) && draft.trim() !== '') onCommit(n)
    else setDraft(String(value))
  }
  return (
    <label className="flex items-center gap-2">
      <input
        aria-label="Default tempo"
        inputMode="numeric"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className="h-11 w-20 rounded-xl border border-line bg-raised px-3 text-center font-semibold tabular-nums"
      />
      <span className="text-sm text-muted">BPM</span>
    </label>
  )
}

function AudioSettings() {
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const status = useEngineStatus(perf?.engine)
  const [devices, setDevices] = useState<OutputDevice[]>([])

  const refresh = (): void => {
    perf?.engine.listOutputDevices().then(setDevices).catch(() => setDevices([]))
  }
  useEffect(refresh, [perf]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings) return null
  const selectedMissing = settings.outputDeviceId !== '' && !devices.some((d) => d.deviceId === settings.outputDeviceId)

  return (
    <Section title="Audio">
      <Field label="Output device" hint={status?.deviceWarning ?? 'Where Levora plays. Changes apply instantly.'}>
        <div className="flex gap-2">
          <select
            aria-label="Output device"
            value={settings.outputDeviceId}
            onChange={(e) => void update({ outputDeviceId: e.target.value })}
            className="h-11 max-w-72 rounded-xl border border-line bg-raised px-3 text-sm"
          >
            <option value="">System default</option>
            {devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
            {selectedMissing && <option value={settings.outputDeviceId}>Disconnected device</option>}
          </select>
          <button
            type="button"
            onClick={refresh}
            className="min-h-11 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised"
          >
            Refresh
          </button>
        </div>
      </Field>
      <Field
        label="Latency"
        hint="Low is tightest. Use Safe if you hear crackles on a slower computer. Applies after the next Stop."
      >
        <Segmented<LatencyMode>
          label="Latency"
          value={settings.latencyMode}
          options={[
            ['interactive', 'Low'],
            ['balanced', 'Balanced'],
            ['playback', 'Safe']
          ]}
          onChange={(latencyMode) => void update({ latencyMode })}
        />
      </Field>
      <Field label="Master volume" hint="Channel levels, EQ and effects, a separate click output and MIDI pedals are on the Mixer screen.">
        <VolumeSlider label="Master volume" value={settings.masterVolume} onChange={(masterVolume) => void update({ masterVolume })} />
      </Field>
      <Field label="Click volume" hint="Count-in and metronome.">
        <VolumeSlider label="Click volume" value={settings.clickVolume} onChange={(clickVolume) => void update({ clickVolume })} />
      </Field>
      <Field label="Metronome during songs" hint="Keep the click going after the count-in. Shortcut on the Live Stage: K.">
        <Toggle label="Metronome during songs" checked={settings.metronome} onChange={(metronome) => void update({ metronome })} />
      </Field>
      <Field label="Check the output" hint={engineLine(status)}>
        <button
          type="button"
          onClick={() => void perf?.engine.testSound()}
          className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink"
        >
          Play test sound
        </button>
      </Field>
    </Section>
  )
}

const BUTTON = 'min-h-11 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised disabled:opacity-50'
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

/** Phase 12B: automatic updates that never interrupt a service. */
function UpdateSettingsSection() {
  const { settings, update } = useSettings()
  const performing = usePerformance()?.controller
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    bridge.getUpdateStatus().then(setStatus).catch(() => {})
    return bridge.onUpdateStatus(setStatus)
  }, [])

  if (!settings) return null
  const updates = settings.updates
  const supported = status ? status.phase !== 'unsupported' : false
  const busy = status?.phase === 'checking' || status?.phase === 'downloading'
  const playing = !!performing && performing.getState().transport !== 'stopped'

  return (
    <Section title="Updates">
      <Field label={`Levora ${status?.current ?? ''}`.trim()} hint={status ? updateLine(status) : 'Loading…'}>
        <div className="flex flex-wrap gap-2">
          {status?.phase === 'ready' && (
            <button
              type="button"
              disabled={playing}
              title={playing ? 'Stop the performance first' : undefined}
              className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-50"
              onClick={() => {
                setError(null)
                bridge.installUpdate().catch((e) => setError(errorMessage(e)))
              }}
            >
              Restart and update
            </button>
          )}
          <button
            type="button"
            disabled={!supported || busy}
            className={BUTTON}
            onClick={() => {
              setError(null)
              bridge
                .checkForUpdates()
                .then(setStatus)
                .catch((e) => setError(errorMessage(e)))
            }}
          >
            Check now
          </button>
        </div>
      </Field>
      {status?.phase === 'downloading' && (
        <div className="pb-4">
          <div role="progressbar" aria-label="Update download" aria-valuenow={status.percent ?? 0} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-raised">
            <div className="h-full bg-accent transition-[width]" style={{ width: `${status.percent ?? 0}%` }} />
          </div>
        </div>
      )}
      {status?.notes && (status.phase === 'available' || status.phase === 'downloading' || status.phase === 'ready') && (
        <div className="pb-4">
          <div className="text-sm font-medium">What's new in {status.version}</div>
          <p className="mt-1 max-h-40 overflow-auto whitespace-pre-line text-sm text-muted">{status.notes}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="pb-4 text-sm text-danger">
          {error}
        </p>
      )}
      <Field label="Update automatically" hint="Checks every few hours when online and downloads when nothing is playing. Never installs during a performance.">
        <Toggle label="Update automatically" checked={updates.auto} onChange={(auto) => void update({ updates: { ...updates, auto } })} />
      </Field>
      <Field label="Channel" hint="Beta gets new versions first, for testing at rehearsal. Churches should stay on Stable.">
        <Segmented<UpdateChannel>
          label="Update channel"
          value={updates.channel}
          options={[
            ['stable', 'Stable'],
            ['beta', 'Beta']
          ]}
          onChange={(channel) => void update({ updates: { ...updates, channel } })}
        />
      </Field>
    </Section>
  )
}

/** Phase 12A: whole-library backups, checked restore and a support report. */
function BackupSettings() {
  const { settings, update } = useSettings()
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [checked, setChecked] = useState<{ token: string; summary: BackupSummary } | null>(null)
  const [showAll, setShowAll] = useState(false)

  const refresh = useCallback(() => {
    bridge.getBackupStatus().then(setStatus).catch(() => {})
  }, [])
  useEffect(refresh, [refresh])

  const run = async (work: () => Promise<string | null>): Promise<void> => {
    setBusy(true)
    setMessage(null)
    try {
      const done = await work()
      if (done) setMessage({ tone: 'ok', text: done })
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) })
    } finally {
      setBusy(false)
      refresh()
    }
  }

  if (!settings) return null
  const backup = settings.backup
  const supported = status?.supported ?? false
  const entries = status?.entries ?? []
  const shown = showAll ? entries : entries.slice(0, 4)

  return (
    <Section title="Backup and recovery">
      {status && !supported && (
        <p className="py-4 text-sm text-muted">
          Backups are made by the Levora desktop app. This preview keeps its library in the browser.
        </p>
      )}
      {supported && (
        <>
          <Field label="Automatic backups" hint="Once a day when the library has changed, never while Levora is playing.">
            <Toggle label="Automatic backups" checked={backup.auto} onChange={(auto) => void update({ backup: { ...backup, auto } })} />
          </Field>
          <Field label="Keep" hint="The oldest automatic backups are removed. Backups you save yourself are never removed.">
            <Segmented
              label="Automatic backups to keep"
              value={String(backup.keep)}
              options={(['5', '10', '20', '30'] as const).map((n) => [n, n] as const)}
              onChange={(n) => void update({ backup: { ...backup, keep: Number(n) } })}
            />
          </Field>
          <Field label="Back up now" hint="Everything: kits and their sounds, grooves, songs, services, history and settings, in one file.">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                className={BUTTON}
                onClick={() =>
                  void run(async () => {
                    const r = await bridge.backupNow()
                    return r.saved ? `Backup saved to ${r.path}` : null
                  })
                }
              >
                Save a backup…
              </button>
              <button
                type="button"
                disabled={busy}
                className={BUTTON}
                onClick={() =>
                  void run(async () => {
                    await bridge.backupToFolder()
                    return 'Backup added to the backups folder.'
                  })
                }
              >
                Back up to the folder
              </button>
            </div>
          </Field>
          <Field label="Restore" hint="Checks the backup completely before anything changes.">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                className={BUTTON}
                onClick={() =>
                  void run(async () => {
                    const c = await bridge.checkBackupFile()
                    if (c) setChecked(c)
                    return null
                  })
                }
              >
                Restore from a file…
              </button>
              <button type="button" className={BUTTON} onClick={() => void bridge.openBackupsFolder()}>
                Open backups folder
              </button>
            </div>
          </Field>

          {checked && (
            <div role="alertdialog" aria-label="Restore this backup?" className="my-4 rounded-xl border border-danger/50 bg-danger/5 p-4">
              <h3 className="font-semibold">Restore this backup?</h3>
              <p className="mt-1 text-sm">
                {when(checked.summary.createdAt)} · {REASON[checked.summary.reason]} · Levora {checked.summary.appVersion} · {size(checked.summary.bytes)}
              </p>
              <p className="mt-1 text-sm text-muted" aria-label="Backup contents">
                {plural(checked.summary.counts.kits, 'kit')}, {plural(checked.summary.counts.samples, 'sound')},{' '}
                {plural(checked.summary.counts.grooves, 'groove')}, {plural(checked.summary.counts.songs, 'song')},{' '}
                {plural(checked.summary.counts.setlists, 'service')}, {plural(checked.summary.counts.performances, 'performance')} in the history.
              </p>
              <p className="mt-2 text-sm">
                It replaces the whole library on this computer. Levora first saves the current library to the backups folder, so this can be
                undone, then restarts.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  className="min-h-11 rounded-xl bg-danger px-4 text-sm font-semibold text-white disabled:opacity-50"
                  onClick={() =>
                    void run(async () => {
                      await bridge.restoreBackup(checked.token)
                      return 'Restoring… Levora is restarting.'
                    })
                  }
                >
                  Restore and restart
                </button>
                <button type="button" className={BUTTON} onClick={() => setChecked(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="py-4">
            <div className="font-medium">In the backups folder</div>
            {status?.lastError && (
              <p role="alert" className="mt-2 text-sm text-danger">
                The last automatic backup failed: {status.lastError}
              </p>
            )}
            {entries.length === 0 ? (
              <p className="mt-1 text-sm text-muted">None yet. The first automatic backup is made shortly after Levora starts.</p>
            ) : (
              <ul aria-label="Backups in the folder" className="mt-2 divide-y divide-line">
                {shown.map((b) => (
                  <li key={b.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span>
                      {when(b.createdAt)} <span className="text-muted">· {REASON[b.reason]} · {size(b.bytes)}</span>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Restore the backup from ${when(b.createdAt)}`}
                      className="min-h-9 rounded-lg border border-line px-3 text-sm hover:bg-raised disabled:opacity-50"
                      onClick={() =>
                        void run(async () => {
                          setChecked(await bridge.checkFolderBackup(b.name))
                          return null
                        })
                      }
                    >
                      Restore…
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {entries.length > 4 && (
              <button type="button" className="mt-2 text-sm text-accent" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${entries.length}`}
              </button>
            )}
          </div>
        </>
      )}
      <Field label="Support report" hint="Version, setup and recent errors, to send to support. No songs, names or network addresses.">
        <button
          type="button"
          disabled={busy}
          className={BUTTON}
          onClick={() =>
            void run(async () => {
              const r = await bridge.saveSupportReport()
              return r.saved ? `Report saved to ${r.path}` : null
            })
          }
        >
          Save a support report…
        </button>
      </Field>
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`pb-4 text-sm ${message.tone === 'error' ? 'text-danger' : 'text-accent'}`}>
          {message.text}
        </p>
      )}
    </Section>
  )
}

function engineLine(status: ReturnType<typeof useEngineStatus>): string {
  if (!status || status.state === 'unavailable') return 'No audio output detected.'
  if (status.sampleRate === 0) return 'The audio device starts when you play.'
  const mb = (status.sampleMemoryBytes / (1024 * 1024)).toFixed(1)
  return `${Math.round(status.sampleRate / 1000)} kHz · ${status.outputLatencyMs} ms output latency · ${mb} MB of samples loaded · ${status.recoveries} recoveries`
}

function VolumeSlider({ label, value, onChange }: { label: string; value: number; onChange(v: number): void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <label className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        min={0}
        max={100}
        value={Math.round(draft * 100)}
        onChange={(e) => setDraft(Number(e.target.value) / 100)}
        onPointerUp={() => onChange(draft)}
        onKeyUp={() => onChange(draft)}
        onBlur={() => draft !== value && onChange(draft)}
        className="w-48 accent-[var(--accent)]"
      />
      <span className="w-10 text-right text-sm tabular-nums">{Math.round(draft * 100)}</span>
    </label>
  )
}
