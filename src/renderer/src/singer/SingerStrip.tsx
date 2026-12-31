import { Icon } from '../components/Icon'
import { useSinger, useSingerState, type SingerValue } from './SingerContext'
import type { SingerState } from './singerDesk'
import './singer.css'

/** The one line that says what is happening, in the words of somebody at the desk. */
export function headline(s: SingerState, starting: boolean, auto: boolean): string {
  if (starting) return 'Opening the microphone…'
  switch (s.stage) {
    case 'off': return 'Sing. The band will find you.'
    case 'waiting': return 'Start singing…'
    case 'learning': return s.song || 'Listening…'
    case 'ready': return s.song || (auto ? 'Got it' : 'Ready when you are')
    case 'joining': return s.song ? `${s.song}: here comes the band` : 'Here comes the band'
    case 'together': return s.song || 'Together'
    case 'resting': return 'The band has stopped'
  }
}

/** Follow the Singer on the Live Stage, there only while it listens. */
export function SingerStrip() {
  const singer = useSinger()
  return singer && <Strip singer={singer} />
}
function Strip({ singer }: { singer: SingerValue }) {
  const { desk, prefs } = singer
  const s = useSingerState(desk)
  if (s.stage === 'off') return null
  return <div role="region" aria-label="Follow the Singer" className="sg-strip">
    <i style={{ transform: `scale(${1 + Math.min(1, s.level * 7) * 0.35})` }}><Icon name="mic" size={16} /></i>
    <strong>{headline(s, false, prefs.auto)}</strong>
    {s.key && <span>{s.key.name}</span>}
    {s.bpm && <span>{Math.round(s.bpm)} BPM</span>}
    <span className="sg-gap" />
    {s.offer && <button type="button" className="sg-go" onClick={() => desk.takeOffer()}>Move to {s.offer.name}</button>}
    {(s.stage === 'learning' || s.stage === 'ready') && <button type="button" className="sg-go" onClick={() => desk.bringIn()}>Bring the band in</button>}
    {s.stage === 'resting' && <button type="button" className="sg-go" onClick={() => desk.again()}>Listen again</button>}
    <button type="button" onClick={() => singer.quiet()}>Stop following</button>
  </div>
}
