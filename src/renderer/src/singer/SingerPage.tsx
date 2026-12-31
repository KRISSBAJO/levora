import { useEffect, useState, type CSSProperties } from 'react'
import { listInputs, type InputDevice } from '../ai/listeningEngine'
import { useLiveState, usePerformance } from '../audio/PerformanceContext'
import { BandIcon } from '../band/BandIcon'
import { Icon, type IconName } from '../components/Icon'
import { Loader } from '../components/Loader'
import { beatsPerBar } from '../live/stageLogic'
import type { RouteId } from '../navigation'
import { useLibrary } from '../setlist/LibraryContext'
import { useSettings } from '../settings/SettingsContext'
import { useSinger, useSingerState, type SingerPrefs, type SingerValue } from './SingerContext'
import { headline } from './SingerStrip'
import type { SingerState } from './singerDesk'
import { VoiceRibbon } from './VoiceRibbon'
import './singer.css'

/** How much of the stage is lit: the lights come up as the singer becomes known. */
const light = (s: SingerState): number => {
  switch (s.stage) {
    case 'off': return 0.34
    case 'waiting': return 0.12
    case 'learning': return 0.16 + 0.12 * (s.key?.sure ?? 0) + 0.16 * s.beatSure
    case 'ready': return 0.55
    case 'joining': return 0.75
    case 'together': return 1
    case 'resting': return 0.2
  }
}
const under = (s: SingerState, auto: boolean, starting: boolean): string => {
  if (starting) return ''
  switch (s.stage) {
    case 'off': return 'Levora hears the song, the key and the beat, and plays along'
    case 'waiting': return 'One voice, close to the microphone'
    case 'learning': return s.key ? 'Finding the beat' : 'Finding the key'
    case 'ready': return auto ? 'Finding the next first beat' : 'Bring the band in when you like'
    case 'joining': return 'On the next first beat'
    case 'together': return 'The band follows you'
    case 'resting': return 'It will not come back by itself'
  }
}

const HABITS: { id: 'auto' | 'beat' | 'energy' | 'words'; name: string; icon: IconName; about: string }[] = [
  { id: 'auto', name: 'Joins by itself', icon: 'hands', about: 'The band comes in as soon as it is sure. Off: it waits for your tap.' },
  { id: 'beat', name: 'Keeps your time', icon: 'metronome', about: 'Slows down and speeds up with the singer.' },
  { id: 'energy', name: 'Soft and strong', icon: 'wave', about: 'Plays softer or bigger with the voice.' },
  { id: 'words', name: 'Knows the words', icon: 'message', about: 'Finds your own songs by the words being sung.' }
]

export function SingerPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const singer = useSinger()
  const perf = usePerformance()
  return singer && perf ? <Page singer={singer} controller={perf.controller} onNavigate={onNavigate} /> : <Loader what="Follow the Singer" />
}

