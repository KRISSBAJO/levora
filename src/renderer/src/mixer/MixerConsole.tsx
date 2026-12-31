import { useState, type ReactNode } from 'react'
import {
  CHANNELS, DELAY_DIVISIONS, DELAY_LABEL, FADER_MAX_DB, FADER_MIN_DB, dbToGain, flatChannel, formatDb, formatPan, gainToDb,
  type ChannelId, type ChannelSettings, type DelayDivision, type MixerSettings
} from '@shared/mixer'
import { Choices } from '../band/parts'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { Fader, Knob } from './controls'
import { EqGraph } from './EqGraph'
import { useMixer } from './MixerContext'
import { Meter, ReductionMeter } from './meters'

const FACE: Record<ChannelId, { icon: BandIconName; group: 'kit' | 'band' }> = {
  kick: { icon: 'kick', group: 'kit' }, snare: { icon: 'snare', group: 'kit' }, hihat: { icon: 'cymbal', group: 'kit' },
  toms: { icon: 'bongos', group: 'kit' }, cymbals: { icon: 'cymbal', group: 'kit' }, percussion: { icon: 'shekere', group: 'kit' },
  bass: { icon: 'finger', group: 'band' }, keys: { icon: 'piano', group: 'band' }, organ: { icon: 'organ', group: 'band' }, guitar: { icon: 'guitar', group: 'band' }, sax: { icon: 'sax', group: 'band' }, trumpet: { icon: 'trumpet', group: 'band' }, hand: { icon: 'djembe', group: 'band' }
}
const SHORT: Partial<Record<ChannelId, string>> = { percussion: 'Shakers', hand: 'Hands' }
type Open = ChannelId | 'room' | 'master'

