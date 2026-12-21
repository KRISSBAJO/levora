import { useState, type ReactNode } from 'react'
import {
  CHANNELS,
  DELAY_DIVISIONS,
  DELAY_LABEL,
  EQ_RANGE_DB,
  FADER_MAX_DB,
  MID_FREQ_MAX,
  MID_FREQ_MIN,
  dbToFader,
  faderToDb,
  flatChannel,
  formatDb,
  formatPan,
  gainToDb,
  type ChannelId,
  type ChannelSettings,
  type DelayDivision,
  type MixerSettings
} from '@shared/mixer'
import { useMixer } from './MixerContext'
import { Meter, ReductionMeter } from './meters'

const FADER_STEPS = 1000

/** A vertical fader with console-style travel. */
function Fader({
  label,
  db,
  maxDb,
  onChange
}: {
  label: string
  db: number
  maxDb: number
  onChange(db: number): void
}) {
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={`${formatDb(db)} dB`}
      min={0}
      max={FADER_STEPS}
      value={Math.round(dbToFader(db, maxDb) * FADER_STEPS)}
      onChange={(e) => onChange(Math.round(faderToDb(Number(e.target.value) / FADER_STEPS, maxDb) * 2) / 2)}
      onDoubleClick={() => onChange(0)}
      title="Double-click for 0 dB"
      className="fader h-full w-8 cursor-ns-resize accent-[var(--accent)] [direction:rtl] [writing-mode:vertical-lr]"
    />
  )
}

function Toggle({ on, label, children, tone, onClick }: { on: boolean; label: string; children: ReactNode; tone: 'mute' | 'solo' | 'plain'; onClick(): void }) {
  const lit = tone === 'mute' ? 'bg-danger text-white' : tone === 'solo' ? 'bg-amber-400 text-black' : 'bg-accent text-accent-ink'
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-8 flex-1 rounded-lg text-xs font-bold ${on ? lit : 'border border-line text-muted hover:bg-raised hover:text-text'}`}
    >
      {children}
    </button>
  )
}

function Strip({
  name,
  selected,
  onSelect,
  children,
  footer
}: {
  name: string
  selected?: boolean
  onSelect?(): void
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <section
      aria-label={`${name} channel`}
      className={`flex w-[5.6rem] shrink-0 flex-col gap-2 rounded-2xl border p-2 ${selected ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface'}`}
    >
      {onSelect ? (
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          aria-label={`Edit ${name}`}
          className={`truncate rounded-lg px-1 py-1 text-sm font-semibold ${selected ? 'text-accent' : 'hover:bg-raised'}`}
        >
          {name}
        </button>
      ) : (
        <div className="truncate px-1 py-1 text-center text-sm font-semibold">{name}</div>
      )}
      {children}
      {footer}
    </section>
  )
}

function Lamp({ on, children }: { on: boolean; children: ReactNode }) {
  return <span className={`rounded px-1 text-[9px] font-bold tracking-wider ${on ? 'bg-accent/20 text-accent' : 'text-muted/50'}`}>{children}</span>
}

