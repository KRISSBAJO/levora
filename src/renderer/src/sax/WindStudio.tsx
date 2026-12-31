import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { detectKey } from '@shared/band/coordination'
import { KEYS, flatKey, majorHome } from '@shared/band/handKeys'
import { FEELS, freshPanel, onChord, phrase, readPanel, saxOf, under, zones, type Effect, type EffectId, type FeelId, type PhraseId, type SaxPanel, type SaxSetup, type SaxSound, type WindId } from '@shared/band/sax'
import { isCompound } from '@shared/groove'
import type { WindName } from '../audio/engine'
import { SaxHand } from '../audio/saxHand'
import { useLiveState, usePerformance } from '../audio/PerformanceContext'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { Loader } from '../components/Loader'
import { Box } from '../guitar/GuitarStudio'
import { useHardware } from '../hardware/HardwareContext'
import { Knob } from '../keys/controls'
import { beatMs, beatsPerBar } from '../live/stageLogic'
import type { RouteId } from '../navigation'
import { useSettings } from '../settings/SettingsContext'
import { Sax, type SaxHandle, type WindLook } from './Sax'
import '../band/musicians.css'
import '../keys/keysStudio.css'
import '../guitar/guitarStudio.css'
import './saxStudio.css'

const LETTERS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';']
const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']

/** One of the studios with a horn: what it plays, and how it looks. */
export interface WindKit {
  title: string
  who: WindName
  /** Where this computer remembers it. */
  store: string
  /** The choice in the header, by name. */
  choice: string
  horns: { id: WindId; name: string }[]
  sounds: SaxSound[]
  phrases: readonly { id: PhraseId; name: string }[]
  effects: readonly Effect[]
  icon: 'sax' | 'trumpet'
  one: string
  many: string
  look: WindLook
  dress?(setup: SaxSetup): string
}
export function WindStudio({ kit, onNavigate }: { kit: WindKit; onNavigate(id: RouteId): void }) {
  const perf = usePerformance()
  return perf ? <Room kit={kit} perf={perf} onNavigate={onNavigate} /> : <Loader what={kit.title} />
}
function readKept({ store, sounds }: WindKit): SaxPanel {
  try { return readPanel(JSON.parse(localStorage.getItem(store) ?? 'null'), sounds) } catch { return freshPanel(sounds) }
}

