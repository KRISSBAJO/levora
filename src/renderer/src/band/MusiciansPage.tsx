import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Musician } from '@shared/band/coordination'
import {
  BASS_STYLES, DRAWBAR_NAMES, DRAWBAR_PRESETS, ENSEMBLES, HAND_DRUMS, KEYS_SOUNDS, ORGAN_STYLES, ROTARY_MODES, drumsFor,
  type BandSettings, type BassStyle, type Ensemble, type HandDrum, type KeysSound, type OrganStyle
} from '@shared/band/settings'
import { useLiveState, usePerformance, useStageTransport } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'
import { Icon } from '../components/Icon'
import type { RouteId } from '../navigation'
import { useSettings } from '../settings/SettingsContext'
import { CoordinationBar } from './BandControls'
import { BandIcon, type BandIconName } from './BandIcon'
import { SignatureCard } from './SignatureCard'
import { playExample } from './tryout'
import './musicians.css'

const PLAYERS: { id: Musician; name: string; player: string; art: string }[] = [
  { id: 'bass', name: 'Bass', player: 'Bass guitarist', art: '0% 0%' },
  { id: 'keys', name: 'Keys', player: 'Keyboardist', art: '100% 0%' },
  { id: 'organ', name: 'Organ', player: 'Organist', art: '0% 100%' },
  { id: 'percussion', name: 'Percussion', player: 'Percussionist', art: '100% 100%' }
]
const BASS_ICON: Record<BassStyle, BandIconName> = { follow: 'auto', finger: 'finger', slap: 'bolt', gospel: 'steps', african: 'djembe' }
const KEYS_ICON: Record<KeysSound, BandIconName> = { follow: 'auto', piano: 'piano', epiano: 'epiano', pad: 'pad', strings: 'strings' }
const ORGAN_ICON: Record<OrganStyle, BandIconName> = { follow: 'auto', worship: 'swell', gospel: 'bolt' }
const ENSEMBLE_ICON: Record<Ensemble, BandIconName> = { worship: 'shekere', gospel: 'bongos', highlife: 'congas', afrobeat: 'djembe', nigerian: 'talking', full: 'choir' }
const DRUM_ICON: Record<HandDrum, BandIconName> = {
  talking: 'talking', dundun: 'dundun', bata: 'bata', agogo: 'agogo', ogene: 'ogene', congas: 'congas', bongos: 'bongos', shekere: 'shekere', djembe: 'djembe'
}
/** Drawbar colours as on a tonewheel organ: brown for the sub-octaves, white for the octaves, black for the rest. */
const DRAWBAR_COLOUR = ['#8b5a2b', '#8b5a2b', '#e8e2d4', '#e8e2d4', '#1f1f1f', '#e8e2d4', '#1f1f1f', '#1f1f1f', '#e8e2d4']

const soundOf = (who: Musician, band: BandSettings): string =>
  ({
    bass: () => BASS_STYLES.find((s) => s.id === band.bass.style)!.name,
    keys: () => KEYS_SOUNDS.find((s) => s.id === band.keys.sound)!.name,
    organ: () => ORGAN_STYLES.find((s) => s.id === band.organ.style)!.name,
    percussion: () => ENSEMBLES.find((s) => s.id === band.percussion.ensemble)!.name
  })[who]()

type SetBand = (patch: Partial<BandSettings>) => void

