import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { detectKey } from '@shared/band/coordination'
import { GUITARS, MOST_CAPO, OPEN, PEDALS, RHYTHMS, SAFE, SOUNDS, TOP_FRET, easyCapo, freshPanel, placeFor, readPanel, shapeFor, soloNotes, stroke, type GuitarId, type GuitarPanel, type GuitarSetup, type PedalId, type Pluck, type RhythmId, type Shape } from '@shared/band/guitar'
import { KEYS, chordPads, flatKey, majorHome, sameChord } from '@shared/band/handKeys'
import type { Chord } from '@shared/band/harmony'
import { isCompound } from '@shared/groove'
import { GuitarHand } from '../audio/guitarHand'
import { useLiveState, usePerformance } from '../audio/PerformanceContext'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { Loader } from '../components/Loader'
import { useHardware } from '../hardware/HardwareContext'
import { Knob } from '../keys/controls'
import { Pad } from '../keys/KeysStudio'
import { beatMs, beatsPerBar } from '../live/stageLogic'
import type { RouteId } from '../navigation'
import { useSettings } from '../settings/SettingsContext'
import { Guitar, type GuitarHandle } from './Guitar'
import '../band/musicians.css'
import '../keys/keysStudio.css'
import './guitarStudio.css'

const STORE = 'levora.guitarStudio'
const SOLO = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';']
/** The shortest a tapped note sounds, so a quick touch is still a note. */
const SHORT = 420
const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
const mod12 = (n: number): number => ((n % 12) + 12) % 12