function Room({ kit, perf, onNavigate }: { kit: WindKit; perf: NonNullable<ReturnType<typeof usePerformance>>; onNavigate(id: RouteId): void }) {
  const { engine, controller } = perf
  const { settings, update } = useSettings()
  const state = useLiveState(controller)
  const midi = useHardware()
  const [kept, setKept] = useState(() => readKept(kit))
  const keep = (patch: Partial<SaxPanel>): void => setKept((k) => ({ ...k, ...patch }))
  const turn = (patch: Partial<SaxSetup>): void => setKept((k) => ({ ...k, setup: { ...k.setup, ...patch } }))
  const effect = (id: EffectId, patch: { on?: boolean; amount?: number }): void => setKept((k) => ({ ...k, setup: { ...k.setup, effects: { ...k.setup.effects, [id]: { ...k.setup.effects[id], ...patch } } } }))
  useEffect(() => {
    const save = (): void => localStorage.setItem(kit.store, JSON.stringify(kept))
    const t = window.setTimeout(save, 250)
    return () => { window.clearTimeout(t); save() }
  }, [kept, kit.store])
  const { setup, feel } = kept
  const { who, sounds } = kit
  const sound = sounds.find((s) => s.id === kept.sound)!
  const picture = useRef<SaxHandle>(null)

  /* ---------- the instrument ---------- */

  const [ready, setReady] = useState<'loading' | 'missing' | null>(null)
  useEffect(() => {
    let here = true
    const t = window.setTimeout(() => setReady('loading'), 150)
    void engine.prepareSax(setup.sax).then((ok) => {
      window.clearTimeout(t)
      if (here) setReady(ok ? null : 'missing')
    }).catch(() => { window.clearTimeout(t); if (here) setReady('missing') })
    return () => { here = false; window.clearTimeout(t) }
  }, [engine, setup.sax])
  useLayoutEffect(() => engine.setSax({ setup }, who), [engine, who, setup])
  useEffect(() => engine.setSax({ level: kept.level }, who), [engine, who, kept.level])
  const echo = (beatMs(state) * (isCompound(state.timeSignature) ? 2 : 0.75)) / 1000
  useEffect(() => engine.setSax({ echo }, who), [engine, who, echo])

  const heard = useMemo(() => detectKey(state.sections.flatMap((_, i) => controller.band.chordsFor(state, i).flat())),
    [controller, state.songTitle, state.sections, settings?.band, perf.stageBand, state.director?.shift])
  const songKey = heard ? majorHome(heard) : null
  const tonic = kept.tonic ?? songKey ?? 7
  const playing = state.transport === 'playing'
  const names = flatKey(tonic) ? FLATS : SHARPS
  const [note, setNote] = useState<number | null>(null)
  const now = useRef({ ...kept, tonic })
  now.current = { ...kept, tonic }

  const timers = useRef(new Set<number>())
  const later = (ms: number, act: () => void): void => {
    const t = window.setTimeout(() => { timers.current.delete(t); act() }, ms)
    timers.current.add(t)
  }
  /** The latest note to be shown; an older one's end does not hide it. */
  const shown = useRef(0)
  const show = (midi: number | null, force: number, after = 0): void => {
    const id = midi === null ? shown.current : ++shown.current
    const go = (): void => {
      if (midi === null && id !== shown.current) return
      if (midi === null) picture.current?.rest()
      else picture.current?.blow(midi, force)
      setNote(midi)
    }
    if (after > 12) later(after, go)
    else go()
  }
  const others = (m: number): number[] => {
    const { setup, tonic } = now.current
    return setup.players > 1 ? under(setup.sax, controller.band.chordNow(controller.getState()), tonic, m, setup.players - 1) : []
  }

  /* ---------- Levora's turn ---------- */

  const [turnOf, setTurnOf] = useState<{ id: PhraseId | null; solo: boolean }>({ id: null, solo: false })
  const hand = useMemo(() => new SaxHand(() => engine.now(), (s, delay, seconds) => {
    const { sax } = now.current.setup
    const m = s.strong ? onChord(sax, controller.band.chordNow(controller.getState()), s.midi) : s.midi
    engine.playSax({ midi: m, under: others(m), velocity: s.velocity, delay, seconds, slur: s.slur, how: s.how }, who)
    show(m, s.velocity, delay * 1000)
    show(null, 0, (delay + seconds) * 1000)
  }, () => ({ sax: now.current.setup.sax, tonic: now.current.tonic, feel: now.current.feel }), () => {
    const s = controller.getSnapshot()
    return { length: beatMs(s) / 1000, perBar: beatsPerBar(s.timeSignature), compound: isCompound(s.timeSignature) }
  }, (id, solo) => setTurnOf({ id, solo })), [engine, who, controller])
  useEffect(() => {
    const off = controller.onClock((b) => hand.bandBeat(b))
    return () => { off(); hand.dispose() }
  }, [controller, hand])

  /* ---------- by hand ---------- */

  /** Notes held down, oldest first. The last one sounds: a horn has one voice. */
  const held = useRef<{ id: string; midi: number; force: number }[]>([])
  const breath = useRef(0.6)
  const blow = (m: number, force: number, slur: boolean): void => {
    hand.stop()
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current.clear()
    breath.current = force
    engine.playSax({ midi: m, under: others(m), velocity: force, slur }, who)
    show(m, force)
  }
  const press = (id: string, m: number, force: number): void => {
    const joined = held.current.length > 0
    held.current = [...held.current.filter((h) => h.id !== id), { id, midi: m, force }]
    blow(m, force, joined)
  }
  const leave = (id: string): void => {
    const was = held.current.at(-1)
    held.current = held.current.filter((h) => h.id !== id)
    if (was?.id !== id) return
    const back = held.current.at(-1)
    if (back) return blow(back.midi, breath.current, true)
    engine.restSax(0, false, who)
    show(null, 0)
  }
  const shape = (force: number): void => {
    breath.current = force
    engine.shapeSax({ breath: force }, who)
    picture.current?.breath(force)
  }
  const quiet = useCallback((): void => {
    hand.stop()
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current.clear()
    held.current = []
    engine.restSax(0, false, who)
    picture.current?.rest()
    setNote(null)
  }, [engine, who, hand])
  const ask = (id: PhraseId): void => { quiet(); hand.ask(id) }
  const solo = (on: boolean): void => { quiet(); if (on) hand.improvise(true) }
  // Stop and Panic silence everything, so nothing here goes on by itself.
  useLayoutEffect(() => {
    const off = engine.onKeyNote((n) => { if (!n) quiet() })
    return () => { off(); quiet() }
  }, [engine, quiet])

  const list = useMemo(() => zones(setup.sax, tonic, kept.safe), [setup.sax, tonic, kept.safe])
  /** Ten notes that fit, from the key's own note low on the horn. */
  const typed = useMemo(() => {
    const all = zones(setup.sax, tonic, true)
    const from = Math.max(0, all.findIndex((z) => z.root))
    return Array.from({ length: LETTERS.length }, (_, i) => all[Math.min(all.length - 1, from + i)].midi)
  }, [setup.sax, tonic])
  const fold = (m: number): number => {
    const { lo, hi } = saxOf(setup.sax)
    let n = m
    while (n < lo) n += 12
    while (n > hi) n -= 12
    return n
  }
  const acts = useRef({ press, leave, shape, quiet, ask, solo, typed, fold, isSolo: false })
  acts.current = { press, leave, shape, quiet, ask, solo, typed, fold, isSolo: turnOf.solo }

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
      if (key === 'arrowup' || key === 'arrowdown') {
        if (!held.current.length || el?.closest?.('[role=slider],input,[role=radio]')) return
        // While a note is held: more breath, or less.
        a.shape(key === 'arrowup' ? 0.95 : 0.3)
        down.set(code, () => { if (held.current.length) acts.current.shape(0.62) })
      } else if (e.key === ' ') {
        if (el?.closest?.('button,a,[role=button]')) return
        a.quiet()
      } else if (LETTERS.includes(key)) {
        a.press(`type:${code}`, a.typed[LETTERS.indexOf(key)], e.shiftKey ? 0.9 : 0.62)
        down.set(code, () => acts.current.leave(`type:${code}`))
      } else if (key === '0') a.solo(!a.isSolo)
      else if (/^[1-8]$/.test(key)) a.ask(kit.phrases[Number(key) - 1].id)
      else return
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
  }, [kit])
  const { playNotes } = midi
  useEffect(() => playNotes((e, velocity) => {
    const a = acts.current
    if (e.type === 'noteon') a.press(`midi:${e.number}`, a.fold(e.number), Math.max(0.15, velocity))
    else if (e.type === 'noteoff') a.leave(`midi:${e.number}`)
    else if (e.type === 'bend') engine.shapeSax({ bend: e.value * 2 }, who)
    // A breath controller, or the expression pedal, is the player's own breath.
    else if (e.type === 'cc' && (e.number === 2 || e.number === 11)) a.shape(e.value / 127)
    else if (e.type === 'cc' && e.number === 1) engine.shapeSax({ vibrato: e.value / 127 }, who)
  }), [playNotes, engine, who])
  const plugged = midi.devices.filter((d) => d.connected)
  useEffect(() => { for (const h of [...held.current]) if (h.id.startsWith('midi:')) acts.current.leave(h.id) }, [plugged.length])

  /* ---------- the page ---------- */

  const wear = (id: string): void => {
    const s = sounds.find((x) => x.id === id)!
    if (s.setup.sax !== setup.sax) quiet()
    keep({ sound: s.id, setup: structuredClone(s.setup), feel: s.feel })
  }
  const choose = (id: WindId): void => { if (id !== setup.sax) wear(sounds.find((x) => x.setup.sax === id)!.id) }
  const connect = (): void => { if (settings) void update({ hardware: { ...settings.hardware, midiEnabled: true } }) }
  const levora = turnOf.solo || turnOf.id !== null
  return (
    <div className="ks gs ss">
      <header>
        <h1>{kit.title}</h1>
        <div className="ks-scenes" role="radiogroup" aria-label={kit.choice}>
          {kit.horns.map((s) => <button key={s.id} type="button" role="radio" aria-checked={setup.sax === s.id} onClick={() => choose(s.id)}>{s.name}</button>)}
        </div>
        {midi.status === 'off' ? <button type="button" className="mus-toggle" onClick={connect}><BandIcon name="plug" size={18} />Connect a keyboard</button>
          : <span className="ks-midi" role="status" data-on={plugged.length > 0}><BandIcon name="plug" size={18} />{plugged.length ? plugged.map((d) => d.name).join(', ') : midi.status === 'starting' ? 'Looking…' : midi.status === 'ready' ? 'Plug in your keyboard' : 'Keyboards are not available here'}</span>}
        <button type="button" className="mus-toggle ks-mixer" title="Mixer" onClick={() => onNavigate('mixer')}><Icon name="sliders" size={17} />Mixer</button>
      </header>

      <section className="ks-stage gs-stage ss-stage" aria-label={kit.look.name} style={{ '--c': sound.tint } as CSSProperties}>
        <Sax ref={picture} look={kit.look} sax={setup.sax} dress={kit.dress?.(setup)} tint={sound.tint} zones={list}
          onPress={(m, force) => press('touch', m, force)}
          onSlide={(m) => { held.current = held.current.map((h) => (h.id === 'touch' ? { ...h, midi: m } : h)); blow(m, breath.current, true) }}
          onBreath={shape} onLift={() => leave('touch')}
          onBell={() => choose(kit.horns[(kit.horns.findIndex((h) => h.id === setup.sax) + 1) % kit.horns.length].id)} />
        <div className="ks-title">
          <small>{ready === 'loading' ? 'Warming up…' : ready === 'missing' ? `This ${kit.one} could not be opened` : levora ? 'Levora is playing' : playing ? state.songTitle || 'Playing with the band' : 'You are playing'}</small>
          <h2 aria-live="off">{note === null ? sound.name : names[note % 12]}</h2>
        </div>
        <div className="ks-tools">
          <button type="button" className="ks-pedal" aria-pressed={kept.safe} title="Only notes that fit your key are along the horn (letters A to L play them). Off: every note" onClick={() => { quiet(); keep({ safe: !kept.safe }) }}>Safe notes</button>
        </div>
        <div className="gs-sounds" role="radiogroup" aria-label="Sound">
          {sounds.filter((s) => s.setup.sax === setup.sax).map((s) => <button key={s.id} type="button" role="radio" aria-checked={s.id === kept.sound} style={{ '--c': s.tint } as CSSProperties} onClick={() => wear(s.id)}><i />{s.name}</button>)}
        </div>
      </section>

      <section className="mus-panel ks-chords" aria-label="Levora plays">
        <div className="ks-key">
          <label title="The key you are playing in"><small>Key</small>
            <select aria-label="Key" value={tonic} onChange={(e) => { quiet(); keep({ tonic: Number(e.target.value) }) }}>{KEYS.map((k) => <option key={k.tonic} value={k.tonic}>{k.name}</option>)}</select></label>
          {songKey !== null && songKey !== tonic && <button type="button" className="ks-match" onClick={() => { quiet(); keep({ tonic: null }) }}>Song: {KEYS[songKey].name}</button>}
          <button type="button" className="ks-ring ss-solo" aria-pressed={turnOf.solo} title="Levora plays a solo that follows the song, until you stop it (key 0)" onClick={() => solo(!turnOf.solo)}><Icon name={turnOf.solo ? 'stop' : 'play'} size={16} />Solo</button>
        </div>
        <div className="ks-pads ss-phrases" role="group" aria-label="Phrases">
          {kit.phrases.map((p, i) => <button key={p.id} type="button" aria-pressed={turnOf.id === p.id} title={`Levora plays this in ${KEYS[tonic].name}, in time (key ${i + 1})`} onClick={() => ask(p.id)}><Contour id={p.id} feel={feel} /><span>{p.name}</span></button>)}
        </div>
      </section>

      <div className="gs-floor">
        <section className="gs-board" aria-label="Sound controls">
          <Box name="Tone" color="#d9b98a"><Knob small value={setup.tone} label="Tone" title="Warm or bright: drag up or down" onChange={(tone) => turn({ tone })} /></Box>
          {kit.effects.map((e) => {
            const at = setup.effects[e.id]
            return <Box key={e.id} name={e.name} color={e.color} on={at.on} onStep={() => effect(e.id, { on: !at.on })}><Knob small value={at.amount} label={`${e.name} amount`} title={`${e.name}: drag up or down`} onChange={(amount) => effect(e.id, { amount })} /></Box>
          })}
          <Box name="Volume" color="#e8e2d8"><Knob small value={kept.level / 1.5} label="My loudness" title="How loud you are beside the band" onChange={(v) => keep({ level: v * 1.5 })} /></Box>
          <div className="ss-players" role="radiogroup" aria-label="Players" title={`More ${kit.many} join in harmony`}>
            {([1, 2, 3] as const).map((n) => <button key={n} type="button" role="radio" aria-checked={setup.players === n} aria-label={n === 1 ? `One ${kit.one}` : `${n} ${kit.many} in harmony`} onClick={() => turn({ players: n })}>{Array.from({ length: n }, (_, i) => <BandIcon key={i} name={kit.icon} size={20} />)}</button>)}
          </div>
        </section>
        <section className="gs-rhythms ss-feels" role="radiogroup" aria-label="Style">
          {FEELS.map((f) => <button key={f.id} type="button" role="radio" aria-checked={feel === f.id} title={`Levora's phrases in this style: ${f.name}`} onClick={() => keep({ feel: f.id })}><Contour id={OWN[f.id]} feel={f.id} /><span>{f.name}</span></button>)}
        </section>
      </div>
    </div>
  )
}

/** The phrase each style is known by. */
const OWN: Record<FeelId, PhraseId> = { worship: 'answer', smooth: 'fall', gospel: 'rise', highlife: 'riff', praise: 'shout' }
/** A phrase as it looks on the air: long bars held, short ones tapped, higher is higher. */
function Contour({ id, feel }: { id: PhraseId; feel: FeelId }) {
  const { steps, beats } = useMemo(() => phrase(id, feel, { sax: 'alto', tonic: 0, turn: 0 }), [id, feel])
  const lo = Math.min(...steps.map((s) => s.midi)), hi = Math.max(...steps.map((s) => s.midi))
  const y = (m: number): number => (hi === lo ? 13 : 21 - ((m - lo) / (hi - lo)) * 16)
  return (
    <svg viewBox="0 0 84 26" aria-hidden="true">
      {steps.map((s, i) => <path key={i} d={`M${4 + (s.at / beats) * 76} ${y(s.midi)}h${Math.max(0.1, (s.len / beats) * 76 - 4)}`} strokeWidth={2.4 + s.velocity * 2.4} />)}
    </svg>
  )
}
