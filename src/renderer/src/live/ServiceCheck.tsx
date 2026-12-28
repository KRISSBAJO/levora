import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { bridge } from '../bridge'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { Icon, type IconName } from '../components/Icon'
import { useOnline } from '../useOnline'
import { useLibrary } from '../setlist/LibraryContext'
import { useSettings } from '../settings/SettingsContext'
import { useEngineStatus, useGrooves, usePerformance } from '../audio/PerformanceContext'
import { readWords, wordsKey } from '../display/words'
import type { RouteId } from '../navigation'
import { readiness } from './readiness'
import { stageScores } from './repertoire'
import { around } from './moment'
import { checkSong, soundTone, worst, type Tone } from './preflight'
import { testScreen } from './screenTest'
import './safetyNet.css'

const MARK: Record<Tone, IconName | null> = { ok: 'check', warn: 'alert', fail: 'alert', idle: null }
const SAY: Record<Tone, string> = { ok: 'good', warn: 'look at this', fail: 'not ready', idle: 'not checked' }

function Mark({ tone, big }: { tone: Tone; big?: boolean }) {
  const icon = MARK[tone]
  return <span className="sc-mark" data-tone={tone} data-big={big} role="img" aria-label={SAY[tone]}>{icon && <Icon name={icon} size={big ? 22 : 13} />}</span>
}

function Tile({ icon, name, tone, text, children }: { icon: BandIconName | 'screen' | 'songs'; name: string; tone: Tone; text: string; children?: ReactNode }) {
  return (
    <section className="sc-tile" data-tone={tone} aria-label={name}>
      <div className="sc-pic">
        {icon === 'screen' ? <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M12 17v4m-5 0h10M7 9h10M9 12.5h6" /></svg>
          : icon === 'songs' ? <Icon name="list" size={54} /> : <BandIcon name={icon} size={54} />}
        <Mark tone={tone} big />
      </div>
      <h3>{name}</h3>
      <p>{text}</p>
      <div className="sc-do">{children}</div>
    </section>
  )
}

/**
 * Everything the service needs, tried for real before people arrive. Only while
 * the band is stopped: the stage's own Panic is never covered during a song.
 */