function DbReadout({ db, label, onChange, maxDb }: { db: number; label: string; maxDb: number; onChange(db: number): void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (): void => {
    if (draft === null) return
    const n = Number(draft.replace('−', '-'))
    if (draft.trim() && Number.isFinite(n)) onChange(Math.max(-60, Math.min(maxDb, n)))
    setDraft(null)
  }
  return (
    <input
      aria-label={`${label} in dB`}
      value={draft ?? formatDb(db)}
      onFocus={(e) => {
        setDraft(formatDb(db).replace('−∞', '-60').replace('−', '-'))
        requestAnimationFrame(() => e.target.select())
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className="h-7 w-full rounded-md border border-transparent bg-transparent text-center text-xs font-semibold tabular-nums hover:border-line focus:border-accent"
    />
  )
}

/** The console: channel strips, click, effects returns and master, with the selected channel below. */
export function MixerConsole() {
  const { mix, change } = useMixer()
  const [selected, setSelected] = useState<ChannelId>('snare')
  const m = mix.mixer
  const setChannel = (id: ChannelId, patch: Partial<ChannelSettings>): void =>
    change((s) => ({ ...s, mixer: { ...s.mixer, channels: { ...s.mixer.channels, [id]: { ...s.mixer.channels[id], ...patch } } } }))
  const setMixer = (patch: Partial<MixerSettings>): void => change((s) => ({ ...s, mixer: { ...s.mixer, ...patch } }))
  const soloed = CHANNELS.filter((c) => m.channels[c.id].solo)

  return (
    <div className="flex flex-col gap-4">
      {soloed.length > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/60 bg-amber-400/10 px-4 py-2 text-sm">
          <span className="font-semibold text-amber-300">Solo: {soloed.map((c) => c.name).join(', ')}.</span>
          <span className="text-muted">The house hears only the soloed channels.</span>
          <button
            type="button"
            onClick={() =>
              change((s) => ({
                ...s,
                mixer: {
                  ...s.mixer,
                  channels: Object.fromEntries(Object.entries(s.mixer.channels).map(([k, c]) => [k, { ...c, solo: false }])) as MixerSettings['channels']
                }
              }))
            }
            className="ml-auto min-h-9 rounded-lg bg-amber-400 px-3 font-semibold text-black"
          >
            Clear solo
          </button>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Channels">
        {CHANNELS.map((ch) => {
          const c = m.channels[ch.id]
          const eqOn = c.eq.low !== 0 || c.eq.mid !== 0 || c.eq.high !== 0
          return (
            <Strip
              key={ch.id}
              name={ch.name}
              selected={selected === ch.id}
              onSelect={() => setSelected(ch.id)}
              footer={
                <div className="flex gap-1">
                  <Toggle tone="mute" label={`Mute ${ch.name}`} on={c.mute} onClick={() => setChannel(ch.id, { mute: !c.mute })}>
                    M
                  </Toggle>
                  <Toggle tone="solo" label={`Solo ${ch.name}`} on={c.solo} onClick={() => setChannel(ch.id, { solo: !c.solo })}>
                    S
                  </Toggle>
                </div>
              }
            >
              <div className="flex justify-center gap-0.5">
                <Lamp on={eqOn}>EQ</Lamp>
                <Lamp on={c.comp.on}>CMP</Lamp>
                <Lamp on={c.reverb > 0 || c.delay > 0}>FX</Lamp>
              </div>
              <label className="flex flex-col items-center gap-0.5">
                <input
                  type="range"
                  aria-label={`${ch.name} pan`}
                  aria-valuetext={formatPan(c.pan)}
                  min={-100}
                  max={100}
                  value={Math.round(c.pan * 100)}
                  onChange={(e) => setChannel(ch.id, { pan: Number(e.target.value) / 100 })}
                  onDoubleClick={() => setChannel(ch.id, { pan: 0 })}
                  title="Pan. Double-click to center"
                  className="h-4 w-full accent-[var(--accent)]"
                />
                <span className="text-[10px] text-muted tabular-nums">{formatPan(c.pan)}</span>
              </label>
              <div className="flex h-52 justify-center gap-2 short:h-40">
                <Fader label={`${ch.name} level`} db={c.volume} maxDb={FADER_MAX_DB} onChange={(volume) => setChannel(ch.id, { volume })} />
                <Meter label={`${ch.name} level meter`} read={(l) => l.channels[ch.id]} />
              </div>
              <DbReadout db={c.volume} label={`${ch.name} level`} maxDb={FADER_MAX_DB} onChange={(volume) => setChannel(ch.id, { volume })} />
            </Strip>
          )
        })}

        <div className="w-px shrink-0 bg-line" />

        <Strip
          name="Click"
          footer={
            <Toggle tone="mute" label="Mute click" on={m.clickMute} onClick={() => setMixer({ clickMute: !m.clickMute })}>
              M
            </Toggle>
          }
        >
          <p className="text-center text-[10px] leading-tight text-muted">Count-in, metronome</p>
          <div className="mt-auto flex h-52 justify-center gap-2 short:h-40">
            <Fader label="Click level" db={gainToDb(mix.click)} maxDb={0} onChange={(db) => change((s) => ({ ...s, click: db <= -60 ? 0 : Math.pow(10, db / 20) }))} />
            <Meter label="Click level meter" read={(l) => l.click} />
          </div>
          <DbReadout db={gainToDb(mix.click)} label="Click level" maxDb={0} onChange={(db) => change((s) => ({ ...s, click: db <= -60 ? 0 : Math.pow(10, db / 20) }))} />
        </Strip>

        <Strip name="Master">
          <label className="flex flex-col gap-0.5 text-[10px] text-muted">
            Limiter ceiling
            <select
              aria-label="Limiter ceiling"
              value={m.ceiling}
              onChange={(e) => setMixer({ ceiling: Number(e.target.value) })}
              className="h-7 rounded-md border border-line bg-raised px-1 text-xs font-semibold text-text"
            >
              {[0, -1, -2, -3, -6, -9, -12].map((v) => (
                <option key={v} value={v}>
                  {v === 0 ? '0' : `−${-v}`} dB
                </option>
              ))}
            </select>
          </label>
          <div className="mt-auto flex h-52 justify-center gap-1.5 short:h-40">
            <Fader label="Master level" db={gainToDb(mix.master)} maxDb={0} onChange={(db) => change((s) => ({ ...s, master: db <= -60 ? 0 : Math.pow(10, db / 20) }))} />
            <Meter label="Master left meter" read={(l) => l.main[0]} />
            <Meter label="Master right meter" read={(l) => l.main[1]} />
          </div>
          <DbReadout db={gainToDb(mix.master)} label="Master level" maxDb={0} onChange={(db) => change((s) => ({ ...s, master: db <= -60 ? 0 : Math.pow(10, db / 20) }))} />
        </Strip>
        <div className="flex shrink-0 flex-col items-center justify-end gap-1 pb-9" title="How much the limiter is turning the master down">
          <span className="text-[10px] text-muted">Limit</span>
          <ReductionMeter label="Limiter gain reduction" />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <ChannelDetail id={selected} channel={m.channels[selected]} onChange={(p) => setChannel(selected, p)} />
        <Effects mixer={m} onChange={setMixer} />
      </div>
    </div>
  )
}

function Knob({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  reset
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format(v: number): string
  onChange(v: number): void
  reset?: number
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-semibold tabular-nums">{format(value)}</span>
      </span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={format(value)}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => reset !== undefined && onChange(reset)}
        title={reset !== undefined ? 'Double-click to reset' : undefined}
        className="h-5 w-full accent-[var(--accent)]"
      />
    </label>
  )
}

const dB = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`
const hz = (v: number): string => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)} kHz` : `${Math.round(v)} Hz`)
const pct = (v: number): string => `${Math.round(v * 100)} %`

/** Log scale for frequencies on a linear slider. */
const toLog = (f: number, min: number, max: number): number => Math.log(f / min) / Math.log(max / min)
const fromLog = (p: number, min: number, max: number): number => Math.round(min * Math.pow(max / min, p))

function ChannelDetail({ id, channel: c, onChange }: { id: ChannelId; channel: ChannelSettings; onChange(p: Partial<ChannelSettings>): void }) {
  const name = CHANNELS.find((x) => x.id === id)!.name
  const flat = flatChannel()
  return (
    <section aria-label={`${name} settings`} className="rounded-3xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className="text-xl font-semibold">{name}</h2>
        <span className="text-sm text-muted">{id === 'bass' ? 'Virtual bass guitarist' : id === 'keys' ? 'Virtual keyboardist' : id === 'organ' ? 'Virtual organist, after the rotary speaker' : id === 'hand' ? 'Virtual percussionist: talking drum, congas, bongos, shekere, djembe' : `${CHANNELS.find((x) => x.id === id)!.instruments.length} kit pieces`} · settings apply as you move them</span>
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-3">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Equalizer</h3>
            <button type="button" className="text-xs text-muted hover:text-text" onClick={() => onChange({ eq: flat.eq })}>
              Flat
            </button>
          </div>
          <Knob label="Low (100 Hz)" value={c.eq.low} min={-EQ_RANGE_DB} max={EQ_RANGE_DB} step={0.5} format={dB} reset={0} onChange={(low) => onChange({ eq: { ...c.eq, low } })} />
          <Knob label="Mid" value={c.eq.mid} min={-EQ_RANGE_DB} max={EQ_RANGE_DB} step={0.5} format={dB} reset={0} onChange={(mid) => onChange({ eq: { ...c.eq, mid } })} />
          <Knob
            label="Mid frequency"
            value={toLog(c.eq.midFreq, MID_FREQ_MIN, MID_FREQ_MAX)}
            min={0}
            max={1}
            step={0.005}
            format={(p) => hz(fromLog(p, MID_FREQ_MIN, MID_FREQ_MAX))}
            onChange={(p) => onChange({ eq: { ...c.eq, midFreq: fromLog(p, MID_FREQ_MIN, MID_FREQ_MAX) } })}
          />
          <Knob label="High (8 kHz)" value={c.eq.high} min={-EQ_RANGE_DB} max={EQ_RANGE_DB} step={0.5} format={dB} reset={0} onChange={(high) => onChange({ eq: { ...c.eq, high } })} />
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Compressor</h3>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                role="switch"
                aria-label={`${name} compressor`}
                checked={c.comp.on}
                onChange={(e) => onChange({ comp: { ...c.comp, on: e.target.checked } })}
                className="size-4 accent-[var(--accent)]"
              />
              {c.comp.on ? 'On' : 'Off'}
            </label>
          </div>
          <Knob
            label="Threshold"
            value={c.comp.threshold}
            min={-40}
            max={0}
            step={0.5}
            format={dB}
            onChange={(threshold) => onChange({ comp: { ...c.comp, threshold } })}
          />
          <Knob label="Ratio" value={c.comp.ratio} min={1} max={20} step={0.5} format={(v) => `${v}:1`} onChange={(ratio) => onChange({ comp: { ...c.comp, ratio } })} />
          <p className="text-xs text-muted">Evens out loud and soft hits. Level is made up automatically.</p>
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Effect sends</h3>
          <Knob label="Reverb" value={c.reverb} min={0} max={1} step={0.01} format={pct} reset={0} onChange={(reverb) => onChange({ reverb })} />
          <Knob label="Delay" value={c.delay} min={0} max={1} step={0.01} format={pct} reset={0} onChange={(delay) => onChange({ delay })} />
          <button
            type="button"
            className="mt-auto self-start rounded-lg px-2 py-1 text-xs text-muted hover:bg-raised hover:text-text"
            onClick={() => onChange({ ...flat, volume: c.volume, mute: c.mute, solo: c.solo })}
          >
            Reset {name} processing
          </button>
        </div>
      </div>
    </section>
  )
}

function Effects({
  mixer: m,
  onChange
}: {
  mixer: MixerSettings
  onChange(p: Partial<MixerSettings>): void
}) {
  return (
    <section aria-label="Effects" className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5">
      <div className="flex flex-col gap-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Reverb</h3>
        <Knob label="Room size" value={m.reverb.size} min={0.3} max={6} step={0.1} format={(v) => `${v.toFixed(1)} s`} onChange={(size) => onChange({ reverb: { ...m.reverb, size } })} />
        <Knob
          label="Tone"
          value={toLog(m.reverb.tone, 1000, 16000)}
          min={0}
          max={1}
          step={0.005}
          format={(p) => hz(fromLog(p, 1000, 16000))}
          onChange={(p) => onChange({ reverb: { ...m.reverb, tone: fromLog(p, 1000, 16000) } })}
        />
        <Knob label="Reverb return" value={m.reverb.level} min={0} max={1} step={0.01} format={pct} onChange={(level) => onChange({ reverb: { ...m.reverb, level } })} />
      </div>
      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Delay</h3>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted">Time</span>
          <select
            aria-label="Delay time"
            value={m.delay.division}
            onChange={(e) => onChange({ delay: { ...m.delay, division: e.target.value as DelayDivision } })}
            className="h-9 rounded-lg border border-line bg-raised px-2 text-sm font-semibold"
          >
            {DELAY_DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {DELAY_LABEL[d]}
                {d === 'ms' ? '' : ' (follows the tempo)'}
              </option>
            ))}
          </select>
        </label>
        {m.delay.division === 'ms' && (
          <Knob label="Milliseconds" value={m.delay.ms} min={20} max={2000} step={5} format={(v) => `${v} ms`} onChange={(ms) => onChange({ delay: { ...m.delay, ms } })} />
        )}
        <Knob label="Repeats" value={m.delay.feedback} min={0} max={0.85} step={0.01} format={pct} onChange={(feedback) => onChange({ delay: { ...m.delay, feedback } })} />
        <Knob label="Delay return" value={m.delay.level} min={0} max={1} step={0.01} format={pct} onChange={(level) => onChange({ delay: { ...m.delay, level } })} />
      </div>
    </section>
  )
}
