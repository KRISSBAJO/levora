import { useEffect, useState } from 'react'
import { outputPlan, pairLabel, type RoutingMode, type RoutingSettings } from '@shared/mixer'
import type { OutputDevice } from '../audio/engine'
import { useEngineStatus, usePerformance } from '../audio/PerformanceContext'
import { useSettings } from '../settings/SettingsContext'
import { Meter } from './meters'

const MODES: Array<{ id: RoutingMode; title: string; body: string }> = [
  { id: 'stereo', title: 'Stereo', body: 'Everything on outputs 1–2. For a laptop into the desk, or a small room.' },
  {
    id: 'split',
    title: 'Split: house left, click right',
    body: 'Drums in mono on output 1 for the house; the click (with some drums) on output 2 for in-ears. Works with any stereo output.'
  },
  {
    id: 'multi',
    title: 'Audio interface: separate outputs',
    body: 'House mix and musicians’ mix on their own output pairs. Needs an interface with 4 or more outputs.'
  }
]

const outName = (outs: number[]): string =>
  outs.length === 1 ? `Output ${outs[0] + 1}` : `Outputs ${outs[0] + 1}–${outs[outs.length - 1] + 1}`

/** Where the sound goes: the house (front of house) and the musicians' click. */
export function OutputsTab() {
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const status = useEngineStatus(perf?.engine)
  const [devices, setDevices] = useState<OutputDevice[]>([])
  const refresh = (): void => void perf?.engine.listOutputDevices().then(setDevices, () => setDevices([]))
  useEffect(refresh, [perf]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!settings) return null

  const r = settings.routing
  const set = (patch: Partial<RoutingSettings>): void => void update({ routing: { ...r, ...patch } })
  const started = (status?.outputChannels ?? 0) > 0
  const channels = status?.outputChannels || 2
  const plan = status?.outputs ?? outputPlan(r, channels)
  const pairs = Array.from({ length: Math.max(1, Math.floor(channels / 2)) }, (_, i) => i * 2)
  const missing = settings.outputDeviceId !== '' && !devices.some((d) => d.deviceId === settings.outputDeviceId)

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
      <div className="flex flex-col gap-4">
        <section aria-label="Output device" className="rounded-3xl border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Output device</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              aria-label="Output device"
              value={settings.outputDeviceId}
              onChange={(e) => void update({ outputDeviceId: e.target.value })}
              className="h-11 min-w-64 rounded-xl border border-line bg-raised px-3 text-sm font-semibold"
            >
              <option value="">System default</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
              {missing && <option value={settings.outputDeviceId}>Disconnected device</option>}
            </select>
            <button type="button" onClick={refresh} className="min-h-11 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised">
              Refresh
            </button>
            {!started && (
              <button
                type="button"
                onClick={() => void perf?.engine.ensureRunning(false)}
                className="min-h-11 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised"
              >
                Start audio to read the device
              </button>
            )}
          </div>
          <p className="mt-2 text-sm text-muted" aria-live="polite">
            {status?.deviceWarning ??
              (started
                ? `This device offers ${channels} output channel${channels === 1 ? '' : 's'}${status ? ` at ${Math.round(status.sampleRate / 1000)} kHz, ${status.outputLatencyMs} ms latency` : ''}.`
                : 'The number of outputs is read when audio starts.')}
          </p>
        </section>

        <section aria-label="Routing" className="rounded-3xl border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Routing</h2>
          <div role="radiogroup" aria-label="Routing mode" className="mt-3 grid gap-2 md:grid-cols-3">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={r.mode === m.id}
                onClick={() => set({ mode: m.id })}
                className={`rounded-2xl border p-3 text-left ${r.mode === m.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
              >
                <span className={`block font-semibold ${r.mode === m.id ? 'text-accent' : ''}`}>{m.title}</span>
                <span className="mt-1 block text-xs text-muted">{m.body}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-3">
            {r.mode === 'multi' && (
              <div className="flex flex-wrap gap-4">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-muted">House (front of house)</span>
                  <select aria-label="House outputs" value={r.fohPair} onChange={(e) => set({ fohPair: Number(e.target.value) })} className="h-10 rounded-xl border border-line bg-raised px-3 font-semibold">
                    {pairs.map((p) => (
                      <option key={p} value={p}>
                        Outputs {pairLabel(p)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-muted">Musicians (click and in-ears)</span>
                  <select
                    aria-label="Musician outputs"
                    value={r.monitorPair}
                    onChange={(e) => set({ monitorPair: Number(e.target.value) })}
                    className="h-10 rounded-xl border border-line bg-raised px-3 font-semibold"
                  >
                    {pairs.map((p) => (
                      <option key={p} value={p}>
                        Outputs {pairLabel(p)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {r.mode !== 'split' && (
              <label className="flex items-center gap-3 text-sm">
                <input type="checkbox" role="switch" aria-label="House in mono" checked={r.fohMono} onChange={(e) => set({ fohMono: e.target.checked })} className="size-5 accent-[var(--accent)]" />
                <span>
                  <span className="font-semibold">House in mono</span>
                  <span className="block text-xs text-muted">For a mono church system: everyone hears the whole kit wherever they sit.</span>
                </span>
              </label>
            )}
            {r.mode === 'stereo' && (
              <label className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="Click in the house"
                  checked={r.clickInMain}
                  onChange={(e) => set({ clickInMain: e.target.checked })}
                  className="size-5 accent-[var(--accent)]"
                />
                <span>
                  <span className="font-semibold">Click in the house</span>
                  <span className="block text-xs text-muted">Turn off in services so the congregation never hears the count-in or metronome.</span>
                </span>
              </label>
            )}
            {r.mode !== 'stereo' && (
              <label className="flex max-w-md flex-col gap-1 text-sm">
                <span className="flex justify-between">
                  <span className="font-semibold">Drums in the musicians’ mix</span>
                  <span className="tabular-nums text-muted">{Math.round(r.monitorDrums * 100)} %</span>
                </span>
                <input
                  type="range"
                  aria-label="Drums in the musicians’ mix"
                  min={0}
                  max={100}
                  value={Math.round(r.monitorDrums * 100)}
                  onChange={(e) => set({ monitorDrums: Number(e.target.value) / 100 })}
                  className="accent-[var(--accent)]"
                />
              </label>
            )}
          </div>
        </section>

        <p className="text-xs text-muted">
          The house and the musicians always share one audio device and one clock, so the click can never drift from the drums. If your
          interface shows outputs 3–4 as a separate device in Windows, use Split, or set its driver to offer all outputs as one device.
        </p>
      </div>

      <aside aria-label="Output summary" className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">What goes where</h2>
        <ul className="flex flex-col gap-2 text-sm">
          <li className="rounded-xl bg-raised px-3 py-2">
            <span className="font-semibold">{outName(plan.foh)}:</span> house, drums{plan.foh.length === 1 ? ' in mono' : ''}
            {plan.clickInMain ? ' and click' : ''}
          </li>
          {plan.monitor.length > 0 && (
            <li className="rounded-xl bg-raised px-3 py-2">
              <span className="font-semibold">{outName(plan.monitor)}:</span> musicians, click
              {r.monitorDrums > 0 ? ` and drums at ${Math.round(r.monitorDrums * 100)} %` : ' only'}
            </li>
          )}
          {!plan.clickInMain && plan.monitor.length === 0 && <li className="rounded-xl bg-raised px-3 py-2 text-muted">The click is not sent anywhere.</li>}
        </ul>
        {plan.warning && (
          <p role="alert" className="rounded-xl border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
            {plan.warning}
          </p>
        )}
        <div className="flex justify-center gap-6">
          <div className="flex flex-col items-center gap-1">
            <div className="flex h-32 gap-1">
              <Meter label="House left meter" read={(l) => l.main[0]} />
              <Meter label="House right meter" read={(l) => l.main[1]} />
            </div>
            <span className="text-xs text-muted">House</span>
          </div>
          {plan.monitor.length > 0 && (
            <div className="flex flex-col items-center gap-1">
              <div className="flex h-32 gap-1">
                <Meter label="Musicians left meter" read={(l) => l.monitor[0]} />
                <Meter label="Musicians right meter" read={(l) => l.monitor[1]} />
              </div>
              <span className="text-xs text-muted">Musicians</span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => void perf?.engine.testOutput('main')} className="min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink">
            Test the house: kick and snare
          </button>
          <button type="button" onClick={() => void perf?.engine.testOutput('monitor')} className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
            Test the musicians: click
          </button>
          <p className="text-xs text-muted">Play each test and check it comes out of the right channel on the desk before the service.</p>
        </div>
      </aside>
    </div>
  )
}