function Page({ singer, controller, onNavigate }: { singer: SingerValue; controller: NonNullable<ReturnType<typeof usePerformance>>['controller']; onNavigate(id: RouteId): void }) {
  const { desk, prefs, choose, starting, note } = singer
  const s = useSingerState(desk)
  const band = useLiveState(controller)
  const lib = useLibrary()
  const { settings, update } = useSettings()
  const [mics, setMics] = useState<InputDevice[]>([])
  const on = s.stage !== 'off'
  useEffect(() => {
    void listInputs().then(setMics, () => {})
  }, [on])
  const playing = band.transport === 'playing'
  const beats = beatsPerBar(band.timeSignature)
  const free = !band.songTitle && !playing && settings
  const steps: [string, string, boolean][] = [
    ['Voice', s.pitch !== null ? 'Heard' : on ? '…' : '', on && (s.pitch !== null || s.stage !== 'waiting')],
    ['Key', s.key?.name ?? '', !!s.key],
    ['Speed', s.bpm ? String(Math.round(s.bpm)) : '', !!s.bpm],
    ['Band', s.stage === 'together' ? 'Playing' : s.stage === 'joining' ? 'Coming' : '', s.stage === 'together' || s.stage === 'joining']
  ]
  return <div className="sg" data-stage={s.stage} style={{ '--light': light(s) } as CSSProperties}>
    <div className="sg-kit" aria-hidden="true" />
    <div className="sg-beam" key={playing ? band.beat : 'still'} data-on={playing && s.stage === 'together'} data-one={band.beat === 1} aria-hidden="true" />
    <VoiceRibbon desk={desk} />
    <header>
      <h1>Follow the Singer</h1>
      <label className="sg-mic" title="The singer’s microphone"><Icon name="mic" size={16} />
        <select aria-label="Microphone" value={prefs.device} onChange={(e) => choose({ device: e.target.value })}>
          <option value="">Usual microphone</option>
          {mics.filter((m) => m.id && m.id !== 'default').map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <button type="button" className="sg-round" title="Open the Live Stage" aria-label="Open the Live Stage" onClick={() => onNavigate('live-stage')}><Icon name="stage" size={19} /></button>
    </header>

    <div className="sg-say" aria-live="polite">
      <h2>{headline(s, starting, prefs.auto)}</h2>
      <p>{note || under(s, prefs.auto, starting)}</p>
      {playing && s.stage === 'together' && <div className="sg-beats" aria-hidden="true">{Array.from({ length: beats }, (_, i) => <i key={i} data-on={band.beat === i + 1} />)}</div>}
      {s.offer && <div className="sg-offer"><span>The singer has moved to {s.offer.name}</span>
        <button type="button" className="sg-go" onClick={() => desk.takeOffer()}>Move the band</button>
        <button type="button" onClick={() => desk.leaveOffer()}>Stay</button></div>}
    </div>

    <div className="sg-desk">
      <ol className="sg-steps">{steps.map(([name, value, lit]) => <li key={name} data-lit={lit}><small>{name}</small><strong>{value || '–'}</strong></li>)}</ol>
      <div className="sg-main">
        {free && <div className="sg-meters" role="group" aria-label="Beats in a bar">{(['4/4', '3/4', '6/8'] as const).map((m) =>
          <button key={m} type="button" aria-pressed={band.timeSignature === m} title={`For a song it does not know: ${m}`} onClick={() => void update({ defaultTimeSignature: m })}>{m}</button>)}</div>}
        <button type="button" className="sg-listen" aria-pressed={on} aria-label={on ? 'Stop listening' : 'Listen to the singer'} disabled={starting}
          style={{ '--loud': Math.min(1, s.level * 7) } as CSSProperties} onClick={() => (on ? singer.quiet() : singer.listen())}>
          <i /><i /><Icon name={on ? 'stop' : 'mic'} size={38} />
        </button>
        <div className="sg-next">
          {(s.stage === 'learning' || s.stage === 'ready') && <button type="button" className="sg-go" onClick={() => desk.bringIn()}><BandIcon name="kick" size={20} />Bring the band in</button>}
          {s.stage === 'resting' && <button type="button" className="sg-go" onClick={() => desk.again()}><Icon name="mic" size={18} />Listen again</button>}
          {playing && <button type="button" onClick={() => controller.dispatch({ type: 'event', event: 'ending' })}><Icon name="flag" size={18} />Ending</button>}
          {playing && <button type="button" onClick={() => controller.dispatch({ type: 'stop' })}><Icon name="stop" size={18} />Stop the band</button>}
        </div>
      </div>
      <div className="sg-habits">{HABITS.map((h) =>
        <button key={h.id} type="button" role="switch" aria-checked={prefs[h.id]} title={h.about} onClick={() => choose({ [h.id]: !prefs[h.id] } as Partial<SingerPrefs>)}><Icon name={h.icon} size={20} /><span>{h.name}</span></button>)}</div>
    </div>
    {lib.stageSetlist && !/^(starter|song):/.test(lib.stageSetlist.id) && on && !playing &&
      <p className="sg-service">{lib.stageSetlist.name} is on the stage. The band joins its own songs by itself, and others when you tap.</p>}
  </div>
}
