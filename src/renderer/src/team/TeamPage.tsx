import { useEffect, useRef, useState } from 'react'
import { beatsPerBar } from '../live/stageLogic'
import type { RemoteDevice } from '@shared/remote'
import { usePerformance, useLiveState } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'
import { More } from '../band/parts'
import { Icon } from '../components/Icon'
import { bridge } from '../bridge'
import { useHardware } from '../hardware/HardwareContext'
import type { RouteId } from '../navigation'
import { Qr } from '../remote/Qr'
import { usePairing } from '../remote/usePairing'
import { toChart } from '../remote/remoteState'
import players from '../assets/players.webp'
import { useSettings } from '../settings/SettingsContext'
import { TeamMessages } from './TeamMessages'
import { openSettingsAt } from '../pages/Settings'
import './team.css'

/** A verse and a chorus going round, so the page shows what it does before anything is connected. */
const EXAMPLE = [
  { name: 'Verse', bars: ['G', 'D', 'Em', 'C'] },
  { name: 'Chorus', bars: ['C', 'G', 'D', 'Em'] }
]
interface Glass { song: string; key: string; section: string; chord: string; after: string; next: string; left: number; unit: string; bars: string[]; at: number; beat: number; beats: number }

function useExample(run: boolean): Glass {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!run || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setN((x) => (x + 1) % 32), 620)
    return () => clearInterval(t)
  }, [run])
  const s = EXAMPLE[n >> 4], other = EXAMPLE[1 - (n >> 4)], at = (n >> 2) % 4
  const beats = 16 - (n % 16)
  return {
    song: 'Example song', key: 'Key G', section: s.name, chord: s.bars[at], after: s.bars[at + 1] ?? other.bars[0], next: other.name,
    left: beats <= 4 ? beats : Math.ceil(beats / 4), unit: beats <= 4 ? 'beats' : 'bars', bars: s.bars, at, beat: n % 4, beats: 4
  }
}

/** A tablet on a music stand: the band's own chart while it plays, an example until then. */
function Stand({ controller, message }: { controller: PerformanceController; message: string }) {
  const s = useLiveState(controller)
  const playing = s.transport === 'playing'
  const example = useExample(!playing)
  let g = example
  if (playing) {
    const c = toChart(s, controller.band)
    const at = s.barInSection - 1
    const soon = c.barsLeft <= 1
    g = {
      song: s.songTitle || 'Free play', key: c.key && `Key ${c.key}`, section: s.sections[s.sectionIndex].name, chord: c.chord || c.bars[at]?.[0] || '', after: '',
      next: c.next, left: c.counting ? (soon ? c.beatsLeft : c.barsLeft) : 0, unit: soon ? 'beats' : 'bars', bars: c.bars.slice(0, 8).map((b) => b.join(' ')), at,
      beat: (s.beat - 1) % beatsPerBar(s.timeSignature), beats: beatsPerBar(s.timeSignature)
    }
  }
  const soon = g.left > 0 && g.unit === 'beats'
  const kind = ['verse', 'bridge', 'vamp', 'percussion', 'tag', 'intro', 'outro'].find((k) => g.section.toLowerCase().includes(k))
  return (
    <div className="team-stand" role="img" aria-label={`What a musician sees: ${g.section}, then ${g.next}`}>
      <div className="team-glass" data-kind={kind}>
        <header><b>{g.song}</b><span>{g.key}</span></header>
        <div className="team-dial">
          <svg viewBox="0 0 200 200">
            {g.bars.map((_, i) => {
              const one = 1000 / g.bars.length, gap = Math.min(9, one * 0.3)
              const filled = i < g.at ? 1 : i === g.at ? (g.beat + 1) / g.beats : 0
              return [1, filled].map((part, layer) => part > 0 && (
                <circle key={`${i}.${layer}`} cx="100" cy="100" r="95" pathLength="1000" data-done={layer === 1 || undefined} strokeDasharray={`${(one - gap) * part} 2000`} strokeDashoffset={-i * one} />
              ))
            })}
          </svg>
          <div>
            <small>{g.section}</small>
            <strong data-long={(g.chord || g.section).length > 3 || undefined}>{g.chord || g.section}</strong>
            <em>{g.after && `→ ${g.after}`}</em>
            <p>{Array.from({ length: g.beats }, (_, i) => <i key={i} data-now={i === g.beat} />)}</p>
          </div>
        </div>
        <div className="team-side">
          <div className="team-next" data-soon={soon}><span><small>Next</small><strong>{g.next}</strong></span>{g.left > 0 && <em>{g.left}<small>{g.unit}</small></em>}</div>
          <div className="team-bars">{g.bars.map((x, i) => <span key={i} data-now={i === g.at} data-past={i < g.at || undefined}>{x}</span>)}</div>
        </div>
        {message && <div className="team-pop"><b key={message}>{message}</b></div>}
      </div>
      <i />
    </div>
  )
}

/** Three pictures instead of instructions. */
function Steps() {
  return (
    <ol className="team-steps">
      <li><div><Icon name="phone" size={74} /><Qr text="levora" /></div><strong>Scan</strong></li>
      <li><div style={{ backgroundImage: `url(${players})` }} /><strong>Pick your instrument</strong></li>
      <li><div><span>G<small> → D</small></span></div><strong>Play along</strong></li>
    </ol>
  )
}