export function GuitarStudio({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const perf = usePerformance()
  return perf ? <Room perf={perf} onNavigate={onNavigate} /> : <Loader what="Guitar Studio" />
}
function readKept(): GuitarPanel {
  try { return readPanel(JSON.parse(localStorage.getItem(STORE) ?? 'null')) } catch { return freshPanel() }
}

function Room({ perf, onNavigate }: { perf: NonNullable<ReturnType<typeof usePerformance>>; onNavigate(id: RouteId): void }) {
  const { engine, controller } = perf
  const { settings, update } = useSettings()
  const state = useLiveState(controller)
  const midi = useHardware()
  const [kept, setKept] = useState(readKept)
  const keep = (patch: Partial<GuitarPanel>): void => setKept((k) => ({ ...k, ...patch }))
  const turn = useCallback((patch: Partial<GuitarSetup>): void => setKept((k) => ({ ...k, setup: { ...k.setup, ...patch } })), [])
  const pedal = (id: PedalId, patch: { on?: boolean; amount?: number }): void => setKept((k) => ({ ...k, setup: { ...k.setup, pedals: { ...k.setup.pedals, [id]: { ...k.setup.pedals[id], ...patch } } } }))
  useEffect(() => {
    const save = (): void => localStorage.setItem(STORE, JSON.stringify(kept))
    const t = window.setTimeout(save, 250)
    return () => { window.clearTimeout(t); save() }
  }, [kept])
  const { setup, capo, rhythm } = kept
  const sound = SOUNDS.find((s) => s.id === kept.sound)!
  const picture = useRef<GuitarHandle>(null)

  /* ---------- the instrument ---------- */

  const [ready, setReady] = useState<'loading' | 'missing' | null>(null)
  useEffect(() => {
    let here = true
    const t = window.setTimeout(() => setReady('loading'), 150)
    void engine.prepareGuitar(setup.guitar).then((ok) => {
      window.clearTimeout(t)
      if (here) setReady(ok ? null : 'missing')
    }).catch(() => { window.clearTimeout(t); if (here) setReady('missing') })
    return () => { here = false; window.clearTimeout(t) }
  }, [engine, setup.guitar])
  useLayoutEffect(() => engine.setGuitar({ setup }), [engine, setup])
  useEffect(() => engine.setGuitar({ level: kept.level }), [engine, kept.level])
  // Echoes fall on the dotted eighth, or two eighths where the bar goes in threes.
  const echo = (beatMs(state) * (isCompound(state.timeSignature) ? 2 : 0.75)) / 1000
  useEffect(() => engine.setGuitar({ echo }), [engine, echo])

  const now = useRef(kept)
  now.current = kept
  /** The chord the left hand holds; swiping over the body strums it. */
  const [shape, setShape] = useState<Shape | null>(null)
  const shapeRef = useRef(shape)
  shapeRef.current = shape
  const timers = useRef(new Set<number>())
  const later = (ms: number, act: () => void): number => {
    const t = window.setTimeout(() => { timers.current.delete(t); act() }, ms)
    timers.current.add(t)
    return t
  }
  const ends = useRef(new Map<number, number>())
  /** Sounds a string at a fret, counted from the nut, and shows it. */
  const sounds = (string: number, fret: number, velocity: number, delay = 0, mute: 0 | 1 | 2 = 0): void => {
    window.clearTimeout(ends.current.get(string))
    ends.current.delete(string)
    engine.pluckGuitar({ string, midi: OPEN[string] + fret, velocity, delay, mute })
    const show = (): void => picture.current?.pluck(string, fret, velocity, mute > 0)
    if (delay > 0.012) later(delay * 1000, show)
    else show()
  }
  const hush = (string: number, after = 0): void => {
    const end = (): void => { ends.current.delete(string); engine.hushGuitar(string); picture.current?.still(string) }
    window.clearTimeout(ends.current.get(string))
    if (after > 0) ends.current.set(string, later(after, end))
    else end()
  }
  const quiet = (): void => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current.clear()
    ends.current.clear()
    engine.hushGuitar()
    for (const s of OPEN.keys()) picture.current?.still(s)
  }
  const strokeOf = (p: Pluck, delay: number, held: Shape): void => sounds(p.string, now.current.capo + (held[p.string] ?? 0), p.velocity, delay, p.mute)
  const strokeRef = useRef(strokeOf)
  strokeRef.current = strokeOf
  const hand = useMemo(() => new GuitarHand(() => engine.now(), (p, delay, held) => strokeRef.current(p, delay, held), () => {
    const s = controller.getSnapshot()
    return { length: beatMs(s) / 1000, perBar: beatsPerBar(s.timeSignature), compound: isCompound(s.timeSignature) }
  }), [engine, controller])

  /* ---------- chords ---------- */

  const heard = useMemo(() => detectKey(state.sections.flatMap((_, i) => controller.band.chordsFor(state, i).flat())),
    [controller, state.songTitle, state.sections, settings?.band, perf.stageBand, state.director?.shift])
  const songKey = heard ? majorHome(heard) : null
  const tonic = kept.tonic ?? songKey ?? 7
  const pads = useMemo(() => chordPads(tonic), [tonic])
  const songChord = controller.band.chordNow(state)
  const playing = state.transport === 'playing'
  const [held, setHeld] = useState<string | null>(null)
  const heldRef = useRef<string | null>(null)
  const last = useRef<Chord | null>(null)
  const strum = (sign: string, held: Shape, delay = 0, hard = 1): void => stroke(sign, held, hard).forEach((p) => strokeOf(p, delay + p.after, held))
  const strike = (chord: Chord, at = 0): void => {
    last.current = chord
    const next = shapeFor(chord, now.current.capo)
    setShape(next)
    shapeRef.current = next
    const delay = at ? Math.max(0, at - engine.now()) : 0
    // Fingers leave the strings that the new chord does not use.
    next.forEach((f, s) => { if (f === null) engine.hushGuitar(s, delay) })
    hand.hold(next, now.current.rhythm, at)
    if (now.current.rhythm === 'free') strum('D', next, delay)
  }
  const letGo = (): void => {
    heldRef.current = null
    setHeld(null)
    hand.hold(null, 'free')
    quiet()
  }
  const press = (id: string, chord: Chord | null): void => {
    if (!chord) return
    // Tapped again it stops a rhythm; strummed by hand, it strums again.
    if (now.current.ring && heldRef.current === id && now.current.rhythm !== 'free') return letGo()
    heldRef.current = id
    setHeld(id)
    strike(chord)
  }
  const lift = (id: string): void => { if (!now.current.ring && heldRef.current === id) letGo() }
  const setRhythm = (to: RhythmId): void => {
    keep({ rhythm: to })
    now.current = { ...now.current, rhythm: to }
    hand.hold(heldRef.current ? shapeRef.current : null, to)
  }
  const setCapo = (to: number): void => {
    const at = Math.max(0, Math.min(MOST_CAPO, to))
    keep({ capo: at })
    now.current = { ...now.current, capo: at }
    if (!last.current || !shapeRef.current) return
    const next = shapeFor(last.current, at)
    setShape(next)
    shapeRef.current = next
    if (heldRef.current) hand.hold(next, now.current.rhythm)
  }
  const setKey = (tonic: number | null): void => { letGo(); setShape(null); last.current = null; keep({ tonic }) }

  // Holding the song: the hand moves by itself when the chord does.
  const symbol = songChord?.symbol
  useEffect(() => {
    if (heldRef.current !== 'song' || (symbol && symbol === last.current?.symbol)) return
    if (songChord) strike(songChord)
    else letGo()
  }, [symbol])
  const strikeRef = useRef(strike)
  strikeRef.current = strike
  // The next chord is known a moment early and is set to land on its beat, before the beat itself is strummed.
  useEffect(() => {
    const off = controller.onClock((b) => {
      if (b && heldRef.current === 'song') {
        const next = controller.band.chordNow(controller.getState())
        if (next && next.symbol !== last.current?.symbol) strikeRef.current(next, b.time)
      }
      hand.bandBeat(b)
    })
    return () => { off(); hand.dispose() }
  }, [controller, hand])
  const letGoRef = useRef(letGo)
  letGoRef.current = letGo
  // Stop and Panic silence everything, so nothing here goes on by itself.
  useLayoutEffect(() => {
    const off = engine.onKeyNote((n) => { if (!n) letGoRef.current() })
    return () => { off(); letGoRef.current() }
  }, [engine])

  /* ---------- by hand ---------- */

  /** The pick met a string over the body. */
  const pick = (string: number, velocity: number, muted: boolean): void => {
    const held = shapeRef.current
    // With no chord yet the strings are open, and those a chord leaves out stay silent.
    if (held && held[string] === null) return
    sounds(string, capo + (held?.[string] ?? 0), velocity, 0, muted ? 1 : 0)
  }
  const solo = useMemo(() => soloNotes(tonic, SOLO.length), [tonic])
  const busy = useRef(new Map<string, { string: number; fret: number; from: number }>())
  const sustain = useRef(false)
  const play = (id: string, note: number, velocity: number): void => {
    let m = note
    while (m < OPEN[0] + capo) m += 12
    while (m > OPEN[5] + TOP_FRET) m -= 12
    const at = placeFor(m, capo, new Set([...busy.current.values()].map((b) => b.string)))
    if (!at) return
    busy.current.set(id, { ...at, from: performance.now() })
    sounds(at.string, at.fret, velocity)
  }
  const leave = (id: string): void => {
    const b = busy.current.get(id)
    if (!b) return
    busy.current.delete(id)
    if (!sustain.current && ![...busy.current.values()].some((x) => x.string === b.string)) hush(b.string, Math.max(0, SHORT - (performance.now() - b.from)))
  }
  const acts = useRef({ press, lift, play, leave, strum, quiet, letGo, pads, songChord, solo })
  acts.current = { press, lift, play, leave, strum, quiet, letGo, pads, songChord, solo }

  useLayoutEffect(() => {
    const down = new Map<string, () => void>()
    const typing = (el: HTMLElement | null): boolean => !!el && ((el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') || ['TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)
    const onDown = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(el)) return
      const a = acts.current
      const key = e.key.toLowerCase()
      const code = e.code || key
      if (down.has(code)) return
      if (key === 'arrowdown' || key === 'arrowup') {
        if (el?.closest?.('[role=slider],input,[role=radio]')) return
        a.strum(key === 'arrowdown' ? 'D' : 'U', shapeRef.current ?? [0, 0, 0, 0, 0, 0], 0, e.shiftKey ? 1.15 : 1)
        down.set(code, () => {})
      } else if (e.key === ' ') {
        if (el?.closest?.('button,a,[role=button]')) return
        // The flat of the hand on the strings.
        a.letGo()
      } else if (SOLO.includes(key)) {
        a.play(`type:${code}`, a.solo[SOLO.indexOf(key)], e.shiftKey ? 0.95 : 0.72)
        down.set(code, () => acts.current.leave(`type:${code}`))
      } else if (/^[0-9]$/.test(key)) {
        const id = key === '0' ? 'song' : a.pads[Number(key) - 1]?.number
        if (!id) return
        a.press(id, id === 'song' ? a.songChord : a.pads[Number(key) - 1].chord)
        down.set(code, () => acts.current.lift(id))
      } else return
      e.preventDefault()
    }
    const onUp = (e: KeyboardEvent): void => {
      const code = e.code || e.key.toLowerCase()
      down.get(code)?.()
      down.delete(code)
    }
    const away = (): void => { down.forEach((up) => up()); down.clear() }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', away)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', away)
    }
  }, [])
  const { playNotes } = midi
  useEffect(() => playNotes((e, velocity) => {
    const a = acts.current
    if (e.type === 'noteon') a.play(`midi:${e.number}`, e.number, velocity)
    else if (e.type === 'noteoff') a.leave(`midi:${e.number}`)
    else if (e.type === 'bend') busy.current.forEach((b) => engine.bendGuitar(b.string, e.value * 2))
    else if (e.type === 'cc' && e.number === 64) {
      sustain.current = e.value >= 64
      if (!sustain.current) for (const s of OPEN.keys()) if (![...busy.current.values()].some((b) => b.string === s)) hush(s)
    }
  }), [playNotes, engine])
  const plugged = midi.devices.filter((d) => d.connected)
  useEffect(() => { for (const id of [...busy.current.keys()]) if (id.startsWith('midi:')) acts.current.leave(id) }, [plugged.length])

  /* ---------- the page ---------- */

  const names = flatKey(tonic) ? FLATS : SHARPS
  const fingers = useMemo(() => (shape ?? []).flatMap((f, string) => (f === null ? [] : [{ string, fret: capo + f, name: names[mod12(OPEN[string] + capo + f)] }])), [shape, capo, names])
  const guide = useMemo(() => (kept.guide ? OPEN.flatMap((open, string) => Array.from({ length: TOP_FRET + 1 - capo }, (_, i) => capo + i).flatMap((fret) => {
    const step = mod12(open + fret - tonic)
    return SAFE.includes(step) ? [{ string, fret, root: step === 0 }] : []
  })) : []), [kept.guide, capo, tonic])
  const choose = (id: GuitarId): void => {
    if (id === setup.guitar) return
    letGo()
    const s = SOUNDS.find((x) => x.setup.guitar === id)!
    keep({ sound: s.id, setup: structuredClone(s.setup) })
  }
  const easy = easyCapo(tonic)
  const electric = setup.guitar === 'electric'
  const connect = (): void => { if (settings) void update({ hardware: { ...settings.hardware, midiEnabled: true } }) }
  return (
    <div className="ks gs">
      <header>
        <h1>Guitar Studio</h1>
        <div className="ks-scenes" role="radiogroup" aria-label="Guitar">
          {GUITARS.map((g) => <button key={g.id} type="button" role="radio" aria-checked={setup.guitar === g.id} onClick={() => choose(g.id)}>{g.name}</button>)}
        </div>
        {midi.status === 'off' ? <button type="button" className="mus-toggle" onClick={connect}><BandIcon name="plug" size={18} />Connect a keyboard</button>
          : <span className="ks-midi" role="status" data-on={plugged.length > 0}><BandIcon name="plug" size={18} />{plugged.length ? plugged.map((d) => d.name).join(', ') : midi.status === 'starting' ? 'Looking…' : midi.status === 'ready' ? 'Plug in your keyboard' : 'Keyboards are not available here'}</span>}
        <button type="button" className="mus-toggle ks-mixer" title="Mixer" onClick={() => onNavigate('mixer')}><Icon name="sliders" size={17} />Mixer</button>
      </header>

      <section className="ks-stage gs-stage" aria-label="Guitar">
        <Guitar ref={picture} guitar={setup.guitar} tint={sound.tint} setup={setup} capo={capo} fingers={fingers} guide={guide} onKnob={turn} onPick={pick}
          onPress={(s, f, v) => sounds(s, f, v)}
          onSlide={(s, f) => { engine.slideGuitar(s, OPEN[s] + f); picture.current?.pluck(s, f, 0.35, false) }}
          onBend={(s, by) => engine.bendGuitar(s, by)}
          onLift={(s, f, ms) => { engine.bendGuitar(s, 0); if (f > capo) hush(s, Math.max(60, SHORT - ms)) }} />
        <div className="ks-title">
          <small>{ready === 'loading' ? 'Tuning up…' : ready === 'missing' ? 'This guitar could not be opened' : playing ? state.songTitle || 'Playing with the band' : 'You are playing'}</small>
          <h2 aria-live="off">{(shape && last.current?.symbol) || sound.name}</h2>
        </div>
        <div className="ks-tools">
          <div className="gs-capo-set" role="group" aria-label="Capo" title="Capo: clamps the neck, so any key is played with easy chords">
            <button type="button" aria-label="Capo lower" disabled={capo === 0} onClick={() => setCapo(capo - 1)}><Icon name="minus" size={17} /></button>
            <span>{capo ? `Capo ${capo}` : 'No capo'}</span>
            <button type="button" aria-label="Capo higher" disabled={capo === MOST_CAPO} onClick={() => setCapo(capo + 1)}><Icon name="plus" size={17} /></button>
          </div>
          {easy !== capo && <button type="button" className="gs-easy" title={`The chords of ${KEYS[tonic].name} are easiest with ${easy ? `the capo on fret ${easy}` : 'no capo'}`} onClick={() => setCapo(easy)}>Easy: {easy || 'none'}</button>}
          <button type="button" className="ks-pedal" aria-pressed={kept.guide} title="Shows the notes that always fit, for a solo (letters A to L play them)" onClick={() => keep({ guide: !kept.guide })}>Safe notes</button>
        </div>
        <div className="gs-sounds" role="radiogroup" aria-label="Sound">
          {SOUNDS.filter((s) => s.setup.guitar === setup.guitar).map((s) => <button key={s.id} type="button" role="radio" aria-checked={s.id === kept.sound} style={{ '--c': s.tint } as CSSProperties} onClick={() => keep({ sound: s.id, setup: structuredClone(s.setup) })}><i />{s.name}</button>)}
        </div>
      </section>

      <section className="mus-panel ks-chords" aria-label="One-finger chords">
        <div className="ks-key">
          <label title="The key you are playing in"><small>Key</small>
            <select aria-label="Key" value={tonic} onChange={(e) => setKey(Number(e.target.value))}>{KEYS.map((k) => <option key={k.tonic} value={k.tonic}>{k.name}</option>)}</select></label>
          {songKey !== null && songKey !== tonic && <button type="button" className="ks-match" onClick={() => setKey(null)}>Song: {KEYS[songKey].name}</button>}
          <button type="button" className="ks-ring" aria-pressed={kept.ring} title="A chord goes on until you tap the next one" onClick={() => { letGo(); keep({ ring: !kept.ring }) }}><Icon name="repeat" size={16} />Hold</button>
        </div>
        <div className="ks-pads" role="group" aria-label="Chords">
          {songChord && <Pad id="song" number="Follow" symbol={songChord.symbol} on={held === 'song'} now={false} song title="The chords change with the song (key 0)" onPress={() => press('song', songChord)} onLift={() => lift('song')} />}
          {pads.map((p) => {
            const is = playing && sameChord(songChord ?? p.chord, p.chord) && songChord !== null
            return <Pad key={p.number} id={p.number} number={p.number} symbol={p.chord.symbol} on={held === p.number} now={is} title={is ? 'The song is on this chord' : `Play ${p.chord.symbol}`} onPress={() => press(p.number, p.chord)} onLift={() => lift(p.number)} />
          })}
        </div>
      </section>

      <div className="gs-floor">
        <section className="gs-board" aria-label="Pedals">
          {!electric && <Box name="Tone" color="#d9b98a"><Knob small value={setup.tone} label="Tone" title="Warm or bright: drag up or down" onChange={(tone) => turn({ tone })} /></Box>}
          {PEDALS.filter((p) => electric || p.id !== 'drive').map((p) => {
            const at = setup.pedals[p.id]
            return <Box key={p.id} name={p.name} color={p.color} on={at.on} onStep={() => pedal(p.id, { on: !at.on })}><Knob small value={at.amount} label={`${p.name} amount`} title={`${p.name}: drag up or down`} onChange={(amount) => pedal(p.id, { amount })} /></Box>
          })}
          <Box name="Swell" color="#ff8fb4" on={setup.swell} title="Every note fades in" onStep={() => turn({ swell: !setup.swell })}><span className="gs-fade" /></Box>
          <Box name="Volume" color="#e8e2d8"><Knob small value={kept.level / 1.5} label="My loudness" title="How loud you are beside the band" onChange={(v) => keep({ level: v * 1.5 })} /></Box>
        </section>
        <section className="gs-rhythms" role="radiogroup" aria-label="Strumming">
          {RHYTHMS.map((r) => <button key={r.id} type="button" role="radio" aria-checked={rhythm === r.id} title={r.id === 'free' ? 'You strum: swipe across the strings, or press ↓ and ↑' : `Tap a chord and Levora strums it: ${r.name}`} onClick={() => setRhythm(r.id)}><Strokes id={r.id} /><span>{r.name}</span></button>)}
        </section>
      </div>
    </div>
  )
}