/** The virtual band: which musicians play, and how. Each player is a picture; its settings open when it is tapped. */
export function MusiciansPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const [view, setView] = useState<'band' | 'sounds'>('band')
  const [open, setOpen] = useState<Musician | null>(null)
  const example = useExample()
  if (!settings) return null
  const band = settings.band
  const set: SetBand = (patch) => void update({ band: { ...band, ...patch } })
  const show = (next: 'band' | 'sounds'): void => { example.stop(); setView(next) }
  return (
    <div className="musicians">
      <header>
        <h1>Musicians</h1>
        <div role="tablist" aria-label="Musicians view" className="mus-tabs">
          <button type="button" role="tab" aria-selected={view === 'band'} onClick={() => show('band')}><Icon name="users" size={18} />Your band</button>
          <button type="button" role="tab" aria-selected={view === 'sounds'} onClick={() => show('sounds')}><Icon name="spark" size={18} />Signature sounds</button>
        </div>
      </header>

      {view === 'sounds' ? <SignatureCard band={band} set={set} onNavigate={onNavigate} /> : <>
        <div className="mus-players">
          <article className="mus-player" data-on="true" aria-label="Drummer">
            <button type="button" className="mus-photo drums" aria-label="Drummer settings" onClick={() => onNavigate('ai-assistant')} />
            <span className="mus-power" title="The drummer always leads the band"><Icon name="check" size={18} /></span>
            <span className="mus-name"><strong>Drums</strong><small>Leads the band</small></span>
          </article>
          {PLAYERS.map((p) => {
            const on = band[p.id].on
            return (
              <article key={p.id} className="mus-player" data-on={on} data-open={open === p.id} aria-label={p.player}>
                <button type="button" className="mus-photo" aria-expanded={open === p.id} aria-label={p.player + ' settings'} style={{ '--art': p.art } as CSSProperties} onClick={() => setOpen(open === p.id ? null : p.id)} />
                <button type="button" role="switch" aria-checked={on} aria-label={p.player + ' plays'} title={on ? 'In the band' : 'Not playing'} className="mus-power"
                  onClick={() => set({ [p.id]: { ...band[p.id], on: !on } })}><BandIcon name="power" size={18} /></button>
                <span className="mus-name"><strong>{p.name}</strong><small>{soundOf(p.id, band)}</small></span>
                {perf && <button type="button" className="mus-hear" disabled={example.disabled} aria-pressed={example.playing === p.id} aria-label={(example.playing === p.id ? 'Stop the ' : 'Hear the ') + p.name.toLowerCase()} title="Hear a short example"
                  onClick={() => void example.play(p.id, band)}><Icon name={example.playing === p.id ? 'stop' : 'play'} size={18} /></button>}
              </article>
            )
          })}
        </div>
        {open && (
          <section className="mus-panel" aria-label={PLAYERS.find((p) => p.id === open)!.player + ' settings'}>
            {open === 'bass' && <BassPanel band={band} set={set} />}
            {open === 'keys' && <KeysPanel band={band} set={set} />}
            {open === 'organ' && <OrganPanel band={band} set={set} />}
            {open === 'percussion' && <PercussionPanel band={band} set={set} onNavigate={onNavigate} />}
            <div className="mus-panel-foot">
              {perf && open !== 'percussion' && <NowPlaying controller={perf.controller} on={band[open].on} who={open} />}
              <button type="button" onClick={() => onNavigate('mixer')}><Icon name="sliders" size={18} />Mixer</button>
              <button type="button" aria-label="Close settings" onClick={() => setOpen(null)}><Icon name="check" size={18} />Done</button>
            </div>
          </section>
        )}
        <CoordinationBar />
      </>}
    </div>
  )
}

/** One example at a time; a second tap stops it. Never over a performance. */
function useExample() {
  const perf = usePerformance()
  const performing = useStageTransport() !== 'stopped'
  const [playing, setPlaying] = useState<Musician | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const current = useRef<Musician | null>(null)
  const clear = (): void => { clearTimeout(timer.current); current.current = null; setPlaying(null) }
  const stop = (): void => {
    if (!current.current) return
    clear()
    if (perf?.controller.getState().transport === 'stopped') perf.engine.stopAll()
  }
  const stopRef = useRef(stop)
  stopRef.current = stop
  useEffect(() => () => stopRef.current(), [])
  // The stage has taken over: its own start already cleared the sound.
  useEffect(() => { if (performing && current.current) clear() }, [performing])
  const play = async (who: Musician, band: BandSettings): Promise<void> => {
    if (!perf) return
    const again = current.current === who
    stop()
    if (again || perf.controller.getState().transport !== 'stopped') return
    perf.preview.stop()
    current.current = who
    setPlaying(who)
    await perf.engine.ensureRunning(false)
    if (current.current !== who || perf.controller.getState().transport !== 'stopped') return
    timer.current = setTimeout(clear, playExample(who, band, perf.engine) * 1000)
  }
  return { playing, play, stop, disabled: performing }
}

function Choices<T extends string>({ label, items, icons, value, onPick }: {
  label: string; items: { id: T; name: string; description: string }[]; icons?: Record<T, BandIconName>; value: T; onPick(id: T): void
}) {
  return (
    <div role="radiogroup" aria-label={label} className={icons ? 'mus-choices' : 'mus-segments'}>
      {items.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={value === s.id} title={s.description} onClick={() => onPick(s.id)}>
          {icons && <BandIcon name={icons[s.id]} size={28} />}{s.name}
        </button>
      ))}
    </div>
  )
}

