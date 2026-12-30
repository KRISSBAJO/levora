import { useEffect, useState, type ReactNode } from 'react'
import {
  GM_PAD_MAP, HARDWARE_ACTIONS, VELOCITY_CURVES, actionLabel, describeTrigger, noteName, sameTrigger,
  type HardwareAction, type HardwareSettings, type Mapping, type VelocityCurve
} from '@shared/hardware'
import { INSTRUMENTS, type InstrumentId } from '@shared/kit'
import { usePerformance } from '../audio/PerformanceContext'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { Choices, More } from '../band/parts'
import { Icon, type IconName } from '../components/Icon'
import { useHardware } from '../hardware/HardwareContext'
import { TempoSync } from '../team/TeamPage'
import { useSettings } from '../settings/SettingsContext'

const STATUS: Record<string, string> = {
  off: 'Off',
  unsupported: 'This system has no MIDI support.',
  starting: 'Connecting…',
  ready: 'Plug a pedal, pad or keyboard in. It appears here.',
  denied: 'MIDI access was refused.'
}
const CURVES: Record<VelocityCurve, { name: string; description: string }> = {
  soft: { name: 'Light', description: 'Soft hits play louder' },
  linear: { name: 'Even', description: 'Plays as you hit' },
  hard: { name: 'Heavy', description: 'Hit harder for loud' }
}
const ACTION_ICON: Record<HardwareAction, IconName> = {
  play: 'play', stop: 'stop', panic: 'octagon', 'count-in': 'metronome', worship: 'spark', praise: 'drum', fill: 'fill', break: 'pause',
  ending: 'flag', repeat: 'repeat', build: 'up', 'bring-down': 'down', pad: 'wave', again: 'repeat', verse: 'list', chorus: 'users', bridge: 'expand', tag: 'flag', tap: 'hands', 'next-song': 'chevron', 'previous-song': 'chevron', metronome: 'metronome', 'next-words': 'message', 'previous-words': 'message', 'blank-words': 'tablet'
}
const SHORT: Partial<Record<HardwareAction, string>> = { fill: 'Fill', pad: 'Pad', again: 'Again', tag: 'Tag', metronome: 'Click', 'next-words': 'Next words', 'previous-words': 'Previous words', 'blank-words': 'Black screen' }
const PAD_ICON: Record<InstrumentId, BandIconName> = {
  kick: 'kick', snare: 'snare', rim: 'snare', hatClosed: 'cymbal', hatOpen: 'cymbal', hatPedal: 'pedal', tomHigh: 'bongos', tomMid: 'bongos', tomFloor: 'congas',
  crash: 'cymbal', crash2: 'cymbal', ride: 'cymbal', splash: 'cymbal', cowbell: 'ogene', tambourine: 'pad', shaker: 'shekere'
}

let nextId = 0
const mappingId = (): string => `m${Date.now().toString(36)}${(nextId++).toString(36)}`

