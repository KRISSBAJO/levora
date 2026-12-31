import type { CSSProperties } from 'react'
import { useEngineStatus, usePerformance, useStageTransport } from '../audio/PerformanceContext'
import { Icon } from '../components/Icon'
import players from '../assets/players.webp'
import drums from '../assets/drums.webp'
import keys from '../assets/keys.webp'
import guitar from '../assets/guitar.webp'
import sax from '../assets/sax.webp'
import trumpet from '../assets/trumpet.webp'
import { styleArt } from '../groove/styleArt'
import { readiness } from '../live/readiness'
import { NAV_ITEMS, type RouteId } from '../navigation'
import { useLibrary } from '../setlist/LibraryContext'
import { cover, covers, todayISO, when, writeView } from '../setlist/covers'
import { useOnline } from '../useOnline'
import './home.css'

const at = (art: string, i: number, across: number): CSSProperties => ({
  backgroundImage: `url(${art})`, backgroundSize: `${across * 100}% ${across * 100}%`,
  backgroundPosition: `${((i % across) * 100) / (across - 1)}% ${(Math.floor(i / across) * 100) / (across - 1)}%`
})
const PLACES: [RouteId, CSSProperties][] = [
  ['drum-studio', { backgroundImage: `url(${drums})`, backgroundSize: 'cover', backgroundPosition: '50% 40%' }],
  ['keys-studio', { backgroundImage: `url(${keys})`, backgroundSize: 'cover', backgroundPosition: '50%' }],
  ['guitar-studio', { backgroundImage: `url(${guitar})`, backgroundSize: 'cover', backgroundPosition: '50%' }],
  ['sax-studio', { backgroundImage: `url(${sax})`, backgroundSize: 'cover', backgroundPosition: '6% 45%' }],
  ['trumpet-studio', { backgroundImage: `url(${trumpet})`, backgroundSize: 'cover', backgroundPosition: '50%' }],
  ['musicians', at(players, 0, 2)],
  ['groove-library', at(players, 3, 2)],
  ['beat-band', at(players, 2, 2)],
  ['ai-studio', { ...styleArt('all'), backgroundPosition: '66.67% 66.67%' }],
  ['mixer', { ...styleArt('all'), backgroundPosition: '100% 66.67%' }],
  ['team-screens', { ...styleArt('all'), backgroundPosition: '33.33% 66.67%' }]
]

/**
 * Home: what is on stage, whether it is ready, and pictures of everywhere
 * else. Nothing here is needed during worship.
 */
export function Home({ onNavigate, onCheck }: { onNavigate(id: RouteId): void; onCheck?(): void }) {
  const playing = useStageTransport() !== 'stopped'
  const online = useOnline()
  const lib = useLibrary()
  const perf = usePerformance()
  const audio = useEngineStatus(perf?.engine)
  const service = lib.stageSetlist
  const today = todayISO()
  const services = lib.setlists.filter((s) => s.id !== service?.id && (!s.date || s.date >= today)).sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).slice(0, 6)
  const ready = readiness({
    status: audio,
    grooveName: perf?.controller.getSnapshot().grooveName || perf?.controller.upcoming()?.groove.name || '',
    desktop: !!window.levora,
    online
  })
  const wrong = ready.checks.find((c) => c.level === 'fail') ?? ready.checks.find((c) => c.level === 'warn')
  const songArt = covers(lib.stageSlots.map((s) => s.songId || s.label))
  const open = (index: number): void => {
    // A song in the middle of being played is never swapped from here.
    if (service && !playing) lib.setStage(service.id, index)
    onNavigate('live-stage')
  }

  const plan = (): void => {
    writeView({ tab: 'services', setlist: service && lib.setlists.some((s) => s.id === service.id) ? service.id : '', song: '' })
    onNavigate('setlists')
  }

  return (
    <div className="home">
      <section className="home-hero" aria-label="On stage">
        <div className="home-light" data-level={ready.level} role="status">
          <i />{wrong ? <span><b>{wrong.label}</b> {wrong.detail}</span> : <span><b>Ready</b></span>}
        </div>
        <p>{lib.rehearsal.on ? 'Rehearsal' : service ? when(service.date) || 'On stage' : new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <h1 title={service?.name}>{service ? service.name : <>Welcome to <em>Levora</em></>}</h1>
        <div>
          <button type="button" className="home-go" data-live={playing} onClick={() => onNavigate('live-stage')}>
            <Icon name="play" size={22} className="fill-current" />{playing ? 'Back to the stage' : 'Open Live Stage'}
          </button>
          <button type="button" disabled={playing} onClick={onCheck}><Icon name="check" size={19} />Check the service</button>
          <button type="button" onClick={plan}><Icon name={service ? 'list' : 'plus'} size={19} />{service ? 'Edit' : 'Plan a service'}</button>
          {!service && <button type="button" onClick={() => onNavigate('help')}><Icon name="help" size={19} />Learn</button>}
        </div>
      </section>

      {service && lib.stageSlots.length > 0 && (
        <ol className="home-songs" aria-label="Songs in this service">
          {lib.stageSlots.map((s, i) => (
            <li key={i}>
              {s.song ? (
                <button type="button" aria-current={i === lib.stageIndex ? 'step' : undefined} aria-label={`${i + 1}. ${s.label}, ${s.song.bpm} BPM`} style={songArt[i]} onClick={() => open(i)}>
                  <b>{i + 1}</b><span><strong>{s.label}</strong><small>{s.song.bpm} BPM</small></span>
                </button>
              ) : (
                <button type="button" data-empty aria-label={`${i + 1}. ${s.label}: choose a song`} onClick={plan}>
                  <Icon name="plus" size={26} /><span><strong>{s.label}</strong><small>Choose a song</small></span>
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {!service && services.length > 0 && (
        <ul className="home-songs" aria-label="Your services">
          {services.map((s) => (
            <li key={s.id}>
              <button type="button" disabled={playing} title="Put it on stage" style={cover(s.id)} onClick={() => lib.setStage(s.id, 0)}>
                <span><strong>{s.name}</strong><small>{when(s.date) || `${s.items.length} ${s.items.length === 1 ? 'item' : 'items'}`}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <nav className="home-places" aria-label="Go to">
        {PLACES.map(([id, art]) => (
          <button key={id} type="button" onClick={() => onNavigate(id)}>
            <i style={art} /><strong>{NAV_ITEMS.find((n) => n.id === id)!.label}</strong>
          </button>
        ))}
      </nav>
    </div>
  )
}