export function ServiceCheck({ onClose, onNavigate, onLyrics }: { onClose(): void; onNavigate(id: RouteId): void; onLyrics(): void }) {
  const lib = useLibrary()
  const perf = usePerformance()
  const { settings } = useSettings()
  const { grooves } = useGrooves()
  const online = useOnline()
  const status = useEngineStatus(perf?.engine)
  const [heard, setHeard] = useState<boolean | null>(null)
  const [asked, setAsked] = useState(false)
  const [screens, setScreens] = useState<{ id: number; name: string; operator: boolean }[] | null>(null)
  const [show, setShow] = useState<'' | 'waiting' | 'on' | 'failed' | 'closed'>('')
  const [seen, setSeen] = useState(false)
  const [battery, setBattery] = useState<number | null>(null)
  const stopTest = useRef<(() => void) | null>(null)
  const first = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    first.current?.focus()
    // Plugging the projector in, or the laptop, is noticed at once.
    const look = (): void => {
      void bridge.displayList?.().then(setScreens).catch(() => undefined)
      const nav = navigator as Navigator & { getBattery?(): Promise<{ charging: boolean; level: number }> }
      void nav.getBattery?.().then((b) => setBattery(b.charging ? null : Math.round(b.level * 100))).catch(() => undefined)
    }
    look()
    const t = setInterval(look, 2000)
    return () => {
      clearInterval(t)
      stopTest.current?.()
    }
  }, [])

  const ready = readiness({
    status, online, desktop: !!window.levora,
    grooveName: perf?.controller.getSnapshot().grooveName || perf?.controller.upcoming()?.groove.name || ''
  })
  const sound = soundTone(ready, heard)
  const band = perf?.stageBand ?? settings?.band
  const chords = !!band && (band.bass.on || band.keys.on || band.organ.on)
  const songs = useMemo(() => {
    const known = new Map([...stageScores, ...grooves.map((g) => [g.id, g] as const)].map(([id, g]) => [id, g.timeSignature] as const))
    return lib.stageSlots.map((slot, i) => checkSong(slot, i, { grooves: known, chords, words: (title) => readWords(wordsKey(title), title) }))
  }, [lib.stageSlots, grooves, chords])
  const music = worst(songs.map((s) => s.music))
  const words = worst(songs.map((s) => s.words))
  const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`
  const wordy = songs.filter((s) => s.words !== 'idle')

  const other = screens?.find((s) => !s.operator)
  const live = !!around.screen
  const screen: Tone = live || seen ? 'ok' : show === 'failed' ? 'fail' : 'idle'
  const screenText = live ? 'On now' : show === 'waiting' ? 'Opening…' : show === 'failed' ? 'It did not answer' : show === 'on' ? 'Can the back row read it?' : seen ? 'Seen in the room'
    : other ? other.name : screens ? 'No second screen plugged in' : 'Opens in its own window'

  const tones = [sound.tone, songs.length ? music : 'idle', words, screen, battery !== null ? 'warn' : 'idle'] as Tone[]
  const problems = songs.reduce((n, s) => n + s.notes.length, 0) + [sound.tone, screen, battery !== null ? 'warn' : 'idle'].filter((t) => t === 'fail' || t === 'warn').length
  const overall: Tone = problems ? worst(tones) : sound.tone === 'ok' && songs.length ? 'ok' : 'idle'
  const title = problems ? `${problems} thing${problems === 1 ? '' : 's'} to look at` : overall === 'ok' ? 'Ready for the service' : sound.tone === 'ok' ? 'Choose a service' : 'Test the sound'

  const fix = (index: number, where: 'lyrics' | 'songs'): void => {
    if (where === 'songs') return onNavigate('setlists')
    if (lib.stageSetlist) lib.setStage(lib.stageSetlist.id, index)
    onLyrics()
  }

  return (
    <div className="sc-back" role="dialog" aria-modal="true" aria-label="Service check" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose() }}>
      <div className="sc">
        <header>
          <Mark tone={overall} big />
          <div><h2>{title}</h2><p>{lib.stageSetlist?.name ?? 'Free play'}{battery !== null && <span className="sc-power"><Icon name="alert" size={14} /> On battery, {battery}%. Plug it in.</span>}</p></div>
          <button type="button" className="sc-close" onClick={onClose}>Close</button>
        </header>

        <div className="sc-tiles">
          <Tile icon="speaker" name="Sound" {...sound}>
            {asked ? <>
              <button type="button" className="sc-yes" onClick={() => { setHeard(true); setAsked(false) }}>I heard it</button>
              <button type="button" onClick={() => { setHeard(false); setAsked(false) }}>Nothing</button>
            </> : <>
              <button ref={first} type="button" data-main={heard !== true} onClick={() => { setAsked(true); void perf?.engine.testOutput('main') }}><Icon name="play" size={15} /> {heard === null ? 'Test' : 'Again'}</button>
              {(heard === false || sound.tone === 'warn' || sound.tone === 'fail') && <button type="button" onClick={() => onNavigate('mixer')}>Outputs</button>}
            </>}
          </Tile>
          <Tile icon="songs" name="Songs" tone={songs.length ? music : 'idle'} text={songs.length ? `${count(lib.stageSlots.filter((s) => s.song).length, 'item')} ready to play` : 'No service on the stage'}>
            {!songs.length && <button type="button" data-main onClick={() => onNavigate('setlists')}>Choose</button>}
          </Tile>
          <Tile icon="mic" name="Lyrics" tone={words} text={wordy.length ? `Words for ${wordy.length} of ${songs.length}` : 'No words typed'} />
          <Tile icon="screen" name="Projector" tone={screen} text={screenText}>
            {live ? null : show === 'on' || show === 'waiting' ? <>
              <button type="button" className="sc-yes" disabled={show === 'waiting'} onClick={() => { setSeen(true); stopTest.current?.() }}>Yes</button>
              <button type="button" onClick={() => { setSeen(false); stopTest.current?.() }}>Close it</button>
            </> : <button type="button" onClick={() => { setSeen(false); stopTest.current = testScreen(other?.id, setShow) }}><Icon name="play" size={15} /> {show ? 'Again' : 'Test'}</button>}
          </Tile>
        </div>

        {songs.length > 0 && <ol className="sc-songs" aria-label="Songs in the service">
          {songs.map((s) => (
            <li key={s.index}>
              <span className="sc-no">{s.index + 1}</span>
              <strong>{s.label}</strong>
              <span className="sc-notes">{s.notes.map((n) => <button key={n.text} type="button" title="Put it right" onClick={() => fix(s.index, n.fix)}>{n.text} <Icon name="chevron" size={12} /></button>)}</span>
              <span className="sc-pair" title="Music"><Icon name="drum" size={18} /><Mark tone={s.music} /></span>
              <span className="sc-pair" title="Lyrics"><BandIcon name="mic" size={18} /><Mark tone={s.words} /></span>
            </li>
          ))}
        </ol>}
      </div>
    </div>
  )
}