function Screen({ d, onError }: { d: RemoteDevice; onError(e: unknown): void }) {
  const [asking, setAsking] = useState(false)
  const control = d.role === 'control'
  return (
    <li className="team-screen" data-on={d.connected}>
      <Icon name={control ? 'phone' : 'tablet'} size={34} />
      <strong>{d.name}</strong>
      <small>{d.connected ? 'Connected' : 'Not connected'}{d.plays && ', can play'}</small>
      {asking ? (
        <div><button type="button" onClick={() => void bridge.forgetRemoteDevice(d.id).catch(onError)}>Remove</button><button type="button" onClick={() => setAsking(false)}>Keep</button></div>
      ) : (
        <div>
          <button type="button" role="switch" aria-checked={control} aria-label={`${d.name} can control the stage`} title="Lets it run the stage from the phone remote" onClick={() => void bridge.setRemoteRole(d.id, control ? 'view' : 'control').catch(onError)}>{control ? 'Controls' : 'Watches'}</button>
          <button type="button" aria-label={`Remove ${d.name}`} title="Remove" onClick={() => setAsking(true)}>×</button>
        </div>
      )}
    </li>
  )
}

/** Tablets for the band: chords, countdown and messages. */
export function TeamPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { settings } = useSettings()
  const { status, on, running, urls, url, setPick, code, live, desktop, busy, error, fail, add, turnOff, done } = usePairing()
  const perf = usePerformance()
  const [tried, setTried] = useState('')
  useEffect(() => {
    if (!tried) return
    const t = setTimeout(() => setTried(''), 3500)
    return () => clearTimeout(t)
  }, [tried])
  // The code is taller than what it replaces: bring all of it into view.
  const hero = useRef<HTMLElement>(null)
  useEffect(() => { if (code) hero.current?.scrollIntoView?.({ block: 'nearest' }) }, [code])
  if (!settings) return null
  const devices = (on && status?.devices) || []

  return (
    <div className="team">
      <section ref={hero} className="team-hero">
        <div className="team-add" aria-live="polite">
          <h1>Team Screens</h1>
          {live && url ? (
            <>
              <h2>Scan with a phone or tablet</h2>
              <Qr text={`${url}/band#${code}`} label="Code to scan" />
              <p>or open <b>{url.replace('http://', '')}/band</b> and type <b aria-label="Pairing code">{code}</b></p>
              {urls.length > 1 && <More label="Can’t open it? Try another network"><div className="mus-segments" role="radiogroup" aria-label="Network">{urls.map((u, i) => <button key={u} type="button" role="radio" aria-checked={u === url} onClick={() => setPick(i)}>{u.replace(/^http:\/\/|:\d+$/g, '')}</button>)}</div></More>}
              <button type="button" className="team-quiet" onClick={done}>Done</button>
            </>
          ) : (
            <>
              <h2>Chords on every music stand</h2>
              <p>The band’s phones and tablets follow the song, live.</p>
              {!desktop ? <span className="team-note"><Icon name="lock" size={18} />Connect them from the Levora desktop app</span>
                : on && running && !url ? <span className="team-note" role="alert"><Icon name="wifiOff" size={18} />Join the Wi-Fi your tablets use</span>
                : <button type="button" className="team-go" disabled={busy} onClick={add}><Icon name="plus" size={20} />Add a phone or tablet</button>}
              {on && desktop && <button type="button" role="switch" className="team-quiet" aria-label="Team screens" aria-checked={on} onClick={turnOff}><i />On</button>}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        {perf && <Stand controller={perf.controller} message={status?.message?.text || tried} />}
      </section>

      <section className="team-talk">
        <h2><Icon name="message" size={22} />{devices.length ? 'Tell the band' : 'Tap a word. It fills every screen.'}</h2>
        <TeamMessages onTry={setTried} />
      </section>

      {devices.length ? <ul className="team-screens" aria-label="Screens">{devices.map((d) => <Screen key={d.id} d={d} onError={fail} />)}</ul> : <Steps />}

      {desktop && <More label="Help with connecting"><ul className="team-help">
        <li>The first time, Windows may ask about the network. Allow private networks.</li>
        <li>Set each tablet’s screen to stay on.</li>
        <li>Guest Wi-Fi often keeps devices apart. Use the main network.</li>
        <li><button type="button" onClick={() => { openSettingsAt('phones'); onNavigate('settings') }}>Phone remote settings</button></li>
      </ul></More>}
    </div>
  )
}

/** Tap a MIDI output and the program behind it follows Levora's tempo. */
export function TempoSync() {
  const { settings, update } = useSettings()
  const hw = useHardware()
  if (!settings) return null
  const h = settings.hardware
  const set = (patch: Partial<typeof h>): Promise<void> => update({ hardware: { ...h, ...patch } })
  const missing = h.clockTo.filter((n) => !hw.outputs.some((o) => o.name === n))
  const names = [...new Set(hw.outputs.map((o) => o.name)), ...missing]
  return (
    <section className="team-sync" aria-label="Tempo sync">
      <Icon name="metronome" size={30} />
      {!h.midiEnabled ? <><p>Tracks, loops and lights can start with the band and keep its tempo.</p><button type="button" className="team-quiet" onClick={() => void set({ midiEnabled: true })}>Turn on MIDI</button></>
        : hw.status === 'unsupported' || hw.status === 'denied' ? <p role="alert">This computer did not allow MIDI.</p>
        : !names.length ? <p>No MIDI output found. Plug one in, or use a virtual MIDI cable for software on this computer.</p>
        : <><p>{h.clockTo.length ? 'Sending start, stop and tempo to:' : 'Tap where to send start, stop and tempo.'}</p>
            <div>{names.map((n) => { const to = h.clockTo.includes(n); return <button key={n} type="button" role="switch" className="mus-toggle" aria-checked={to} onClick={() => void set({ clockTo: to ? h.clockTo.filter((x) => x !== n) : [...h.clockTo, n] })}>{n}{missing.includes(n) && ' (unplugged)'}</button> })}</div></>}
    </section>
  )
}
