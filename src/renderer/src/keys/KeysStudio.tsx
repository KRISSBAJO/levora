import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { detectKey } from '@shared/band/coordination'
import { KEYS, LiveKeys, TYPING, chordPads, flatKey, hands, holds, majorHome, nameChord, sameChord } from '@shared/band/handKeys'
import { READY } from '@shared/band/handLibrary'
import { SCENES, bankFor, bringUpToDate, freshPanel, freshScene, hasOwn, layerLevels, ownScenes, readPanel, soundsFor, withBank, type HandPanel, type HandScene, type SceneId } from '@shared/band/handPanel'
import { isCompound } from '@shared/groove'
import type { PackSound } from '@shared/packs/pack'
import type { Chord } from '@shared/band/harmony'
import { HandPlayer } from '../audio/handPlayer'
import { PLAIN_LAYER } from '../audio/handRig'
import { beatMs, beatsPerBar } from '../live/stageLogic'
import { useLiveState, usePerformance } from '../audio/PerformanceContext'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { bridge } from '../bridge'
import { useHardware } from '../hardware/HardwareContext'
import type { RouteId } from '../navigation'
import { PlayOnPhone } from '../remote/PlayOnPhone'
import { keysFromPhones, tellPhones } from '../remote/playing'
import { useSettings } from '../settings/SettingsContext'
import { Knob, Wheel } from './controls'
import { ART, LayerDesk, soundName } from './LayerDesk'
import { Cover, SoundShelf } from './SoundShelf'
import { KEYS_STORE as STORE } from './store'
import { Piano, type PianoHandle, type Who } from './Piano'
import '../band/musicians.css'
import './keysStudio.css'

function readKept(): HandPanel {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? '{}')
    return bringUpToDate(readPanel(saved), saved, READY.map((r) => r.scene))
  } catch {
    return freshPanel()
  }
}
const SCENE_KEYS = ['c', 'v', 'b', 'n']