/** One pedal on the floor: a light, a knob and a switch for the foot. */
export function Box({ name, color, on, title, onStep, children }: { name: string; color: string; on?: boolean; title?: string; onStep?(): void; children: React.ReactNode }) {
  return (
    <div className="gs-box" data-on={on ?? true} data-plain={!onStep} style={{ '--c': color } as CSSProperties}>
      {onStep && <i className="gs-lamp" />}
      {children}
      {onStep ? <button type="button" role="switch" aria-checked={on} aria-label={name} title={title ?? `${name}: press to turn ${on ? 'off' : 'on'}`} onClick={onStep}><b />{name}</button> : <strong>{name}</strong>}
    </div>
  )
}
/** A rhythm as arrows: long for strong strokes, dots for single strings, crosses for scratches. */
function Strokes({ id }: { id: RhythmId }) {
  const signs = [...(RHYTHMS.find((r) => r.id === id)!.beats.slice(0, 2).join(''))]
  if (!signs.length) return <svg viewBox="0 0 64 24" aria-hidden="true"><path d="M14 19c8 0 9-14 18-14s10 14 18 14" /></svg>
  return (
    <svg viewBox="0 0 64 24" aria-hidden="true">
      {signs.map((s, i) => {
        const x = 4 + i * 8
        if (s === '.') return <path key={i} className="rest" d={`M${x} 12h.01`} />
        if (s === 'D' || s === 'd' || s === 'M') return <path key={i} d={s === 'd' ? `M${x} 7v10m-2-2.5 2 2.500 2-2.500` : `M${x} 3v18m-2.500-3 2.500 3 2.500-3`} />
        if (s === 'U' || s === 'u') return <path key={i} d={s === 'u' ? `M${x} 17V7m-2 2.500L${x} 7l2 2.500` : `M${x} 21V3m-2.500 3L${x} 3l2.500 3`} />
        if (s === 'X' || s === 'x') return <path key={i} d={`M${x - 2} 10l4 4m0-4-4 4`} />
        return <circle key={i} cx={x} cy={{ B: 19, A: 16, P: 12 }[s] ?? 12 - (3 - Number(s)) * 4} r="2" />
      })}
    </svg>
  )
}