/** A pedalboard and a set of pads: tap one here, then press the real one. */
export function ControllersTab() {
  const { settings, update } = useSettings()
  const hw = useHardware()
  const engine = usePerformance()?.engine
  const [message, setMessage] = useState<string | null>(null)
  const [pad, setPad] = useState<InstrumentId>('snare')
  const [hit, setHit] = useState<{ id: InstrumentId; n: number } | null>(null)

  // Light the pad whose drum is sounding, whoever played it.
  useEffect(() => {
    if (!engine) return
    const timers = new Set<number>()
    let n = 0
    const release = engine.onDrumHit((id, delay) => {
      if (!id || !INSTRUMENTS.some((i) => i.id === id)) return
      const t = window.setTimeout(() => {
        timers.delete(t)
        setHit({ id: id as InstrumentId, n: ++n })
      }, delay)
      timers.add(t)
    })
    return () => {
      release()
      timers.forEach((t) => window.clearTimeout(t))
    }
  }, [engine])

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
    setMessage(taken && taken.action !== action
      ? `${describeTrigger(t)} now does ${actionLabel(action)} (it did ${actionLabel(taken.action)}).`
      : `${describeTrigger(t)} does ${actionLabel(action)}.`)
  }

  const learnPad = async (drum: InstrumentId): Promise<void> => {
    setMessage(null)
    const t = await hw.learn('pad')
    if (!t) return
    if (t.source !== 'midi' || t.type !== 'note') return setMessage('Hit a pad or key that sends a note.')
    await set({ padMap: { ...h.padMap, [String(t.number)]: drum } })
    setMessage(`Pad ${noteName(t.number)} plays ${INSTRUMENTS.find((i) => i.id === drum)!.name}.`)
  }
  const play = async (id: InstrumentId): Promise<void> => {
    if (!engine) return
    await engine.ensureRunning(false)
    engine.trigger(id, engine.now() + 0.01, { velocity: 0.85, bus: 'drums' })
  }

  const notesOf = (id: InstrumentId): number[] => Object.keys(h.padMap).filter((n) => h.padMap[n] === id).map(Number).sort((a, b) => a - b)
  const drum = INSTRUMENTS.find((i) => i.id === pad)!
  const chip = (text: ReactNode, label: string, remove: () => void, key: string | number) => (
    <span key={key} className="ctl-chip">{text}<button type="button" aria-label={label} title={label} onClick={remove}>×</button></span>
  )

  return (
    <>
      <section aria-label="MIDI" className="ctl-devices" data-on={h.midiEnabled}>
        <button type="button" role="switch" className="mus-toggle" aria-label="Use MIDI devices" aria-checked={h.midiEnabled} onClick={() => void set({ midiEnabled: !h.midiEnabled })}>
          <BandIcon name="plug" size={18} />MIDI
        </button>
        {h.midiEnabled && hw.devices.length > 0 ? (
          <ul aria-label="Connected MIDI devices">{hw.devices.map((d) => <li key={d.id} data-connected={d.connected}><i />{d.name}{!d.connected && ' (unplugged)'}</li>)}</ul>
        ) : <span aria-live="polite">{h.midiEnabled ? STATUS[hw.status] : 'Turn on for pads, keyboards and MIDI pedals. USB page-turners work without it.'}</span>}
        {hw.activity && <span key={hw.activity.at} className="ctl-activity" title="Last message"><i />{hw.activity.text || 'message'}</span>}
      </section>

      <section aria-label="Pedalboard" className="ctl-board">
        <header>
          <h2>Pedalboard</h2>
          <p role="status">{message ?? (hw.learning?.startsWith('action:') ? '' : 'Tap a pedal here, then press the real one.')}</p>
        </header>
        <ul aria-label="Actions">
          {HARDWARE_ACTIONS.map((a) => {
            const mine = h.mappings.filter((m) => m.action === a.id)
            const learning = hw.learning === `action:${a.id}`
            return (
              <li key={a.id} className="ctl-pedal" data-action={a.id} data-set={mine.length > 0} data-learning={learning}>
                <button type="button" title={a.label} aria-label={learning ? `Cancel learning ${a.label}` : `Learn ${a.label}`} onClick={() => (learning ? hw.cancelLearn() : void learnAction(a.id))}>
                  <i className="ctl-led" />
                  <Icon name={ACTION_ICON[a.id]} size={26} className={a.id === 'next-song' ? 'rotate-180' : ''} />
                  <strong>{SHORT[a.id] ?? a.label}</strong>
                  {learning && <em>Press a pedal, pad or key</em>}
                  <b />
                </button>
                {mine.length > 0 && <div>{mine.map((m) => chip(describeTrigger(m.trigger), `Remove ${describeTrigger(m.trigger)} from ${a.label}`, () => void set({ mappings: h.mappings.filter((x) => x.id !== m.id) }), m.id))}</div>}
              </li>
            )
          })}
        </ul>
        <p className="ctl-small">Stop and Panic always work at once. The rest follow the stage lock, and keys work on the Live Stage.</p>
      </section>

      <TempoSync />

      <section aria-label="Drum pads" className="ctl-pads">
        <header>
          <h2>Drum pads</h2>
          <button type="button" role="switch" className="mus-toggle" aria-label="Play drums from MIDI notes" aria-checked={h.padsEnabled} onClick={() => void set({ padsEnabled: !h.padsEnabled })}><BandIcon name="snare" size={18} />{h.padsEnabled ? 'On' : 'Off'}</button>
        </header>
        <div className="ctl-pads-body">
          <div className="ctl-grid" data-off={!h.padsEnabled}>
            {INSTRUMENTS.map((i) => (
              <button key={i.id} type="button" data-group={i.group} aria-pressed={pad === i.id} aria-label={`${i.name} pad`} onClick={() => { setPad(i.id); void play(i.id) }}>
                {hit?.id === i.id && <i key={hit.n} />}
                <BandIcon name={PAD_ICON[i.id]} size={26} /><span>{i.name}</span>
              </button>
            ))}
          </div>
          <div className="ctl-pad">
            <h3><BandIcon name={PAD_ICON[pad]} size={30} />{drum.name}</h3>
            <div>{notesOf(pad).map((n) => chip(`${noteName(n)} (${n})`, `Remove note ${n}`, () => { const next = { ...h.padMap }; delete next[String(n)]; void set({ padMap: next }) }, n))}
              {notesOf(pad).length === 0 && <span className="ctl-small">No pad plays this yet.</span>}</div>
            <button type="button" className="ctl-learn" data-learning={hw.learning === 'pad'} disabled={!h.midiEnabled} onClick={() => (hw.learning === 'pad' ? hw.cancelLearn() : void learnPad(pad))}>
              <BandIcon name="tap" size={20} />{hw.learning === 'pad' ? 'Hit your pad now' : 'Choose its pad'}
            </button>
            {!h.midiEnabled && <span className="ctl-small">Turn MIDI on first, at the top.</span>}
            <Choices label="Touch" value={h.velocityCurve} items={VELOCITY_CURVES.map((id) => ({ id, ...CURVES[id] }))} onPick={(velocityCurve) => void set({ velocityCurve })} />
            <More label="More">
              <div className="ctl-more">
                <label>MIDI channel<select aria-label="Pad MIDI channel" value={h.padChannel ?? ''} onChange={(e) => void set({ padChannel: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Any</option>
                  {Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>{i + 1}{i === 9 ? ' (drums)' : ''}</option>)}
                </select></label>
                <button type="button" className="mus-toggle" onClick={() => void set({ padMap: GM_PAD_MAP })}><Icon name="repeat" size={17} />Standard pads</button>
              </div>
            </More>
          </div>
        </div>
      </section>
    </>
  )
}
