import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Guess } from '@shared/ai/songFinder'
import { actionFor } from '@shared/hardware'
import { usePerformance, useStageTransport } from '../audio/PerformanceContext'
import { bridge } from '../bridge'
import { Icon } from '../components/Icon'
import { creditLine, getCredit } from '../display/Credits'
import type { ScreenData } from '../display/frame'
import { LookPanel } from '../display/LookPanel'
import { lookKey, readLook, type Look } from '../display/looks'
import { Projector, screenKey, type ProjectorState, type ScreenKey } from '../display/projector'
import { Slide } from '../display/Slide'
import { repertoire } from '../live/repertoire'
import { useLibrary } from '../setlist/LibraryContext'
import { useSettings } from '../settings/SettingsContext'
import { FollowSingers } from './FollowSingers'
import { SheetEditor } from './SheetEditor'
import { SheetPicker } from './SheetPicker'
import { allSheets, goTo, hide, placeAfter, placeBefore, readToday, saveToday, type Place, type WordsState } from './sheets'
import { wordsDesk } from './wordsDesk'
import './words.css'

const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/**
 * The words on the screen while the church's own band plays. Levora makes no
 * sound here: one tap, key or pedal turns the slide.
 */
export function WordsPage({ active, onLive }: { active: boolean; onLive(on: boolean): void }) {
  const lib = useLibrary()
  const perf = usePerformance()
  const band = useStageTransport() !== 'stopped'
  const { settings } = useSettings()
  const [version, setVersion] = useState(0)
  const sheets = useMemo(() => {
    void version
    return new Map(allSheets([...repertoire.map((r) => r.song), ...lib.songs]).map((s) => [s.title, s]))
    // Words may have been written on the stage while this page was behind it.
  }, [lib.songs, version, active])
  const [state, setState] = useState<WordsState>(() => {
    const today = readToday()
    return { today, open: today[0] ?? '', place: null, shown: 'words' }
  })
  const [panel, setPanel] = useState<'songs' | 'look' | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [praise, setPraise] = useState(false)
  /** The words being added are for the list of songs, not for today: go back there after. */
  const [filling, setFilling] = useState(false)
  const [look, setLook] = useState<Look>(readLook)
  const [screen, setScreen] = useState<{ state: ProjectorState; note: string }>({ state: 'off', note: '' })
  const [monitors, setMonitors] = useState<{ id: number; name: string; operator: boolean }[]>([])
  const [target, setTarget] = useState<number>()

  const count = useCallback((title: string) => sheets.get(title)?.pages.length ?? 0, [sheets])
  const textAt = (p: Place | null): string => (p && sheets.get(p.title)?.pages[p.page]?.text) || ''
  const { today, open, place, shown } = state
  const next = placeAfter(state, count)
  const before = placeBefore(state, count)
  const on = screen.state === 'on'

  const data = (text: string, title: string, black = false): ScreenData =>
    black ? { text: '', blank: true } : { text, blank: false, look: look.theme === 'Photo' ? look : { ...look, photo: undefined }, credit: text ? creditLine(getCredit(title)) : '' }
  const output = data(shown === 'words' ? textAt(place) : '', place?.title ?? '', shown === 'black')

  /* ---------- the hands: buttons, keys, pedals, phones ---------- */

  const step = useCallback((d: 1 | -1) => setState((s) => goTo(s, d > 0 ? placeAfter(s, count) : placeBefore(s, count))), [count])
  const press = useCallback((k: ScreenKey) => {
    if (k === 'black') setState((s) => hide(s, 'black'))
    else step(k === 'next' ? 1 : -1)
  }, [step])
  const pressRef = useRef(press)
  pressRef.current = press
  useEffect(() => wordsDesk.hold({ step: (d) => pressRef.current(d > 0 ? 'next' : 'previous'), black: () => pressRef.current('black') }), [])

  const mappings = settings?.hardware.mappings
  const busy = panel !== null || editing !== null
  useEffect(() => {
    if (!active || busy) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const mapped = mappings && actionFor(mappings, { source: 'key', key: e.key })
      const key: ScreenKey | null = mapped === 'next-words' ? 'next' : mapped === 'previous-words' ? 'previous' : mapped === 'blank-words' ? 'black' : screenKey(e.key)
      const clear = !mapped && /^c$/i.test(e.key)
      // A button reached with Tab is still pressed with Space.
      if ((!key && !clear) || (e.key === ' ' && !mapped && e.target instanceof HTMLElement && e.target.tagName === 'BUTTON')) return
      e.preventDefault()
      if (clear) setState((s) => hide(s, 'clear'))
      else press(key!)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, busy, mappings, press])

  /* ---------- the singers ---------- */

  const song = place?.title ?? open
  const songPages = sheets.get(song)?.pages
  const track = useMemo(() => (songPages ?? []).map((p) => ({ text: p.text, start: !!p.part })), [songPages])
  const tunes = useMemo(() => [...sheets.values()].filter((s) => s.pages.length).map((s) => ({
    title: s.title, today: today.includes(s.title), pages: s.pages.map((p) => ({ text: p.text, start: !!p.part, chorus: /chorus|refrain/i.test(p.part) }))
  })), [sheets, today])
  const [guesses, setGuesses] = useState<Guess[]>([])
  /** A song brought by the singers, or by a tap on a guess, joins today's list. */
  const bring = (p: Place, shown?: 'words'): void => setState((s) => ({
    ...s, place: p, open: s.place?.title === p.title ? s.open : p.title, shown: shown ?? s.shown, today: s.today.includes(p.title) ? s.today : [...s.today, p.title]
  }))

  /* ---------- the projector ---------- */

  const controller = useRef(perf?.controller)
  controller.current = perf?.controller
  const projector = useRef<Projector | null>(null)
  projector.current ??= new Projector({
    state: (s, note) => setScreen({ state: s, note }),
    key: (k) => pressRef.current(k),
    panic: () => controller.current?.dispatch({ type: 'panic' })
  })
  useEffect(() => () => projector.current?.stop(), [])
  const sent = JSON.stringify(output)
  useEffect(() => projector.current?.send(output), [sent]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onLive(screen.state !== 'off'), [screen.state]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onLive(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active || !bridge.displayList) return
    void bridge.displayList().then((list) => {
      setMonitors(list)
      setTarget((t) => (list.some((d) => d.id === t) ? t : (list.find((d) => !d.operator) ?? list[0])?.id))
    }, () => {})
  }, [active, screen.state])

  // What phones and pedals see, only while the room's screen is ours.
  const pages = place ? count(place.title) : 0
  const nextText = textAt(next)
  useEffect(() => {
    wordsDesk.show(on ? { title: place?.title ?? open, text: output.text, next: nextText || (next ? next.title : ''), at: place && place.page < pages ? `${place.page + 1} / ${pages}` : '', black: shown === 'black' } : null)
  })
  useEffect(() => () => wordsDesk.show(null), [])

  /* ---------- today's songs ---------- */

  useEffect(() => saveToday(today), [today])
  const add = (titles: string[]): void =>
    setState((s) => {
      const fresh = titles.filter((t, i) => !s.today.includes(t) && titles.indexOf(t) === i)
      return { ...s, today: [...s.today, ...fresh], open: titles[0] ?? s.open }
    })
  const drop = (title: string): void =>
    setState((s) => {
      const i = s.today.indexOf(title)
      const rest = s.today.filter((t) => t !== title)
      return { ...s, today: rest, open: s.open === title ? (rest[Math.min(i, rest.length - 1)] ?? '') : s.open }
    })
  const move = (title: string, d: -1 | 1): void =>
    setState((s) => {
      const i = s.today.indexOf(title)
      const list = [...s.today]
      if (!list[i + d]) return s
      list[i] = list[i + d]
      list[i + d] = title
      return { ...s, today: list }
    })
  const renamed = (from: string, to: string): void =>
    setState((s) => ({
      ...s, open: to, place: s.place && s.place.title === from ? { ...s.place, title: to } : s.place,
      today: s.today.includes(from) ? s.today.map((t) => (t === from ? to : t)) : [...s.today, to]
    }))

  const sheet = sheets.get(open)
  // Follow the slide on the screen down a long song.
  const grid = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (active) grid.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [place, open, active])

  if (editing !== null) {
    const done = (): void => {
      setEditing(null)
      setFilling(false)
      if (filling) setPanel('songs')
    }
    return (
      <SheetEditor sheet={sheets.get(editing) ?? null} title={editing} look={look} onClose={done}
        onSaved={(title) => { setVersion((v) => v + 1); if (!filling) renamed(editing || title, title); done() }}
        onRemoved={() => { setVersion((v) => v + 1); if (!lib.songs.some((s) => s.title === editing)) drop(editing); setEditing(null) }} />
    )
  }

  const status = screen.state === 'opening' ? 'Opening the screen…' : !on ? 'Screen off' : shown === 'black' ? 'Black screen' : 'On the screen'
  return (
    <div className="words" onClickCapture={(e) => {
      // After a tap, the next press of Space is a page turn and not the same tap again.
      const f = document.activeElement
      if (e.detail > 0 && f instanceof HTMLButtonElement) f.blur()
    }}>
      <aside className="words-today" aria-label="Today’s songs">
        <header><h1>Words Only</h1>{band ? <p data-band><Icon name="play" size={14} />Levora’s band is playing</p> : <p><Icon name="lock" size={14} />Levora stays silent</p>}</header>
        <ol>
          {today.map((t, i) => (
            <li key={t} data-open={t === open} data-live={t === place?.title}>
              <button type="button" aria-current={t === open || undefined} onClick={() => setState((s) => ({ ...s, open: t }))}>
                <b>{i + 1}</b><span><strong>{t}</strong><small>{count(t) ? `${count(t)} slides` : 'No words yet'}</small></span>
              </button>
              {t === open && (
                <div>
                  <button type="button" aria-label={`Move ${t} up`} disabled={i === 0} onClick={() => move(t, -1)}><Icon name="up" size={16} /></button>
                  <button type="button" aria-label={`Move ${t} down`} disabled={i === today.length - 1} onClick={() => move(t, 1)}><Icon name="down" size={16} /></button>
                  <button type="button" aria-label={`Edit the words of ${t}`} onClick={() => setEditing(t)}><Icon name="list" size={16} /></button>
                  <button type="button" aria-label={`Take ${t} off today’s list`} onClick={() => drop(t)}><Icon name="close" size={16} /></button>
                </div>
              )}
            </li>
          ))}
        </ol>
        {guesses.length > 0 && (
          <section className="words-heard" aria-label="Songs it may be">
            <h2><Icon name="mic" size={15} />Is it this song?</h2>
            {guesses.map((g) => (
              <button key={g.title} type="button" aria-label={`Show ${g.title}`} onClick={() => { setGuesses([]); bring({ title: g.title, page: g.page }, 'words') }}>
                <strong>{g.title}</strong><i style={{ width: `${Math.round(g.sure * 100)}%` }} />
              </button>
            ))}
          </section>
        )}
        <button type="button" className="words-add" onClick={() => setPanel('songs')}><Icon name="plus" size={20} />Add songs</button>
      </aside>

      <section className="words-desk" aria-label="The screen">
        {today.length > 0 && <><div className="words-monitors">
          <figure data-on={on}>
            <figcaption role="status"><i />{status}</figcaption>
            <div className="screen-mini">{active && panel !== 'songs' && <Slide data={output} />}{active && !place && <p>{sheet?.pages.length ? 'Tap a slide, or press Next' : ''}</p>}</div>
          </figure>
          <figure className="words-next">
            <figcaption>Next</figcaption>
            <div className="screen-mini">{active && panel !== 'songs' && next && <Slide data={{ ...data(nextText, next.title), look: { ...look, paused: true } }} />}{next && !nextText && <p>Background only</p>}{!next && place && <p>End of the list</p>}</div>
          </figure>
        </div>

        <div className="words-hands">
          <button type="button" className="words-back" disabled={!before} onClick={() => press('previous')}><Icon name="chevron" size={26} /><span>Previous</span></button>
          <button type="button" className="words-go" disabled={!next} onClick={() => press('next')}>Next<Icon name="chevron" size={30} className="rotate-180" /></button>
          <button type="button" aria-pressed={shown === 'clear'} title="Hide the words, keep the background (C)" onClick={() => setState((s) => hide(s, 'clear'))}><Icon name="wave" size={22} /><span>Hide words</span></button>
          <button type="button" aria-pressed={shown === 'black'} title="Black screen (B)" onClick={() => press('black')}><Icon name="tablet" size={22} /><span>Black</span></button>
        </div></>}

        {/* Hidden words stay hidden: only the place moves on. */}
        {tunes.length > 0 && <FollowSingers song={song} pages={track} place={place} songs={tunes} onTurn={bring} onGuesses={setGuesses} />}

        <div className="words-screen">
          {screen.state === 'off'
            ? <button type="button" className="words-start" onClick={() => void projector.current?.open(target)}><Icon name="stage" size={22} />Start screen</button>
            : <button type="button" className="words-stop" onClick={() => projector.current?.stop()}><Icon name="stop" size={18} />Stop screen</button>}
          {monitors.length > 1 && (
            <select aria-label="Which screen" disabled={screen.state !== 'off'} value={target} onChange={(e) => setTarget(+e.target.value)}>
              {monitors.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          <button type="button" aria-pressed={panel === 'look'} onClick={() => setPanel('look')}><Icon name="spark" size={19} />Look</button>
          {screen.note && <p role="alert">{screen.note}</p>}
        </div>

        {sheet?.pages.length ? (
          <ol className="words-slides" aria-label={`Slides of ${open}`} ref={grid}>
            {sheet.pages.map((p, i) => {
              const here = place?.title === open && place.page === i
              return (
                <li key={i} data-part={p.part || undefined}>
                  <button type="button" aria-current={here ? 'step' : undefined} data-past={place?.title === open && i < place.page} aria-label={`${p.part ? p.part + ', ' : ''}slide ${i + 1}: ${p.text}`} onClick={() => setState((s) => goTo(s, { title: open, page: i }))}>
                    {p.part && <em>{p.part}</em>}<span>{p.text}</span><small>{i + 1}</small>
                  </button>
                </li>
              )
            })}
          </ol>
        ) : (
          <div className="words-empty">
            <h2>{open ? open : 'What is the church singing today?'}</h2>
            {open
              ? <button type="button" className="words-start" onClick={() => setEditing(open)}><Icon name="plus" size={20} />Add the words</button>
              : <button type="button" className="words-start" onClick={() => setPanel('songs')}><Icon name="plus" size={20} />Add songs</button>}
          </div>
        )}
      </section>

      {panel === 'songs' && (
        <SheetPicker sheets={[...sheets.values()]} today={today} setlists={lib.setlists} songs={lib.songs} praise={praise} onPraise={setPraise} onAdd={add} onDrop={drop}
          onNew={(title) => { setPanel(null); setEditing(title) }} onFill={(title) => { setPanel(null); setFilling(true); setEditing(title) }} onChanged={() => setVersion((v) => v + 1)} onSong={(s) => lib.save('song', s)} onClose={() => setPanel(null)} />
      )}
      {panel === 'look' && (
        <aside className="screen-dock words-look" aria-label="Look"><div className="projection-panel">
          <div><strong>Look</strong><button type="button" onClick={() => setPanel(null)}>Done</button></div>
          <div className="screen-mini"><Slide data={{ ...output, blank: false, look, text: output.text || nextText || 'Amazing grace\nHow sweet the sound' }} /></div>
          <LookPanel look={look} change={(v) => {
            setLook(v)
            try { localStorage.setItem(lookKey, JSON.stringify(v)) } catch { /* Kept until Levora closes. */ }
          }} />
        </div></aside>
      )}
    </div>
  )
}
