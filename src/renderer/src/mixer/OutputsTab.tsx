import { useEffect, useState } from 'react'
import { outputPlan, pairLabel, type RoutingMode, type RoutingSettings } from '@shared/mixer'
import type { OutputDevice } from '../audio/engine'
import { useEngineStatus, usePerformance } from '../audio/PerformanceContext'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { useSettings } from '../settings/SettingsContext'
import { Knob } from './controls'
import { Meter } from './meters'

const MODES: Array<{ id: RoutingMode; icon: BandIconName; name: string; hint: string; title: string }> = [
  { id: 'stereo', icon: 'laptop', name: 'One cable', hint: 'Laptop into the desk', title: 'Everything on outputs 1–2.' },
  { id: 'split', icon: 'headphones', name: 'Split cable', hint: 'Left: house. Right: click', title: 'The house in mono on output 1, the click on output 2. Works with any stereo output.' },
  { id: 'multi', icon: 'plug', name: 'Audio interface', hint: 'Its own outputs for each', title: 'House and musicians on their own pairs. Needs 4 or more outputs.' }
]

/** Where the sound goes, drawn as the cables it travels through. */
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
  const ears = plan.monitor.length > 0
  const separate = r.mode === 'multi' && channels >= 4
  const drums = Math.round(r.monitorDrums * 100)
  const plugs = (outs: number[]) => <span className="patch-plugs" aria-hidden="true">{outs.map((o) => <i key={o}>{o + 1}</i>)}</span>
  const outs = (list: number[]): string => (list.length === 1 ? `Output ${list[0] + 1}` : `Outputs ${list[0] + 1}–${list[list.length - 1] + 1}`)
  const pairPick = (label: string, value: number, other: number, on: (p: number) => void) => (
    <label className="patch-pair"><BandIcon name="plug" size={17} /><select aria-label={label} value={value} onChange={(e) => on(Number(e.target.value))}>
      {pairs.map((p) => <option key={p} value={p} disabled={p === other}>Outputs {pairLabel(p)}</option>)}
    </select></label>
  )

  return (
    <>
      <div role="radiogroup" aria-label="How Levora is connected" className="patch-modes">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={r.mode === m.id} title={m.title} onClick={() => set({ mode: m.id })}>
            <BandIcon name={m.icon} size={30} /><span><strong>{m.name}</strong><small>{m.hint}</small></span>
          </button>
        ))}
      </div>

      {plan.warning && <p role="alert" className="patch-warning"><Icon name="alert" />{plan.warning}</p>}

      <section aria-label="Where the sound goes" className="patch">
        <div className="patch-source" data-from="band"><BandIcon name="congas" size={34} /><strong>Band</strong></div>
        <div className="patch-source" data-from="click"><Icon name="metronome" size={34} /><strong>Click</strong></div>
        <svg className="patch-cables" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path data-from="band" d="M0 25C45 25 55 25 100 25" />
          <path data-from="band" data-off={!ears || drums === 0} style={{ opacity: ears ? 0.25 + r.monitorDrums * 0.75 : undefined }} d="M0 25C50 25 50 68 100 68" />
          <path data-from="click" data-off={!plan.clickInMain} d="M0 75C50 75 50 32 100 32" />
          <path data-from="click" data-off={!ears} d="M0 75C45 75 55 75 100 75" />
        </svg>

        <section aria-label="House" className="patch-end">
          <BandIcon name="speaker" size={40} />
          <div className="patch-what">
            <h2>House {plugs(plan.foh)}</h2>
            <p>{outs(plan.foh)}: band{plan.foh.length === 1 ? ' in mono' : ''}{plan.clickInMain ? ' and click' : ''}</p>
            <div className="patch-set">
              {separate && pairPick('House outputs', r.fohPair, r.monitorPair, (fohPair) => set({ fohPair }))}
              {r.mode !== 'split' && <button type="button" role="switch" className="mus-toggle" aria-label="House in mono" aria-checked={r.fohMono} title="Everyone hears the whole band wherever they sit" onClick={() => set({ fohMono: !r.fohMono })}><BandIcon name="speaker" size={18} />Mono</button>}
              {!ears && <button type="button" role="switch" className="mus-toggle" aria-label="Click in the house" aria-checked={r.clickInMain} title="Turn off so the congregation never hears the click" onClick={() => set({ clickInMain: !r.clickInMain })}><Icon name="metronome" size={18} />Click</button>}
            </div>
          </div>
          <div className="patch-meters"><Meter label="House left meter" read={(l) => l.main[0]} /><Meter label="House right meter" read={(l) => l.main[1]} /></div>
          <button type="button" className="patch-test" aria-label="Test the house: kick and snare" title="Test: kick and snare" onClick={() => void perf?.engine.testOutput('main')}><Icon name="play" size={18} />Test</button>
        </section>

        <section aria-label="Musicians" className="patch-end" data-off={!ears}>
          <BandIcon name="headphones" size={40} />
          <div className="patch-what">
            <h2>Musicians {plugs(plan.monitor)}</h2>
            <p>{ears ? `${outs(plan.monitor)}: click${drums ? ` and band at ${drums} %` : ' only'}` : r.mode === 'multi' ? 'Not connected' : 'Not on this cable. Choose Split cable for in-ears.'}</p>
            {separate && ears && <div className="patch-set">{pairPick('Musician outputs', r.monitorPair, r.fohPair, (monitorPair) => set({ monitorPair }))}</div>}
          </div>
          {ears && <>
            <Knob label="Band in the musicians’ mix" name="Band" size={48} value={drums} min={0} max={100} step={1} reset={40} format={(v) => `${v} %`} onChange={(v) => set({ monitorDrums: v / 100 })} />
            <div className="patch-meters"><Meter label="Musicians left meter" read={(l) => l.monitor[0]} /><Meter label="Musicians right meter" read={(l) => l.monitor[1]} /></div>
            <button type="button" className="patch-test" aria-label="Test the musicians: click" title="Test: click" onClick={() => void perf?.engine.testOutput('monitor')}><Icon name="play" size={18} />Test</button>
          </>}
        </section>
      </section>

      <section aria-label="Sound device" className="patch-device">
        <BandIcon name="plug" size={26} />
        <select aria-label="Output device" value={settings.outputDeviceId} onChange={(e) => void update({ outputDeviceId: e.target.value })}>
          <option value="">This computer’s default</option>
          {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
          {missing && <option value={settings.outputDeviceId}>Disconnected device</option>}
        </select>
        <button type="button" aria-label="Look for devices" title="Look for devices" onClick={refresh}><Icon name="repeat" size={18} /></button>
        <div className="patch-row" aria-hidden="true">
          {started && Array.from({ length: Math.min(16, channels) }, (_, i) => <i key={i} data-use={plan.foh.includes(i) ? 'house' : plan.monitor.includes(i) ? 'ears' : ''}>{i + 1}</i>)}
        </div>
        <p aria-live="polite">
          {status?.deviceWarning ?? (started
            ? `${channels} output${channels === 1 ? '' : 's'}${status ? ` · ${Math.round(status.sampleRate / 1000)} kHz · ${status.outputLatencyMs} ms` : ''}`
            : 'Outputs are read when audio starts.')}
        </p>
        {!started && <button type="button" onClick={() => void perf?.engine.ensureRunning(false)}>Start audio</button>}
      </section>
      {r.mode === 'multi' && !separate && <p className="patch-tip">If Windows lists outputs 3–4 as a separate device, use Split cable, or set the interface’s driver to offer all outputs as one device.</p>}
    </>
  )
}