export function KeysStudio({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const perf = usePerformance()
  return perf ? <Room perf={perf} onNavigate={onNavigate} /> : <p className="p-8">Opening Keys Studio…</p>
}

function Room({ perf, onNavigate }: { perf: NonNullable<ReturnType<typeof usePerformance>>; onNavigate(id: RouteId): void }) {
  const { engine, controller } = perf
  const { settings, update } = useSettings()
  const state = useLiveState(controller)
  const midi = useHardware()
  const [kept, setKept] = useState(readKept)
  const change = (edit: (k: HandPanel) => HandPanel): void => setKept(edit)
  const keep = (patch: Partial<HandPanel>): void => change((k) => ({ ...k, ...patch }))
  // Saved once a fader or the knob comes to rest, not at every step of the way.
  const unsaved = useRef<HandPanel | null>(null)
  useEffect(() => {
    unsaved.current = kept
    const save = (): void => {
      if (unsaved.current) localStorage.setItem(STORE, JSON.stringify(unsaved.current))
      unsaved.current = null
    }
    const t = window.setTimeout(save, 250)
    return () => window.clearTimeout(t)
  }, [kept])
  useEffect(() => () => { if (unsaved.current) localStorage.setItem(STORE, JSON.stringify(unsaved.current)) }, [])
  // A song can have scenes of its own; otherwise the usual ones are in use.
  const song = state.songTitle
  const own = hasOwn(kept, song)
  const bank = bankFor(kept, song)
  const scene = bank.scenes[bank.scene]
  const songNow = useRef(song)
  songNow.current = song
  /** Changes are kept in the scene they were made in. */
  const inScene = (patch: Partial<HandScene>): void => change((k) => withBank(k, songNow.current, (b) => ({ scenes: { ...b.scenes, [b.scene]: { ...b.scenes[b.scene], ...patch } } })))
  const toScene = (id: SceneId): void => change((k) => withBank(k, songNow.current, () => ({ scene: id })))
  /** Counts whole sounds loaded, so notes still held keep the one they began with. */
  const [loads, setLoads] = useState(0)
  const [undo, setUndo] = useState<{ scene: HandScene; at: string } | null>(null)
  const place = `${own ? song : ''}|${bank.scene}`
  const load = (next: HandScene, back = false): void => {
    setUndo(back ? null : { scene, at: place })
    setLoads((n) => n + 1)
    change((k) => withBank(k, songNow.current, (b) => ({ scenes: { ...b.scenes, [b.scene]: next } })))
  }
  const sceneKey = `${place}|${loads}`
  const [shelf, setShelf] = useState(false)
  /** Sounds from packs added in the Marketplace. */
  const [packed, setPacked] = useState<PackSound[]>([])
  useEffect(() => {
    let here = true
    void bridge.listPacks().then((all) => { if (here) setPacked(all.flatMap((r) => (r.state === 'added' ? r.pack.sounds : []))) }).catch(() => undefined)
    return () => { here = false }
  }, [])
  const levels = layerLevels(scene)
  const [bend, setBend] = useState(0)
  const [mod, setMod] = useState(0)
  const [home, setHome] = useState(60)
  const [pedal, setPedal] = useState(false)
  const [name, setName] = useState('')
  const piano = useRef<PianoHandle>(null)

  /* ---------- the instrument ---------- */

  const now = useRef({ scene, split: kept.split, ring: kept.ring, key: sceneKey })
  now.current = { scene, split: kept.split, ring: kept.ring, key: sceneKey }
  const player = useMemo(() => new HandPlayer(engine, () => {
    const s = controller.getSnapshot()
    return { length: beatMs(s) / 1000, perBar: beatsPerBar(s.timeSignature), compound: isCompound(s.timeSignature) }
  }), [engine, controller])
  useEffect(() => {
    const off = controller.onClock((b) => player.bandBeat(b))
    return () => { off(); player.dispose() }
  }, [controller, player])
  const live = useMemo(() => new LiveKeys((m, velocity, delay, hand) => {
    const { scene, split, key } = now.current
    player.begin()
    const voices = soundsFor(scene, split, m, hand).map((v) => {
      const { pattern } = scene.layers[v.layer]!
      return pattern === 'hold' ? engine.playHand(v.sound, v.midi, velocity, delay, v.layer, key) : player.add(v.layer, key, v.sound, pattern, v.midi, velocity, delay)
    })
    return { release: (delay) => voices.forEach((v) => v.release(delay)) }
  }), [engine, player])
  const lead = scene.layers.find((l) => l)?.sound ?? 'piano'

  useEffect(() => { void engine.prepareHand() }, [engine])
  useEffect(() => engine.setHandLevel(kept.level), [engine, kept.level])
  // Before the keys can be pressed again, so a new sound is never heard through the old one's settings.
  useLayoutEffect(() => engine.setHandLayers(scene.layers.map((l, i) => (l ? { level: levels[i], space: l.space, echo: l.echo, width: l.width, warmth: l.warmth, move: l.move } : PLAIN_LAYER)), sceneKey), [engine, scene, sceneKey])
  // The concert grand is large, so it is fetched when a layer first uses it.
  const [grand, setGrand] = useState<'loading' | 'missing' | null>(null)
  const wantsGrand = scene.layers.some((l) => l?.sound === 'concert')
  useEffect(() => {
    if (!wantsGrand) return
    let here = true
    const t = window.setTimeout(() => setGrand('loading'), 120)
    void engine.prepareConcert().then((ok) => {
      window.clearTimeout(t)
      if (here) setGrand(ok ? null : 'missing')
    })
    return () => { here = false; window.clearTimeout(t) }
  }, [engine, wantsGrand])
  const timed = scene.layers.some((l) => l && (l.pattern !== 'hold' || l.move !== 'still'))
  useEffect(() => player.need(timed), [player, timed])
  // Echoes fall on the dotted eighth, or two eighths where the bar goes in threes.
  const echo = isCompound(state.timeSignature) ? (beatMs(state) * 2) / 1000 : (beatMs(state) * 0.75) / 1000
  useEffect(() => engine.setHandEcho(echo), [engine, echo])
  useEffect(() => engine.setHandKnob(scene.knob), [engine, scene.knob])
  useEffect(() => engine.setHandBend(bend * 2), [engine, bend])
  useEffect(() => engine.setHandMod(mod), [engine, mod])
  // The wheels belong to this visit.
  useEffect(() => () => { engine.setHandBend(0); engine.setHandMod(0); engine.setHandPedal(1) }, [engine])
  const used = scene.layers.filter((l) => l).length
  useEffect(() => { live.most = Math.min(40, Math.floor(96 / Math.max(1, used))) }, [live, used])

  /* ---------- one-finger chords ---------- */

  const heard = useMemo(() => {
    const chords = state.sections.flatMap((_, i) => controller.band.chordsFor(state, i).flat())
    return detectKey(chords)
    // The band's own transposing is not part of the state, so it is named here.
  }, [controller, state.songTitle, state.sections, settings?.band, perf.stageBand, state.director?.shift])
  const songKey = heard ? majorHome(heard) : null
  const tonic = kept.tonic ?? songKey ?? 0
  const flats = flatKey(tonic)
  const pads = useMemo(() => chordPads(tonic), [tonic])
  const songChord = controller.band.chordNow(state)
  const playing = state.transport === 'playing'

  /** What the chord hand is holding: a pad's number, or the song itself. */
  const [held, setHeld] = useState<string | null>(null)
  const heldRef = useRef<string | null>(null)
  const right = useRef<number[]>([])
  const last = useRef<Chord | null>(null)
  const strike = (chord: Chord, delay = 0): void => {
    last.current = chord
    live.upAll('chord', delay)
    const sound = now.current.scene.layers.find((l) => l && l.zone !== 'high')?.sound ?? 'piano'
    const h = hands(chord, right.current, sound)
    right.current = h.right
    // Rolled very slightly, as fingers do.
    h.notes.forEach((m, i) => live.down('chord', m, i === h.notes.length - 1 ? 0.74 : 0.62, delay + (holds(sound) ? 0 : i * 0.007), h.right.includes(m) ? 'high' : 'low'))
  }
  const letGo = (): void => {
    heldRef.current = null
    setHeld(null)
    live.upAll('chord')
  }
  const press = (id: string, chord: Chord | null): void => {
    if (!chord) return
    if (now.current.ring && heldRef.current === id) return letGo()
    heldRef.current = id
    setHeld(id)
    strike(chord)
  }
  const lift = (id: string): void => { if (!now.current.ring && heldRef.current === id) letGo() }
  // Holding the song: the hand moves by itself when the chord does.
  const symbol = songChord?.symbol
  useEffect(() => {
    if (heldRef.current !== 'song' || (symbol && symbol === last.current?.symbol)) return
    if (songChord) strike(songChord)
    else letGo()
  }, [symbol])
  // While the band plays, the next chord is known a moment early and is set to land on its beat.
  const strikeRef = useRef(strike)
  strikeRef.current = strike
  useEffect(() => controller.onClock((b) => {
    if (!b || heldRef.current !== 'song') return
    const next = controller.band.chordNow(controller.getState())
    if (next && next.symbol !== last.current?.symbol) strikeRef.current(next, Math.max(0, b.time - engine.now()))
  }), [controller, engine])
  const actions = useRef({ press, lift, letGo })
  actions.current = { press, lift, letGo }

  /* ---------- lights and the chord's name ---------- */

  useLayoutEffect(() => {
    let was: number[] = []
    const off = live.onChange(() => {
      const is = live.playing
      for (const m of was) if (!is.includes(m)) piano.current?.light(m, 'me', false)
      for (const m of is) if (!was.includes(m)) piano.current?.light(m, 'me', true)
      was = is
      setPedal(live.pedal)
      setName(nameChord(is, flatsRef.current))
    })
    return () => { off(); live.allOff() }
  }, [live])
  const flatsRef = useRef(flats)
  flatsRef.current = flats

  // What Levora plays, lit as it is heard.
  useEffect(() => {
    const timers = new Set<number>()
    const later = (ms: number, act: () => void): void => {
      const t = window.setTimeout(() => { timers.delete(t); act() }, ms)
      timers.add(t)
    }
    const until = new Map<string, number>()
    const stop = (): void => {
      timers.forEach((t) => window.clearTimeout(t))
      timers.clear()
      until.clear()
      piano.current?.clear('band')
      piano.current?.clear('tune')
      piano.current?.clear('auto')
    }
    const off = engine.onKeyNote((n) => {
      if (!n) {
        stop()
        // Everything was silenced, what is held here too.
        heldRef.current = null
        setHeld(null)
        live.allOff()
        player.quiet()
        return
      }
      const who: Who = n.melody ? 'tune' : 'band'
      const id = `${who}:${n.midi}`
      const end = performance.now() + n.delay + Math.max(110, n.length * 0.94)
      later(n.delay, () => { until.set(id, end); piano.current?.light(n.midi, who, true) })
      later(n.delay + Math.max(110, n.length * 0.94), () => { if ((until.get(id) ?? 0) <= end) piano.current?.light(n.midi, who, false) })
    })
    // What a pattern plays, over the keys that are held.
    const offAuto = player.onNote((midi, delay, length) => {
      const end = performance.now() + delay + Math.max(80, length * 0.8)
      later(delay, () => { until.set(`auto:${midi}`, end); piano.current?.light(midi, 'auto', true) })
      later(delay + Math.max(80, length * 0.8), () => { if ((until.get(`auto:${midi}`) ?? 0) <= end) piano.current?.light(midi, 'auto', false) })
    })
    return () => { off(); offAuto(); stop() }
  }, [engine, live, player])

  /* ---------- the computer keyboard ---------- */

  const sceneRef = useRef(toScene)
  sceneRef.current = toScene
  const homeRef = useRef(home)
  homeRef.current = home
  // As the page appears, not a moment after, so the very first key is heard.
  useLayoutEffect(() => {
    const down = new Map<string, () => void>()
    const typing = (e: KeyboardEvent): boolean => {
      const el = e.target as HTMLElement | null
      return !!el && ((el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
    }
    const onDown = (e: KeyboardEvent): void => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return
      const key = e.key.toLowerCase()
      const code = e.code || key
      if (down.has(code)) return
      if (e.key === ' ') {
        // Space presses a button that has the focus; otherwise it is the pedal.
        if ((e.target as HTMLElement | null)?.closest?.('button,a,[role=button]')) return
        live.pedal = true
        down.set(code, () => { live.pedal = false })
      } else if (key === 'z' || key === 'x') {
        setHome((h) => Math.max(36, Math.min(84, h + (key === 'z' ? -12 : 12))))
      } else if (SCENE_KEYS.includes(key)) {
        sceneRef.current(SCENES[SCENE_KEYS.indexOf(key)].id)
      } else if (key in TYPING) {
        const m = homeRef.current + TYPING[key]
        live.down('type', m, e.shiftKey ? 0.95 : 0.7)
        down.set(code, () => live.up('type', m))
      } else if (/^[0-9]$/.test(key)) {
        const id = key === '0' || key === '9' ? 'song' : padsRef.current[Number(key) - 1]?.number
        if (!id) return
        actions.current.press(id, id === 'song' ? songRef.current : padsRef.current[Number(key) - 1].chord)
        down.set(code, () => actions.current.lift(id))
      } else return
      e.preventDefault()
    }
    const onUp = (e: KeyboardEvent): void => {
      const code = e.code || e.key.toLowerCase()
      down.get(code)?.()
      down.delete(code)
    }
    // A key let go while another window is in front would never be heard about.
    const away = (): void => { down.forEach((up) => up()); down.clear() }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', away)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', away)
    }
  }, [live])
  const padsRef = useRef(pads)
  padsRef.current = pads
  const songRef = useRef(songChord)
  songRef.current = songChord

  /* ---------- a real keyboard ---------- */

  const knobRef = useRef((_: number): void => {})
  knobRef.current = (knob) => inScene({ knob })
  const { playNotes } = midi
  useEffect(() => playNotes((e, velocity) => {
    if (e.type === 'noteon') live.down('midi', e.number, velocity)
    else if (e.type === 'noteoff') live.up('midi', e.number)
    else if (e.type === 'bend') setBend(e.value)
    else if (e.type === 'program') {
      if (SCENES[e.number]) sceneRef.current(SCENES[e.number].id)
    } else if (e.number === 64) live.pedal = e.value >= 64
    else if (e.number === 1) setMod(e.value / 127)
    else if (e.number === 11) engine.setHandPedal(e.value / 127)
    else knobRef.current(e.value / 127)
  }), [playNotes, live, engine])
  const plugged = midi.devices.filter((d) => d.connected)
  // Unplugged with a key down: let it go.
  const count = plugged.length
  useEffect(() => { live.upAll('midi') }, [count, live])

  /* ---------- a phone or iPad ---------- */

  useEffect(() => {
    // The pedal is down while anyone holds it.
    const pedals = new Set<string>()
    return keysFromPhones((e, from) => {
      if (e.kind === 'on') live.down(`phone-${from}`, e.midi, e.velocity)
      else if (e.kind === 'off') live.up(`phone-${from}`, e.midi)
      else if (e.kind === 'scene') {
        if (SCENES[e.at]) sceneRef.current(SCENES[e.at].id)
      } else if (e.kind === 'pedal' && e.down) {
        pedals.add(from)
        live.pedal = true
      } else {
        if (e.kind === 'gone') live.upAll(`phone-${from}`)
        if (pedals.delete(from) && !pedals.size) live.pedal = false
      }
    })
  }, [live])
  const sceneAt = SCENES.findIndex((x) => x.id === bank.scene)
  const title = scene.name ?? SCENES[sceneAt].name
  useEffect(() => tellPhones({ keys: { name: title, scenes: SCENES.map((x) => x.name), at: sceneAt } }), [title, sceneAt])

  /* ---------- the page ---------- */

  const split = scene.layers.some((l) => l && l.zone !== 'all') ? kept.split : null
  const hear = (): void => {
    // After the new sound has reached the keys.
    window.setTimeout(async () => {
      if (now.current.scene.layers.some((l) => l?.sound === 'concert')) await engine.prepareConcert()
      if (heldRef.current && last.current) return strike(last.current)
      const long = now.current.scene.layers.some((l) => l && (l.pattern !== 'hold' || l.move !== 'still'))
      ;[60, 64, 67].forEach((m) => live.down('chord', m, 0.65, 0, 'high'))
      window.setTimeout(() => { if (!heldRef.current) live.upAll('chord') }, long ? 2600 : 700)
    }, 60)
  }
  const connect = (): void => { if (settings) void update({ hardware: { ...settings.hardware, midiEnabled: true } }) }
  const songPad = songChord !== null
  return (
    <div className="ks">
      <header>
        <h1>Keys Studio</h1>
        <div className="ks-scenes" role="radiogroup" aria-label="Scene">
          {SCENES.map((x, i) => <button key={x.id} type="button" role="radio" aria-checked={bank.scene === x.id} title={`${x.name} (${SCENE_KEYS[i].toUpperCase()}). Notes you are holding ring on.`} onClick={() => toScene(x.id)}>{x.name}</button>)}
          <button type="button" className="ks-reset" aria-label={`Put ${SCENES.find((x) => x.id === bank.scene)!.name} back as it came`} title="Put this scene back as it came" onClick={() => load(freshScene(bank.scene))}><Icon name="repeat" size={16} /></button>
        </div>
        {midi.status === 'off' ? <button type="button" className="mus-toggle" onClick={connect}><BandIcon name="plug" size={18} />Connect a keyboard</button>
          : <span className="ks-midi" role="status" data-on={count > 0}><BandIcon name="plug" size={18} />{
            count ? plugged.map((d) => d.name).join(', ') : midi.status === 'starting' ? 'Looking…' : midi.status === 'ready' ? 'Plug in your keyboard' : 'Keyboards are not available here'}</span>}
        <PlayOnPhone what="keys" />
        <button type="button" className="mus-toggle ks-mixer" title="Mixer" onClick={() => onNavigate('mixer')}><Icon name="sliders" size={17} />Mixer</button>
      </header>

      <div className="ks-top">
        <section className="ks-stage" aria-label="Keyboard">
          <i style={ART[lead]} aria-hidden="true" />
          <div className="ks-title">
            <small>{playing ? state.songTitle || 'Playing with the band' : 'You are playing'}</small>
            <h2 aria-live="off">{name || scene.name || SCENES.find((x) => x.id === bank.scene)!.name}</h2>
            <p>{playing ? <><b data-who="me" />You <b data-who="band" />Levora</> : scene.layers.flatMap((l, i) => (l && levels[i] > 0.02 ? [soundName(l.sound)] : [])).join(' + ') || 'Add a sound to begin'}</p>
          </div>
          <div className="ks-tools">
            <button type="button" aria-label="Lower on the keyboard" title="Letters play lower (Z)" disabled={home <= 36} onClick={() => setHome(home - 12)}><Icon name="minus" size={17} /></button>
            <span title="Where the letters start">C{home / 12 - 1}</span>
            <button type="button" aria-label="Higher on the keyboard" title="Letters play higher (X)" disabled={home >= 84} onClick={() => setHome(home + 12)}><Icon name="plus" size={17} /></button>
            <button type="button" className="ks-pedal" aria-pressed={pedal} title="Keep notes ringing (hold Space)" onClick={() => { live.pedal = !live.pedal }}><BandIcon name="pedal" size={18} />Sustain</button>
          </div>
          <Knob value={scene.knob} label="Fullness" onChange={(knob) => inScene({ knob })} />
          <div className="ks-wheels">
            <Wheel spring label="Pitch" title="Bend the pitch" value={bend} onChange={setBend} />
            <Wheel label="Mod" title="Vibrato, or a fast organ speaker" value={mod} onChange={setMod} />
          </div>
          <Piano ref={piano} home={home} split={split} onDown={(m, v) => live.down('touch', m, v)} onUp={(m) => live.up('touch', m)} />
          {shelf && <SoundShelf scene={scene} mine={kept.mine} packs={packed} canUndo={undo?.at === place} onClose={() => setShelf(false)}
            onLoad={(s) => { load(s); hear() }} onUndo={() => { if (undo) load(undo.scene, true); hear() }}
            onSave={(name) => {
              change((k) => ({ ...k, mine: [{ id: crypto.randomUUID(), name, scene: { ...scene, name } }, ...k.mine] }))
              inScene({ name })
            }}
            onRemove={(id) => change((k) => ({ ...k, mine: k.mine.filter((m) => m.id !== id) }))} />}
        </section>

        <div className="ks-side">
          <div className="ks-now">
            <button type="button" className="ks-current" aria-expanded={shelf} aria-label={`Sounds. Now ${scene.name ?? SCENES.find((x) => x.id === bank.scene)!.name}`} title="Ready-made sounds, and your own" onClick={() => setShelf(!shelf)}>
              <span><Cover scene={scene} /></span><strong>{scene.name ?? SCENES.find((x) => x.id === bank.scene)!.name}</strong><Icon name="grid" size={18} /></button>
            {song && <button type="button" className="ks-song" role="switch" aria-checked={own} aria-label={`Scenes just for ${song}`} title={own ? `${song} has scenes of its own. They open with the song.` : `Give ${song} scenes of its own`} onClick={() => change((k) => ownScenes(k, song, !own))}><Icon name="flag" size={16} />This song</button>}
          </div>
          <LayerDesk key={bank.scene} scene={scene} levels={levels} split={kept.split} grand={grand} onSplit={(split) => keep({ split })} onHear={hear}
            onLayer={(i, layer) => inScene({ layers: scene.layers.map((l, n) => (n === i ? layer : l)) })} />
          <label className="ks-level" title="How loud you are beside the band"><Icon name="wave" size={18} /><input type="range" aria-label="My loudness" min={0} max={1.5} step={0.05} value={kept.level} style={{ '--at': `${(kept.level / 1.5) * 100}%` } as CSSProperties} onChange={(e) => keep({ level: Number(e.target.value) })} /><span>{Math.round(kept.level * 100)}%</span></label>
        </div>
      </div>

      <section className="mus-panel ks-chords" aria-label="One-finger chords">
        <div className="ks-key">
          <label title="The key you are playing in"><small>Key</small>
            <select aria-label="Key" value={tonic} onChange={(e) => { letGo(); keep({ tonic: Number(e.target.value) }) }}>{KEYS.map((k) => <option key={k.tonic} value={k.tonic}>{k.name}</option>)}</select></label>
          {songKey !== null && songKey !== tonic && <button type="button" className="ks-match" onClick={() => { letGo(); keep({ tonic: null }) }}>Song: {KEYS[songKey].name}</button>}
          <button type="button" className="ks-ring" aria-pressed={kept.ring} title="A chord keeps sounding until you tap the next one" onClick={() => { letGo(); keep({ ring: !kept.ring }) }}><Icon name="repeat" size={16} />Hold</button>
        </div>
        <div className="ks-pads" role="group" aria-label="Chords">
          {songPad && <Pad id="song" number="Follow" symbol={songChord.symbol} on={held === 'song'} now={false} song
            title="Keep this down and the chords change with the song (key 0)" onPress={() => press('song', songChord)} onLift={() => lift('song')} />}
          {pads.map((p) => <Pad key={p.number} id={p.number} number={p.number} symbol={p.chord.symbol} on={held === p.number} now={playing && songPad && sameChord(songChord, p.chord)}
            title={playing && songPad && sameChord(songChord, p.chord) ? 'The song is on this chord' : `Play ${p.chord.symbol}`} onPress={() => press(p.number, p.chord)} onLift={() => lift(p.number)} />)}
        </div>
      </section>
    </div>
  )
}

function Pad({ id, number, symbol, on, now, song, title, onPress, onLift }: {
  id: string; number: string; symbol: string; on: boolean; now: boolean; song?: boolean; title: string; onPress(): void; onLift(): void
}) {
  return (
    <button type="button" aria-label={song ? `Follow the song, now ${symbol}` : `${symbol} chord`} aria-pressed={on} data-now={now} data-song={song} title={title}
      onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture?.(e.pointerId); onPress() } }}
      onPointerUp={onLift} onPointerCancel={onLift}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); onPress() } }}
      onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') onLift() }}
      onBlur={onLift} data-pad={id}>
      <strong>{symbol}</strong><small>{song && <Icon name="wave" size={13} />}{number}</small>
    </button>
  )
}