const pct = (v: number): string => `${Math.round(v * 100)} %`
const hz = (v: number): string => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`)
const toLog = (f: number, min: number, max: number): number => Math.log(f / min) / Math.log(max / min)
const fromLog = (p: number, min: number, max: number): number => Math.round(min * Math.pow(max / min, p))

function DbReadout({ db, label, onChange, maxDb }: { db: number; label: string; maxDb: number; onChange(db: number): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (): void => {
    if (draft === null) return
    const n = Number(draft.replace('−', '-'))
    if (draft.trim() && Number.isFinite(n)) onChange(Math.max(FADER_MIN_DB, Math.min(maxDb, n)))
    setDraft(null)
  }
  return (
    <input
      aria-label={`${label} in dB`}
      className="desk-db"
      value={draft ?? formatDb(db)}
      onFocus={(e) => {
        setDraft(formatDb(db).replace('−∞', '-60').replace('−', '-'))
        requestAnimationFrame(() => e.target.select())
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

function Strip({ name, short, icon, group, open, silent, onOpen, children }: {
  name: string; short?: string; icon: ReactNode; group: string; open?: boolean; silent?: boolean; onOpen?(): void; children: ReactNode
}) {
  const head = <>{icon}<span>{short ?? name}</span></>
  return (
    <section aria-label={`${name} channel`} className="desk-strip" data-group={group} data-open={open} data-silent={silent}>
      {onOpen ? <button type="button" className="desk-name" aria-pressed={open} aria-label={`Edit ${name}`} onClick={onOpen}>{head}</button> : <div className="desk-name">{head}</div>}
      {children}
    </section>
  )
}

function Lit({ on, label, icon, kind, onClick }: { on: boolean; label: string; icon: BandIconName; kind: 'mute' | 'solo'; onClick(): void }) {
  return <button type="button" className="desk-lit" data-kind={kind} aria-label={label} title={label} aria-pressed={on} onClick={onClick}><BandIcon name={icon} size={18} /></button>
}

/** The desk: every sound has a strip, and touching a name opens its tone below. */
export function MixerConsole() {
  const { mix, change } = useMixer()
  const [open, setOpen] = useState<Open>('snare')
  const m = mix.mixer
  const setMixer = (patch: Partial<MixerSettings>): void => change((s) => ({ ...s, mixer: { ...s.mixer, ...patch } }))
  const setChannel = (id: ChannelId, patch: Partial<ChannelSettings>): void =>
    change((s) => ({ ...s, mixer: { ...s.mixer, channels: { ...s.mixer.channels, [id]: { ...s.mixer.channels[id], ...patch } } } }))
  const clearSolo = (): void =>
    change((s) => ({
      ...s,
      mixer: { ...s.mixer, channels: Object.fromEntries(Object.entries(s.mixer.channels).map(([k, c]) => [k, { ...c, solo: false }])) as MixerSettings['channels'] }
    }))
  const soloed = CHANNELS.filter((c) => m.channels[c.id].solo)
  const setClick = (db: number): void => change((s) => ({ ...s, click: dbToGain(db) }))
  const setMaster = (db: number): void => change((s) => ({ ...s, master: dbToGain(db) }))
  const setRoom = (db: number): void => setMixer({ reverb: { ...m.reverb, level: dbToGain(db) } })
  const clickDb = gainToDb(mix.click)
  const masterDb = gainToDb(mix.master)
  const roomDb = gainToDb(m.reverb.level)

  return (
    <>
      {soloed.length > 0 && (
        <div role="status" className="desk-solo">
          <BandIcon name="headphones" /><strong>Solo: {soloed.map((c) => c.name).join(', ')}.</strong>
          <span>The house hears only this.</span>
          <button type="button" onClick={clearSolo}>Clear solo</button>
        </div>
      )}

      <div className="desk-wrap">
        <div className="desk" role="group" aria-label="Channels">
          {CHANNELS.map((ch) => {
            const c = m.channels[ch.id]
            const face = FACE[ch.id]
            return (
              <Strip key={ch.id} name={ch.name} short={SHORT[ch.id]} icon={<BandIcon name={face.icon} size={24} />} group={face.group} open={open === ch.id}
                silent={c.mute || (soloed.length > 0 && !c.solo)} onOpen={() => setOpen(ch.id)}>
                <Knob label={`${ch.name} pan`} name={null} size={34} center value={Math.round(c.pan * 100)} min={-100} max={100} step={5} reset={0}
                  format={(v) => formatPan(v / 100)} onChange={(v) => setChannel(ch.id, { pan: v / 100 })} />
                <Fader label={`${ch.name} level`} db={c.volume} maxDb={FADER_MAX_DB} onChange={(volume) => setChannel(ch.id, { volume })}
                  meter={<Meter label={`${ch.name} level meter`} read={(l) => l.channels[ch.id]} />} />
                <DbReadout db={c.volume} label={`${ch.name} level`} maxDb={FADER_MAX_DB} onChange={(volume) => setChannel(ch.id, { volume })} />
                <div className="desk-lits">
                  <Lit kind="mute" icon="mute" label={`Mute ${ch.name}`} on={c.mute} onClick={() => setChannel(ch.id, { mute: !c.mute })} />
                  <Lit kind="solo" icon="headphones" label={`Solo ${ch.name}`} on={c.solo} onClick={() => setChannel(ch.id, { solo: !c.solo })} />
                </div>
              </Strip>
            )
          })}
          <Strip name="Room" icon={<BandIcon name="hall" size={24} />} group="out" open={open === 'room'} onOpen={() => setOpen('room')}>
            <span className="desk-gap" />
            <Fader label="Room level" db={roomDb} maxDb={0} onChange={setRoom} />
            <DbReadout db={roomDb} label="Room level" maxDb={0} onChange={setRoom} />
            <span className="desk-lits" />
          </Strip>
          <Strip name="Click" icon={<Icon name="metronome" size={24} />} group="out" silent={m.clickMute}>
            <span className="desk-gap" />
            <Fader label="Click level" db={clickDb} maxDb={0} onChange={setClick} meter={<Meter label="Click level meter" read={(l) => l.click} />} />
            <DbReadout db={clickDb} label="Click level" maxDb={0} onChange={setClick} />
            <div className="desk-lits"><Lit kind="mute" icon="mute" label="Mute click" on={m.clickMute} onClick={() => setMixer({ clickMute: !m.clickMute })} /></div>
          </Strip>
        </div>
        <Strip name="Master" icon={<BandIcon name="speaker" size={24} />} group="master" open={open === 'master'} onOpen={() => setOpen('master')}>
          <span className="desk-gap" />
          <Fader label="Master level" db={masterDb} maxDb={0} onChange={setMaster}
            meter={<><Meter label="Master left meter" read={(l) => l.main[0]} /><Meter label="Master right meter" read={(l) => l.main[1]} /></>} />
          <DbReadout db={masterDb} label="Master level" maxDb={0} onChange={setMaster} />
          <span className="desk-lits" />
        </Strip>
      </div>

      {open === 'room' ? <RoomPanel mixer={m} onChange={setMixer} />
        : open === 'master' ? <MasterPanel ceiling={m.ceiling} onChange={(ceiling) => setMixer({ ceiling })} />
          : <ChannelPanel id={open} channel={m.channels[open]} onChange={(p) => setChannel(open, p)} />}
    </>
  )
}

function ChannelPanel({ id, channel: c, onChange }: { id: ChannelId; channel: ChannelSettings; onChange(p: Partial<ChannelSettings>): void }) {
  const name = CHANNELS.find((x) => x.id === id)!.name
  const flat = flatChannel()
  return (
    <section aria-label={`${name} settings`} className="desk-panel" data-group={FACE[id].group}>
      <header>
        <BandIcon name={FACE[id].icon} size={26} /><h2>{name}</h2>
        <button type="button" onClick={() => onChange({ ...flat, volume: c.volume, mute: c.mute, solo: c.solo })}><Icon name="repeat" size={15} />Start fresh</button>
      </header>
      <EqGraph name={name} eq={c.eq} onChange={(eq) => onChange({ eq })} />
      <div className="desk-knobs">
        <Knob label="Reverb" name="Room" value={c.reverb} min={0} max={1} step={0.01} format={pct} reset={0} onChange={(reverb) => onChange({ reverb })} />
        <Knob label="Delay" name="Echo" value={c.delay} min={0} max={1} step={0.01} format={pct} reset={0} onChange={(delay) => onChange({ delay })} />
        <div className="desk-even" data-on={c.comp.on}>
          <button type="button" role="switch" className="mus-toggle" aria-label={`${name} compressor`} aria-checked={c.comp.on} title="Evens out loud and soft hits"
            onClick={() => onChange({ comp: { ...c.comp, on: !c.comp.on } })}><Icon name="wave" size={18} />Even out</button>
          {c.comp.on && <>
            <Knob label="Threshold" name="From" size={48} value={c.comp.threshold} min={-40} max={0} step={0.5} format={(v) => `${formatDb(v)} dB`} reset={-18} onChange={(threshold) => onChange({ comp: { ...c.comp, threshold } })} />
            <Knob label="Ratio" name="How hard" size={48} value={c.comp.ratio} min={1} max={20} step={0.5} format={(v) => `${v}:1`} reset={3} onChange={(ratio) => onChange({ comp: { ...c.comp, ratio } })} />
          </>}
        </div>
      </div>
    </section>
  )
}

function RoomPanel({ mixer: m, onChange }: { mixer: MixerSettings; onChange(p: Partial<MixerSettings>): void }) {
  return (
    <section aria-label="Room settings" className="desk-panel" data-group="out">
      <header><BandIcon name="hall" size={26} /><h2>Room and echo</h2></header>
      <div className="desk-room" aria-hidden="true"><RoomShape size={m.reverb.size} /></div>
      <div className="desk-knobs">
        <Knob label="Room size" value={m.reverb.size} min={0.3} max={6} step={0.1} format={(v) => `${v.toFixed(1)} s`} reset={1.8} onChange={(size) => onChange({ reverb: { ...m.reverb, size } })} />
        <Knob label="Tone" name="Brightness" value={toLog(m.reverb.tone, 1000, 16000)} min={0} max={1} step={0.005} format={(p) => hz(fromLog(p, 1000, 16000))} onChange={(p) => onChange({ reverb: { ...m.reverb, tone: fromLog(p, 1000, 16000) } })} />
        <Knob label="Delay return" name="Echo level" value={m.delay.level} min={0} max={1} step={0.01} format={pct} reset={0} onChange={(level) => onChange({ delay: { ...m.delay, level } })} />
        <Knob label="Repeats" value={m.delay.feedback} min={0} max={0.85} step={0.01} format={pct} reset={0.3} onChange={(feedback) => onChange({ delay: { ...m.delay, feedback } })} />
        {m.delay.division === 'ms' && <Knob label="Milliseconds" name="Echo time" value={m.delay.ms} min={20} max={2000} step={5} format={(v) => `${v} ms`} onChange={(ms) => onChange({ delay: { ...m.delay, ms } })} />}
        <div className="desk-wide">
          <Choices label="Echo time" value={m.delay.division} onPick={(division: DelayDivision) => onChange({ delay: { ...m.delay, division } })}
            items={DELAY_DIVISIONS.map((d) => ({ id: d, name: d === 'ms' ? 'Free' : d === '1/8.' ? '1/8 dotted' : d, description: d === 'ms' ? 'Set the time yourself' : `${DELAY_LABEL[d]}, follows the tempo` }))} />
        </div>
      </div>
    </section>
  )
}

/** The room, drawn to the size it sounds. */
function RoomShape({ size }: { size: number }) {
  const s = 0.22 + (size / 6) * 0.74
  const w = 290 * s
  const h = 170 * s
  const [l, r, t, b] = [150 - w / 2, 150 + w / 2, 92 - h / 2, 92 + h / 2]
  const k = 0.42
  const [il, ir, it, ib] = [150 - (w / 2) * k, 150 + (w / 2) * k, 92 - (h / 2) * k, 92 + (h / 2) * k]
  return (
    <svg viewBox="0 0 300 184">
      <path d={`M${l} ${b}V${t}L150 ${t - h * 0.1}L${r} ${t}V${b}ZM${il} ${ib}V${it}H${ir}V${ib}ZM${l} ${t}L${il} ${it}M${r} ${t}L${ir} ${it}M${l} ${b}L${il} ${ib}M${r} ${b}L${ir} ${ib}`} />
      {[1, 2, 3].map((i) => <circle key={i} cx={150} cy={ib - 2} r={(h / 2) * i * 0.3} style={{ opacity: 0.75 - i * 0.18 }} />)}
    </svg>
  )
}

function MasterPanel({ ceiling, onChange }: { ceiling: number; onChange(v: number): void }) {
  return (
    <section aria-label="Master settings" className="desk-panel slim" data-group="master">
      <header><BandIcon name="speaker" size={26} /><h2>Speaker guard</h2></header>
      <div className="desk-guard">
        <p>Nothing gets louder than this, whatever happens on the desk.</p>
        <Choices label="Limiter ceiling" value={String(ceiling)} onPick={(v) => onChange(Number(v))}
          items={[0, -1, -2, -3, -6, -9, -12].map((v) => ({ id: String(v), name: `${v === 0 ? '0' : `−${-v}`} dB`, description: `Limit the master to ${v} dB` }))} />
      </div>
      <div className="desk-limit" title="How much the guard is turning the master down now"><ReductionMeter label="Limiter gain reduction" /><small>Holding back</small></div>
    </section>
  )
}