/** Detail most people never need, behind one button. */
function More({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <div className="mus-more"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="sliders" size={16} />{label}</button>{open && children}</div>
}

function BassPanel({ band, set }: { band: BandSettings; set: SetBand }) {
  return <Choices label="Bass style" items={BASS_STYLES} icons={BASS_ICON} value={band.bass.style} onPick={(style) => set({ bass: { ...band.bass, style } })} />
}

function KeysPanel({ band, set }: { band: BandSettings; set: SetBand }) {
  const keys = band.keys
  const hands = keys.sound !== 'pad' && keys.sound !== 'strings'
  return <>
    <Choices label="Keyboard sound" items={KEYS_SOUNDS} icons={KEYS_ICON} value={keys.sound} onPick={(sound) => set({ keys: { ...keys, sound } })} />
    <button type="button" role="switch" className="mus-toggle" aria-label="Worship pad underneath" aria-checked={keys.padUnder} disabled={!hands} title="A soft pad holds each chord under the piano"
      onClick={() => set({ keys: { ...keys, padUnder: !keys.padUnder } })}><BandIcon name="pad" size={20} />Soft pad underneath</button>
  </>
}

function OrganPanel({ band, set }: { band: BandSettings; set: SetBand }) {
  const organ = band.organ
  const setOrgan = (patch: Partial<BandSettings['organ']>): void => set({ organ: { ...organ, ...patch } })
  const preset = DRAWBAR_PRESETS.find((p) => p.bars.join() === organ.drawbars.join())
  return <>
    <Choices label="Organ style" items={ORGAN_STYLES} icons={ORGAN_ICON} value={organ.style} onPick={(style) => setOrgan({ style })} />
    <More label="Fine-tune the tone">
      <div className="mus-tone">
        <div>
          <h3>Tone{!preset && <small>Your own setting</small>}</h3>
          <div role="radiogroup" aria-label="Drawbar preset" className="mus-segments">
            {DRAWBAR_PRESETS.map((p) => <button key={p.id} type="button" role="radio" aria-checked={preset?.id === p.id} onClick={() => setOrgan({ drawbars: [...p.bars] })}>{p.name}</button>)}
          </div>
          <h3>Speaker swirl</h3>
          <Choices label="Rotary speaker" items={ROTARY_MODES} value={organ.rotary} onPick={(rotary) => setOrgan({ rotary })} />
        </div>
        <div className="mus-drawbars">
          {DRAWBAR_NAMES.map((name, n) => (
            <label key={name}>
              <input type="range" min={0} max={8} step={1} aria-label={`Drawbar ${name}`} value={organ.drawbars[n]}
                onChange={(e) => setOrgan({ drawbars: organ.drawbars.map((b, k) => (k === n ? Number(e.target.value) : b)) })} />
              <i aria-hidden="true" style={{ background: DRAWBAR_COLOUR[n] }} />
              <small>{name}</small>
            </label>
          ))}
        </div>
      </div>
    </More>
  </>
}

function PercussionPanel({ band, set, onNavigate }: { band: BandSettings; set: SetBand; onNavigate(id: RouteId): void }) {
  const perc = band.percussion
  const setPerc = (patch: Partial<BandSettings['percussion']>): void => set({ percussion: { ...perc, ...patch } })
  return <>
    <Choices label="Ensemble" items={ENSEMBLES} icons={ENSEMBLE_ICON} value={perc.ensemble} onPick={(ensemble) => setPerc({ ensemble, drums: drumsFor(ensemble) })} />
    {!Object.values(perc.drums).some(Boolean) && <p className="mus-warn"><Icon name="alert" size={16} />No drums selected</p>}
    <More label="Choose the drums">
      <div className="mus-drums">
        {HAND_DRUMS.map((d) => {
          const on = perc.drums[d.id]
          return (
            <div key={d.id} data-on={on}>
              <button type="button" role="switch" aria-checked={on} aria-label={d.name} onClick={() => setPerc({ drums: { ...perc.drums, [d.id]: !on } })}>
                <BandIcon name={DRUM_ICON[d.id]} size={26} /><span>{d.name.split(' · ').pop()}</span>
              </button>
              <input type="range" min="0" max="100" disabled={!on} aria-label={d.name + ' volume'} value={Math.round((perc.levels?.[d.id] ?? 1) * 100)}
                onChange={(e) => setPerc({ levels: { ...perc.levels, [d.id]: Number(e.target.value) / 100 } })} />
            </div>
          )
        })}
      </div>
      <button type="button" className="studio-link" onClick={() => onNavigate('credits')}>Sample credits</button>
    </More>
  </>
}

/** What a musician is playing on the stage right now. */
function NowPlaying({ controller, on, who }: { controller: PerformanceController; on: boolean; who: 'bass' | 'keys' | 'organ' }) {
  const live = useLiveState(controller)
  const chord = controller.band.chordNow(live)
  const playing = live.transport === 'playing'
  return (
    <span aria-label={{ bass: 'Bass now', keys: 'Keys now', organ: 'Organ now' }[who]} aria-live="polite" className="mus-now">
      {!on ? 'Off' : chord ? <>{playing ? 'Playing' : 'Starts on'} <strong>{chord.symbol}</strong></> : playing ? 'Resting' : 'No chords yet'}
    </span>
  )
}
