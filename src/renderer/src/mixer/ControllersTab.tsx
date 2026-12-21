import { useState } from 'react'
import {
  GM_PAD_MAP,
  HARDWARE_ACTIONS,
  VELOCITY_CURVES,
  describeTrigger,
  noteName,
  sameTrigger,
  type HardwareAction,
  type HardwareSettings,
  type Mapping,
  type VelocityCurve
} from '@shared/hardware'
import { INSTRUMENTS, type InstrumentId } from '@shared/kit'
import { useHardware } from '../hardware/HardwareContext'
import { useSettings } from '../settings/SettingsContext'

const STATUS: Record<string, string> = {
  off: 'MIDI is off.',
  unsupported: 'This system has no MIDI support.',
  starting: 'Connecting to MIDI…',
  ready: 'Listening to MIDI.',
  denied: 'MIDI access was refused.'
}
const CURVE_LABEL: Record<VelocityCurve, string> = { soft: 'Soft (easier loud)', linear: 'Even', hard: 'Hard (easier quiet)' }

let nextId = 0
const mappingId = (): string => `m${Date.now().toString(36)}${(nextId++).toString(36)}`

/** MIDI pads and keyboards, foot pedals and keys: learn a control, choose what it does. */
export function ControllersTab() {
  const { settings, update } = useSettings()
  const hw = useHardware()
  const [message, setMessage] = useState<string | null>(null)
  if (!settings) return null
  const h = settings.hardware
  const set = (patch: Partial<HardwareSettings>): Promise<void> => update({ hardware: { ...h, ...patch } })

  const learnAction = async (action: HardwareAction): Promise<void> => {
    setMessage(null)
    const t = await hw.learn(`action:${action}`)
    if (!t) return
    const taken = h.mappings.find((m) => sameTrigger(m.trigger, t))
    const mappings: Mapping[] = [...h.mappings.filter((m) => !sameTrigger(m.trigger, t)), { id: mappingId(), action, trigger: t }]
    await set({ mappings })
    const label = HARDWARE_ACTIONS.find((a) => a.id === action)!.label
    setMessage(
      taken && taken.action !== action
        ? `${describeTrigger(t)} now does ${label} (it did ${HARDWARE_ACTIONS.find((a) => a.id === taken.action)!.label}).`
        : `${describeTrigger(t)} does ${label}.`
    )
  }

  const learnPad = async (): Promise<void> => {
    setMessage(null)
    const t = await hw.learn('pad')
    if (!t) return
    if (t.source !== 'midi' || t.type !== 'note') return setMessage('Hit a pad or key that sends a note.')
    const n = String(t.number)
    if (!h.padMap[n]) await set({ padMap: { ...h.padMap, [n]: 'snare' } })
    setMessage(`Note ${noteName(t.number)} (${t.number}) added. Choose its drum.`)
  }

  const padNotes = Object.keys(h.padMap)
    .map(Number)
    .sort((a, b) => a - b)

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_24rem]">
      <div className="flex flex-col gap-4">
        <section aria-label="MIDI" className="rounded-3xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="flex-1 text-lg font-semibold">MIDI devices</h2>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                role="switch"
                aria-label="Use MIDI devices"
                checked={h.midiEnabled}
                onChange={(e) => void set({ midiEnabled: e.target.checked })}
                className="size-5 accent-[var(--accent)]"
              />
              Use MIDI devices
            </label>
          </div>
          <p className="mt-1 text-sm text-muted" aria-live="polite">
            {STATUS[hw.status]} Drum pads, keyboards and MIDI foot switches work anywhere in Levora, without a driver.
          </p>
          {h.midiEnabled && (
            <ul aria-label="Connected MIDI devices" className="mt-3 flex flex-col gap-1.5">
              {hw.devices.length === 0 && hw.status === 'ready' && <li className="text-sm text-muted">No MIDI device connected. Plug one in: it appears here.</li>}
              {hw.devices.map((d) => (
                <li key={d.id} className="flex items-center gap-2 rounded-xl bg-raised px-3 py-2 text-sm">
                  <span className={`size-2 rounded-full ${d.connected ? 'bg-ok' : 'bg-line'}`} />
                  <span className="font-semibold">{d.name}</span>
                  {!d.connected && <span className="text-muted">disconnected</span>}
                </li>
              ))}
            </ul>
          )}
          {hw.activity && (
            <p className="mt-2 text-xs text-muted" aria-live="polite">
              Last: {hw.activity.text || 'message'} from {hw.activity.device}
            </p>
          )}
        </section>

        <section aria-label="Controls" className="rounded-3xl border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Pedals and buttons</h2>
          <p className="mt-1 text-sm text-muted">
            Press Learn, then the pedal, pad, MIDI button or key. Keys work on the Live Stage (USB page-turner pedals type keys). Stop and
            Panic act at once; the rest follow the stage lock.
          </p>
          {message && (
            <p role="status" className="mt-2 text-sm text-ok">
              {message}
            </p>
          )}
          <ul className="mt-3 flex flex-col divide-y divide-line" aria-label="Actions">
            {HARDWARE_ACTIONS.map((a) => {
              const mine = h.mappings.filter((m) => m.action === a.id)
              const learning = hw.learning === `action:${a.id}`
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className={`w-44 font-semibold ${a.id === 'panic' ? 'text-danger' : ''}`}>{a.label}</span>
                  <span className="flex flex-1 flex-wrap gap-1.5">
                    {mine.map((m) => (
                      <span key={m.id} className="flex items-center gap-1 rounded-lg bg-raised py-0.5 pl-2 pr-1 text-xs">
                        {describeTrigger(m.trigger)}
                        <button
                          type="button"
                          aria-label={`Remove ${describeTrigger(m.trigger)} from ${a.label}`}
                          onClick={() => void set({ mappings: h.mappings.filter((x) => x.id !== m.id) })}
                          className="rounded px-1 text-muted hover:text-danger"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    {mine.length === 0 && !learning && <span className="text-xs text-muted">Not assigned</span>}
                    {learning && <span className="text-xs font-semibold text-accent">Press a pedal, pad or key… (Esc cancels)</span>}
                  </span>
                  <button
                    type="button"
                    aria-label={learning ? `Cancel learning ${a.label}` : `Learn ${a.label}`}
                    onClick={() => (learning ? hw.cancelLearn() : void learnAction(a.id))}
                    className={`min-h-9 rounded-lg px-3 text-xs font-semibold ${learning ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
                  >
                    {learning ? 'Cancel' : 'Learn'}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <section aria-label="Drum pads" className="flex flex-col gap-3 self-start rounded-3xl border border-line bg-surface p-5">
        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-lg font-semibold">Drum pads</h2>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              role="switch"
              aria-label="Play drums from MIDI notes"
              checked={h.padsEnabled}
              onChange={(e) => void set({ padsEnabled: e.target.checked })}
              className="size-5 accent-[var(--accent)]"
            />
            On
          </label>
        </div>
        <p className="text-sm text-muted">Electronic kits and keyboards play Levora’s drums through the mixer. Notes assigned to a pedal action above do not.</p>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted">MIDI channel</span>
            <select
              aria-label="Pad MIDI channel"
              value={h.padChannel ?? ''}
              onChange={(e) => void set({ padChannel: e.target.value ? Number(e.target.value) : null })}
              className="h-9 rounded-lg border border-line bg-raised px-2 text-sm font-semibold"
            >
              <option value="">Any</option>
              {Array.from({ length: 16 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                  {i === 9 ? ' (drums)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted">Velocity</span>
            <select
              aria-label="Velocity curve"
              value={h.velocityCurve}
              onChange={(e) => void set({ velocityCurve: e.target.value as VelocityCurve })}
              className="h-9 rounded-lg border border-line bg-raised px-2 text-sm font-semibold"
            >
              {VELOCITY_CURVES.map((c) => (
                <option key={c} value={c}>
                  {CURVE_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ul aria-label="Pad notes" className="flex max-h-96 flex-col gap-1 overflow-y-auto">
          {padNotes.map((n) => (
            <li key={n} className="flex items-center gap-2 text-sm">
              <span className="w-20 tabular-nums text-muted">
                {noteName(n)} <span className="text-xs">({n})</span>
              </span>
              <select
                aria-label={`Note ${n} drum`}
                value={h.padMap[String(n)]}
                onChange={(e) => void set({ padMap: { ...h.padMap, [String(n)]: e.target.value as InstrumentId } })}
                className="h-8 flex-1 rounded-lg border border-line bg-raised px-2 text-sm"
              >
                {INSTRUMENTS.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Remove note ${n}`}
                onClick={() => {
                  const next = { ...h.padMap }
                  delete next[String(n)]
                  void set({ padMap: next })
                }}
                className="rounded px-1.5 text-muted hover:text-danger"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => (hw.learning === 'pad' ? hw.cancelLearn() : void learnPad())}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold ${hw.learning === 'pad' ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
          >
            {hw.learning === 'pad' ? 'Hit a pad… (Esc cancels)' : '+ Learn a pad'}
          </button>
          <button type="button" onClick={() => void set({ padMap: GM_PAD_MAP })} className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-raised">
            Reset to General MIDI
          </button>
        </div>
      </section>
    </div>
  )
}
