import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { isBuiltInGroove, type Groove } from '@shared/groove'
import { BUILT_IN_KIT_ID, isBuiltIn, kitSampleIds, type Kit, type SampleInfo } from '@shared/kit'
import { secondsIn, type DeskState } from '../audio/partDesk'
import { useGrooves, usePerformance, usePreviewPlaying, useStageTransport } from '../audio/PerformanceContext'
import type { OwnId } from '@shared/band/handKeys'
import { bridge } from '../bridge'
import { Icon, type IconName } from '../components/Icon'
import { setEditGroove } from '../groove/selection'
import { styleArt } from '../groove/styleArt'
import { errorMessage } from '../ipcError'
import { artOf } from '../keys/LayerDesk'
import { removeOwnSound, soundInUse, useOwnSounds } from '../keys/ownSounds'
import { Roll } from '../keys/PartsPanel'
import { Cover } from '../keys/SoundShelf'
import { coverArt } from '../market/coverArt'
import { useSettings } from '../settings/SettingsContext'
import type { RouteId } from '../navigation'
import stage from '../assets/stage.webp'
import players from '../assets/players.webp'
import '../band/musicians.css'
import './settings.css'
import './library.css'

type Shelf = 'kits' | 'grooves' | 'sounds' | 'parts' | 'drums'
const SHELVES: { id: Shelf; name: string; icon: IconName; art: CSSProperties }[] = [
  { id: 'kits', name: 'Kits', icon: 'drum', art: { backgroundImage: `url(${stage})`, backgroundSize: '200%', backgroundPosition: '66% 34%' } },
  { id: 'grooves', name: 'My grooves', icon: 'metronome', art: styleArt('mine') },
  { id: 'sounds', name: 'My sounds', icon: 'spark', art: coverArt(13) },
  { id: 'parts', name: 'My parts', icon: 'keys', art: { backgroundImage: `url(${players})`, backgroundSize: '200% 200%', backgroundPosition: '100% 0' } },
  { id: 'drums', name: 'Drum sounds', icon: 'wave', art: coverArt(9) }
]
const KEPT = 'levora.library.shelf'
const NO_PARTS: DeskState['parts'] = []
const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** Everything the church has made or brought in, as pictures: hear it, use it, or let it go. */
export function MyLibrary({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { settings, update } = useSettings()
  const perf = usePerformance()
  const { grooves, refreshGrooves } = useGrooves()
  const sounds = useOwnSounds()
  const busy = useStageTransport() !== 'stopped'
  const looping = usePreviewPlaying()
  const [desk, setDesk] = useState<DeskState | null>(null)
  const [samples, setSamples] = useState<SampleInfo[]>([])
  const [kits, setKits] = useState<Kit[]>([])
  const [shelf, setShelf] = useState<Shelf>(() => SHELVES.find((s) => s.id === sessionStorage.getItem(KEPT))?.id ?? 'kits')
  const [message, setMessage] = useState<{ bad?: boolean; text: string } | null>(null)
  /** What was last asked for, by name, and lit for as long as it sounds. */
  const [heard, setHeard] = useState('')
  const over = useRef(0)

  const refresh = useCallback(async () => {
    const [s, k] = await Promise.all([bridge.listSamples(), bridge.listKits()])
    setSamples(s)
    setKits(k)
  }, [])
  useEffect(() => { refresh().catch((err) => setMessage({ bad: true, text: errorMessage(err) })) }, [refresh])
  const parts = perf?.parts
  useEffect(() => {
    if (!parts) return
    setDesk(parts.getState())
    return parts.subscribe(() => setDesk(parts.getState()))
  }, [parts])
  const quiet = useCallback(() => {
    window.clearTimeout(over.current)
    perf?.preview.stop()
    parts?.hush()
    setHeard('')
  }, [perf, parts])
  useEffect(() => quiet, [quiet])

  const lit = (id: string, seconds: number): void => {
    window.clearTimeout(over.current)
    setHeard(id)
    over.current = window.setTimeout(() => setHeard(''), seconds * 1000)
  }
  const fail = (err: unknown): void => { setHeard(''); setMessage({ bad: true, text: errorMessage(err) }) }
  const hearDrum = async (s: SampleInfo): Promise<void> => {
    quiet()
    lit(s.id, s.durationSeconds + 0.2)
    await perf?.engine.hearTake(await bridge.readSample(s.id))
  }
  const hearSound = async (id: OwnId): Promise<void> => {
    if (!perf) return
    quiet()
    lit(id, 1.6)
    await perf.engine.ensureRunning()
    const held = perf.engine.playHand(id, 60, 0.8)
    window.setTimeout(() => held.release(), 1300)
  }
  const hearGroove = (g: Groove): void => {
    const again = looping && heard === g.id
    quiet()
    if (again || !perf) return
    setHeard(g.id)
    void perf.preview.play({ groove: g, part: 'mainA', bpm: g.bpm, intensity: 3 })
  }

  const usage = new Map<string, string[]>()
  for (const k of kits) for (const id of kitSampleIds(k)) usage.set(id, [...(usage.get(id) ?? []), k.name])
  // A kit that no longer exists falls back to the built-in one, as the engine does.
  const activeId = kits.some((k) => k.id === settings?.activeKitId) ? settings!.activeKitId : BUILT_IN_KIT_ID
  const mine = grooves.filter((g) => !isBuiltInGroove(g))
  const recorded = desk?.parts ?? NO_PARTS
  const count: Record<Shelf, number> = { kits: kits.length, grooves: mine.length, sounds: sounds.length, parts: recorded.length, drums: samples.length }
  const go = (id: Shelf): void => { quiet(); sessionStorage.setItem(KEPT, id); setMessage(null); setShelf(id) }
  const remove = async (name: string, act: () => Promise<unknown>): Promise<void> => {
    try {
      quiet()
      await act()
      setMessage({ text: `${name} is gone from your library.` })
    } catch (err) { fail(err) }
  }

  return (
    <div className="set my">
      <h1>My Library</h1>
      <div className="set-tabs my-tabs" role="tablist" aria-label="Shelves">
        {SHELVES.map((s) => (
          <button key={s.id} type="button" role="tab" id={`my-${s.id}`} aria-selected={shelf === s.id} aria-controls="my-shelf" style={s.art} onClick={() => go(s.id)}>
            <Icon name={s.icon} size={22} /><strong>{s.name}</strong> <small>{count[s.id] || 'None yet'}</small>
          </button>
        ))}
      </div>
      {message && <p role={message.bad ? 'alert' : 'status'} className="set-note" data-bad={message.bad}>{message.text}</p>}
      {busy && <p className="set-note">The band is playing. You can listen here once it stops.</p>}

      <section role="tabpanel" id="my-shelf" aria-labelledby={`my-${shelf}`} key={shelf} className="my-shelf">
        {shelf === 'kits' && <ul className="my-cards">
          {kits.map((k) => {
            const on = k.id === activeId
            const own = kitSampleIds(k).length
            return (
              <li key={k.id} data-on={on}>
                <button type="button" className="my-art" aria-pressed={on} aria-label={on ? `${k.name}, playing now` : `Play ${k.name}`} title={on ? 'The band plays this kit' : 'Let the band play this kit'}
                  style={isBuiltIn(k) ? SHELVES[0].art : coverArt([0, 8, 4, 7, 11][[...k.name].reduce((n, c) => n + c.charCodeAt(0), 0) % 5])}
                  onClick={() => void update({ activeKitId: isBuiltIn(k) ? '' : k.id })}>{on ? <span><Icon name="check" size={17} />On stage</span> : <span>Use</span>}</button>
                <div><strong>{k.name}</strong><small>{isBuiltIn(k) ? 'Came with Levora' : own === 0 ? 'Shaped by you' : `${own} sound${own === 1 ? '' : 's'} of your own`}</small></div>
              </li>
            )
          })}
          <Make icon="plus" label="Shape a kit" onClick={() => onNavigate('drum-studio')} />
        </ul>}

        {shelf === 'grooves' && <ul className="my-cards">
          {mine.map((g) => {
            const on = looping && heard === g.id
            return (
              <li key={g.id} data-on={on}>
                <Hear art={styleArt(g.genre)} on={on} name={g.name} disabled={busy} onClick={() => hearGroove(g)} />
                <div><strong>{g.name}</strong><small>{g.bpm} BPM · {g.timeSignature}</small></div>
                <button type="button" className="my-more" aria-label={`Change ${g.name}`} title="Open in the Pattern Editor" onClick={() => { setEditGroove(g.id); onNavigate('pattern-editor') }}><Icon name="grid" size={18} /></button>
                <Bin name={g.name} onDelete={() => void remove(g.name, async () => { await bridge.deleteGroove(g.id); await refreshGrooves() })} />
              </li>
            )
          })}
          <Make icon="plus" label="Make a groove" onClick={() => onNavigate('pattern-editor')} />
        </ul>}

        {shelf === 'sounds' && <ul className="my-cards">
          {sounds.map((s) => {
            const used = soundInUse(s.id, recorded)
            return (
              <li key={s.id} data-on={heard === s.id}>
                <Hear art={artOf(s.id as OwnId)} on={heard === s.id} name={s.name} disabled={busy} onClick={() => void hearSound(s.id as OwnId).catch(fail)} />
                <div><strong>{s.name}</strong><small>{used ? 'In your keys scenes' : s.pack ? 'From a pack' : `${s.takes.length} recording${s.takes.length === 1 ? '' : 's'}`}</small></div>
                <Bin name={s.name} blocked={used ? 'Take it off your keys scenes and parts first' : undefined} onDelete={() => void remove(s.name, () => removeOwnSound(s.id))} />
              </li>
            )
          })}
          <Make icon="plus" label="Record a sound" onClick={() => onNavigate('keys-studio')} />
        </ul>}

        {shelf === 'parts' && <ul className="my-rows">
          {recorded.map((p) => {
            const on = desk?.hearing === p.id
            const song = p.song || 'Free play'
            return (
              <li key={p.id} data-on={on}>
                {/* A part played with a song needs that song on the stage. The Keys Studio does that. */}
                <button type="button" className="my-play" disabled={busy && !on} aria-label={p.withBand ? `Open ${p.name} in the Keys Studio` : on ? `Stop ${p.name}` : `Hear ${p.name}`} title={p.withBand ? 'Played with the band: hear it in the Keys Studio' : undefined}
                  onClick={() => { if (p.withBand) onNavigate('keys-studio'); else if (on) parts?.hush(); else { quiet(); void parts?.hear(p.id) } }}><Icon name={p.withBand ? 'keys' : on ? 'stop' : 'play'} size={20} /></button>
                <span className="my-thumb"><Cover scene={p.scenes[0]} /></span>
                <div><strong>{p.name}</strong><small>{p.withBand || p.given ? song : 'On my own'} · {time(secondsIn(p))}{p.given && ' · the band plays it'}</small></div>
                <Roll part={p} />
                <Bin name={p.name} onDelete={() => void remove(p.name, async () => parts?.remove(p.id))} />
              </li>
            )
          })}
          <Make icon="plus" label="Record a part" onClick={() => onNavigate('keys-studio')} />
        </ul>}

        {shelf === 'drums' && <ul className="my-rows my-two">
          {samples.map((s) => {
            const kitsWith = usage.get(s.id) ?? []
            return (
              <li key={s.id} data-on={heard === s.id} title={`${(s.sampleRate / 1000).toFixed(1)} kHz, ${s.channels === 1 ? 'mono' : s.channels === 2 ? 'stereo' : `${s.channels} channels`}, ${size(s.bytes)}`}>
                <button type="button" className="my-play" disabled={busy} aria-label={`Hear ${s.name}`} onClick={() => void hearDrum(s).catch(fail)}><Icon name="play" size={20} /></button>
                <div><strong>{s.name}</strong><small>{s.durationSeconds.toFixed(1)} s · {kitsWith.length ? `in ${kitsWith.join(', ')}` : 'not in a kit'}</small></div>
                <Bin name={s.name} blocked={kitsWith.length ? 'Take it off its kits first' : undefined} onDelete={() => void remove(s.name, async () => { await bridge.deleteSample(s.id); await refresh() })} />
              </li>
            )
          })}
          <Make icon="plus" label="Bring in a WAV" onClick={() => onNavigate('drum-studio')} />
        </ul>}
      </section>
      {shelf === 'drums' && samples.length > 0 && <p className="set-fine">{size(samples.reduce((n, s) => n + s.bytes, 0))} on this computer.</p>}
    </div>
  )
}

function Hear({ art, on, name, disabled, onClick }: { art: CSSProperties; on: boolean; name: string; disabled: boolean; onClick(): void }) {
  return <button type="button" className="my-art" style={art} aria-label={on ? `Stop ${name}` : `Hear ${name}`} aria-pressed={on} disabled={disabled} onClick={onClick}><i><Icon name={on ? 'stop' : 'play'} size={24} className="fill-current" /></i></button>
}
function Make({ icon, label, onClick }: { icon: IconName; label: ReactNode; onClick(): void }) {
  return <li className="my-make"><button type="button" onClick={onClick}><Icon name={icon} size={26} /><strong>{label}</strong></button></li>
}
/** Two presses, so nothing goes by accident. */
function Bin({ name, blocked, onDelete }: { name: string; /** Why it has to stay. */ blocked?: string; onDelete(): void }) {
  const [sure, setSure] = useState(false)
  return <button type="button" className="my-bin" data-sure={sure} disabled={!!blocked} title={blocked} aria-label={sure ? `Yes, delete ${name}` : `Delete ${name}`} onBlur={() => setSure(false)} onClick={() => { if (sure) onDelete(); setSure(!sure) }}>{sure ? 'Delete?' : '×'}</button>
}

const size = (n: number): string => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
