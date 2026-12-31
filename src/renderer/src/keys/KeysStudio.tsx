import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { detectKey } from '@shared/band/coordination'
import { KEYS, LiveKeys, TYPING, chordPads, type HandSound, type OwnId, flatKey, hands, holds, majorHome, nameChord, pedalLift, sameChord } from '@shared/band/handKeys'
import { READY } from '@shared/band/handLibrary'
import { Pickup, SCENES, bankFor, bringUpToDate, freshPanel, freshScene, hasOwn, layerLevels, newLayer, ownScenes, readPanel, soundsFor, touched, withBank, type Control, type HandPanel, type HandScene, type SceneId } from '@shared/band/handPanel'
import { samePad } from '@shared/hardware'
import { isSynth } from '@shared/band/synthPatches'
import { isCompound } from '@shared/groove'
import type { PackSound } from '@shared/packs/pack'
import type { Chord } from '@shared/band/harmony'
import { HandPlayer } from '../audio/handPlayer'
import { setupOf } from '../audio/handRig'
import { beatMs, beatsPerBar } from '../live/stageLogic'
import { useLiveState, usePerformance } from '../audio/PerformanceContext'
import { BandIcon } from '../band/BandIcon'
import { Icon } from '../components/Icon'
import { Loader } from '../components/Loader'
import { bridge } from '../bridge'
import { useHardware } from '../hardware/HardwareContext'
import type { RouteId } from '../navigation'
import { PlayOnPhone } from '../remote/PlayOnPhone'
import { keysFromPhones, tellPhones } from '../remote/playing'
import { useSettings } from '../settings/SettingsContext'
import { Knob, Wheel } from './controls'
import { LayerDesk, artOf, soundName } from './LayerDesk'
import { FaderPanel } from './FaderPanel'
import { PartsPanel } from './PartsPanel'
import { SoundMaker } from './SoundMaker'
import { useOwnSounds } from './ownSounds'
import { Cover, SoundShelf } from './SoundShelf'
import { KEYS_STORE as STORE } from './store'
import { TouchPanel } from './TouchPanel'
import { Piano, type PianoHandle, type Who } from './Piano'
import type { PanelProps } from './KeysPanel'
import type { Range } from './pianoView'
import { synthInk } from './synthArt'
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
/** What stands behind the keys: the instrument itself for a piano or an organ, and a synth in the sound's own light for the rest. */
const INK: Partial<Record<HandSound, string>> = { epiano: '#ffb469', tines: '#ff9a5c', pad: '#7fa8ff', strings: '#ff8f6b', choir: '#ffd9a0', softChoir: '#c9b6ff', shimmer: '#9fe8ff', glass: '#8fe0ff', dream: '#d79bff', bells: '#ffe08a', brass: '#ffb03b', lead: '#ff7fb0', kora: '#ffc25e', kalimba: '#ffb27a', sub: '#7f9bff' }
const standing = (s: HandSound): { body: 'grand' | 'organ' | 'synth'; tint: string } =>
  s === 'piano' || s === 'concert' ? { body: 'grand', tint: '#ffb85c' } : s === 'organ' || s === 'pipes' ? { body: 'organ', tint: '#ffb85c' } : { body: 'synth', tint: isSynth(s) ? synthInk(s) : INK[s] ?? '#ffb85c' }
/** How many keys a connected keyboard has, as its name tells, and where they start. */
function reachOf(name: string): Range | null {
  const keys = /mpk ?mini|minilab|launchkey mini/i.test(name) ? 25 : Number(/(?:^|\D)(25|32|37|49|61|76|88)(?:\D|$)/.exec(name)?.[1] ?? 0)
  const first = ({ 25: 48, 32: 41, 37: 48, 49: 36, 61: 36, 76: 28 } as Record<number, number>)[keys]
  return first ? { first, last: first + keys - 1 } : null
}
const listed = (names: string[]): string => (names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names).join(' + ')
const SCENE_KEYS = ['c', 'v', 'b', 'n']

export function KeysStudio({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const perf = usePerformance()
  return perf ? <Room perf={perf} onNavigate={onNavigate} /> : <Loader what="Keys Studio" />
}

function Room({ perf, onNavigate }: { perf: NonNullable<ReturnType<typeof usePerformance>>; onNavigate(id: RouteId): void }) {
  const { engine, controller, parts } = perf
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
  const [foot, setFoot] = useState(0)
  const [feel, setFeel] = useState(false)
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
  /** Keys struck since the lights were last seen to, and how hard. */
  const hits = useRef(new Map<number, number>())
  const live = useMemo(() => new LiveKeys((m, velocity, delay, hand) => {
    hits.current.set(m, velocity)
    const { scene, split, key } = now.current
    player.begin()
    const taped = parts.note(m, velocity, delay, hand, key, scene)
    const voices = soundsFor(scene, split, m, hand).map((v) => {
      const { pattern } = scene.layers[v.layer]!
      return pattern === 'hold' ? engine.playHand(v.sound, v.midi, velocity, delay, v.layer, key) : player.add(v.layer, key, v.sound, pattern, v.midi, velocity, delay)
    })
    return {
      release: (delay) => { voices.forEach((v) => v.release(delay)); taped?.(delay) },
      // Sounds that cannot be half held stop once the pedal is more up than down.
      damp: (lift) => {
        voices.forEach((v) => { if (v.damp) v.damp(lift); else if (lift < 0.5) v.release() })
        if (lift < 0.5) taped?.()
      }
    }
  }), [engine, player, parts])
  const lead = scene.layers.find((l) => l)?.sound ?? 'piano'

  useEffect(() => { void engine.prepareHand() }, [engine])
  useEffect(() => engine.setHandLevel(kept.level), [engine, kept.level])
  // Before the keys can be pressed again, so a new sound is never heard through the old one's settings.
  useLayoutEffect(() => engine.setHandLayers(scene.layers.map((l, i) => setupOf(l, levels[i])), sceneKey), [engine, scene, sceneKey])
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
  useEffect(() => engine.setHandTouch(kept.strings, kept.noise), [engine, kept.strings, kept.noise])
  const grandRef = useRef(wantsGrand)
  grandRef.current = wantsGrand
  const timed = scene.layers.some((l) => l && (l.pattern !== 'hold' || l.move !== 'still'))
  useEffect(() => player.need(timed), [player, timed])
  // Echoes fall on the dotted eighth, or two eighths where the bar goes in threes.
  const echo = isCompound(state.timeSignature) ? (beatMs(state) * 2) / 1000 : (beatMs(state) * 0.75) / 1000
  useEffect(() => engine.setHandEcho(echo), [engine, echo])
  useEffect(() => engine.setHandKnob(scene.knob), [engine, scene.knob])
  useEffect(() => engine.setHandBend(bend * 2 + kept.tune / 100), [engine, bend, kept.tune])
  useEffect(() => engine.setHandMod(mod), [engine, mod])
  // The wheels belong to this visit.
  useEffect(() => () => { engine.setHandBend(0); engine.setHandMod(0); engine.setHandPedal(1); engine.setHandLift(0, false) }, [engine])
  const used = scene.layers.filter((l) => l).length
  useEffect(() => { live.most = Math.min(40, Math.floor(96 / Math.max(1, used))) }, [live, used])

  /* ---------- recording ---------- */

  const desk = useSyncExternalStore(parts.subscribe, parts.getState)
  const [shown, setShown] = useState(false)
  const [fresh, setFresh] = useState<string | null>(null)
  useEffect(() => { parts.split = kept.split; parts.loud = kept.level }, [parts, kept.split, kept.level])
  useEffect(() => parts.see(sceneKey, scene), [parts, sceneKey, scene])
  const tape = (what: 'bend' | 'mod' | 'knob' | 'pedal', value: number): void => parts.move(what, value, now.current.key, now.current.scene)
  const tapeRef = useRef(tape)
  tapeRef.current = tape
  useEffect(() => tapeRef.current('bend', bend), [bend])
  useEffect(() => tapeRef.current('mod', mod), [mod])
  useEffect(() => tapeRef.current('knob', scene.knob), [scene.knob])
  const recording = desk.recording
  // A take that ends with the song is shown as if it had been stopped here.
  const was = useRef(recording)
  useEffect(() => {
    if (was.current && !recording && desk.parts[0]) { setFresh(desk.parts[0].id); setShown(true) }
    was.current = recording
  }, [recording, desk.parts])
  // Leaving the page keeps what has been played.
  useEffect(() => () => { if (parts.getState().recording) parts.finish(); if (parts.getState().hearing) parts.hush() }, [parts])

  /* ---------- sounds of the player's own ---------- */

  const recordings = useOwnSounds()
  const [making, setMaking] = useState<{ layer: number; sound: OwnId | null } | null>(null)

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
      for (const m of is) if (!was.includes(m) || hits.current.has(m)) piano.current?.light(m, 'me', true, hits.current.get(m))
      hits.current.clear()
      was = is
      engine.setHandLift(live.lift, grandRef.current)
      setFoot(live.lift)
      setName(nameChord(is, flatsRef.current))
    })
    return () => { off(); live.lift = 0; live.allOff() }
  }, [live, engine])
  const flatsRef = useRef(flats)
  flatsRef.current = flats

  // What Levora plays, lit as it is heard.
  // In place before the first key can be pressed, so Panic lets go of every one.
  useLayoutEffect(() => {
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
        piano.current?.show(m)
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
  const touchRef = useRef(kept.touch)
  touchRef.current = kept.touch
  /** Faders and knobs: the next one moved, while they are being learned. */
  const learner = useRef<((c: Control) => void) | null>(null)
  const listen = useCallback((hear: (c: Control) => void) => { learner.current = hear; return () => { learner.current = null } }, [])
  const pickup = useRef(new Pickup())
  const [waiting, setWaiting] = useState<{ key: string; at: (number | null)[] }>({ key: '', at: [] })
  /** Fine positions some faders send right after the coarse one. */
  const coarse = useRef({ number: -1, at: 0 })
  const turnRef = useRef((_c: Control, _to: number): boolean => false)
  turnRef.current = (c, to) => {
    const { faders, knobs, turns } = kept.controls
    const same = (x: Control): boolean => x.channel === c.channel && x.number === c.number
    const fader = faders.findIndex(same)
    const i = fader >= 0 ? fader : knobs.findIndex(same)
    if (i < 0) return false
    const layer = now.current.scene.layers[i]
    if (!layer) return true
    const what = fader >= 0 ? 'level' : turns
    const value = pickup.current.move(`${now.current.key}/${what}/${i}`, to, layer[what], performance.now())
    if (fader >= 0) setWaiting((w) => {
      const at = w.key === now.current.key ? [...w.at] : []
      if (value === null || (at[i] ?? null) !== null || w.key !== now.current.key) { at[i] = value === null ? to : null; return { key: now.current.key, at } }
      return w
    })
    if (value !== null) change((k) => withBank(k, songNow.current, (b) => ({ scenes: { ...b.scenes, [b.scene]: { ...b.scenes[b.scene], layers: b.scenes[b.scene].layers.map((l, n) => (l && n === i ? { ...l, [what]: value } : l)) } } })))
    return true
  }
  const { playNotes } = midi
  useEffect(() => playNotes((e, velocity) => {
    if (e.type === 'noteon') {
      piano.current?.show(e.number)
      live.down('midi', e.number, touched(velocity, touchRef.current))
      seenRef.current(e)
    }
    else if (e.type === 'noteoff') live.up('midi', e.number)
    else if (e.type === 'bend') setBend(e.value)
    else if (e.type === 'program') {
      if (SCENES[e.number]) sceneRef.current(SCENES[e.number].id)
    } else if (learner.current && ![0, 1, 11, 32, 64, 66, 67].includes(e.number) && e.number < 120) {
      if (e.number !== coarse.current.number + 32 || performance.now() - coarse.current.at > 25) learner.current({ channel: e.channel, number: e.number })
      coarse.current = { number: e.number, at: performance.now() }
    } else if (turnRef.current({ channel: e.channel, number: e.number }, e.value / 127)) return
    else if (e.number === 64) live.lift = pedalLift(e.value / 127)
    else if (e.number === 1) setMod(e.value / 127)
    else if (e.number === 11) {
      engine.setHandPedal(e.value / 127)
      tapeRef.current('pedal', e.value / 127)
    } else if (e.number === 74) knobRef.current(e.value / 127)
  }), [playNotes, live, engine])
  const plugged = midi.devices.filter((d) => d.connected)
  // Which keys it is on: its octave buttons say nothing, so a note outside the marker moves it there.
  const [moved, setMoved] = useState({ name: '', by: 0 })
  const own25 = plugged.map((d) => ({ name: d.name, at: reachOf(d.name) })).find((d) => d.at)
  const by = own25 && moved.name === own25.name ? moved.by : 0
  const reach = own25 ? { first: own25.at!.first + by, last: own25.at!.last + by } : null
  const seenRef = useRef((_: { channel: number; number: number }): void => {})
  seenRef.current = (e) => {
    if (!own25 || !reach || settings?.hardware.pads.some((p) => samePad(p, e))) return
    let step = by
    while (e.number < own25.at!.first + step) step -= 12
    while (e.number > own25.at!.last + step) step += 12
    if (step !== by) setMoved({ name: own25.name, by: step })
  }
  // Unplugged with a key down: let it go.
  const count = plugged.length
  useEffect(() => { live.upAll('midi') }, [count, live])

  /* ---------- a phone or iPad ---------- */

  useEffect(() => {
    // The pedal is down while anyone holds it.
    const pedals = new Set<string>()
    return keysFromPhones((e, from) => {
      if (e.kind === 'on') piano.current?.show(e.midi)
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

  const [more, setMore] = useState(false)
  const wide = more || scene.layers.slice(4).some(Boolean)
  /** What is open beside the piano: the faders, or one layer. */
  const [side, setSide] = useState<'mix' | number | null>(null)
  // A layer belongs to its scene, so it closes with it. The faders stay.
  useEffect(() => setSide((x) => (x === 'mix' ? x : null)), [bank.scene, song])
  /** A string is plucked and dies away, unless the dampers are up. */
  const plucked = useRef(new Map<number, number>())
  const strum = (m: number, v: number): void => {
    clearTimeout(plucked.current.get(m))
    live.down('strum', m, v)
    plucked.current.set(m, window.setTimeout(() => { plucked.current.delete(m); live.up('strum', m) }, 420))
  }
  const closeSide = (): void => setSide(null)
  const free = scene.layers.findIndex((l) => !l)
  const named = scene.name ?? SCENES.find((x) => x.id === bank.scene)!.name
  const stood = standing(lead)
  // The controls behind the keys belong to the first sound, the one that is pictured.
  const first = scene.layers.findIndex((l) => l)
  const front = scene.layers[first]
  const panel: PanelProps | undefined = front && stood.body !== 'grand' ? {
    kind: stood.body, layer: front, name: soundName(front.sound), swirl: mod > 0.5, onSwirl: () => setMod(mod > 0.5 ? 0 : 1),
    // From the newest state, so two quick changes both stay.
    onLayer: (patch) => change((k) => withBank(k, songNow.current, (b) => ({ scenes: { ...b.scenes, [b.scene]: { ...b.scenes[b.scene], layers: b.scenes[b.scene].layers.map((l, n) => (l && n === first ? { ...l, ...patch } : l)) } } })))
  } : undefined
  const [faders, setFaders] = useState(false)
  const setControls = useCallback((controls: HandPanel['controls']) => setKept((k) => ({ ...k, controls })), [])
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

      <div className="ks-top" data-side={side !== null} data-wide={side === 'mix' && wide}>
        <section className="ks-stage" aria-label="Keyboard">
          <Piano ref={piano} home={home} split={split} body={stood.body} tint={stood.tint} reach={reach} panel={panel} foot={foot} tune={kept.tune} onTune={(tune) => keep({ tune })} onDampers={() => { live.pedal = !live.pedal }} onStrum={strum} onDown={(m, v) => live.down('touch', m, v)} onUp={(m) => live.up('touch', m)} />
          <button type="button" className="ks-current" aria-expanded={shelf} aria-label={`Sounds. Now ${named}`} title="Ready-made sounds, and your own" onClick={() => setShelf(!shelf)}><Cover scene={scene} /><span><Icon name="grid" size={16} /></span></button>
          <div className="ks-title">
            <small data-rec={!!recording}>{recording ? (recording === 'band' && !playing ? 'Counting in…' : `Recording${playing && state.sections[state.sectionIndex] ? ` · ${state.sections[state.sectionIndex].name}` : ''}`) : playing ? state.songTitle || 'Playing with the band' : 'You are playing'}</small>
            <h2 aria-live="off">{name || named}</h2>
            <p>{playing ? <><b data-who="me" />You <b data-who="band" />Levora</> : listed(scene.layers.flatMap((l, i) => (l && levels[i] > 0.02 ? [soundName(l.sound)] : []))) || 'Add a sound to begin'}</p>
          </div>
          <div className="ks-tools">
            {song && <button type="button" className="ks-song" role="switch" aria-checked={own} aria-label={`Scenes just for ${song}`} title={own ? `${song} has scenes of its own. They open with the song.` : `Give ${song} scenes of its own`} onClick={() => change((k) => ownScenes(k, song, !own))}><Icon name="flag" size={15} />This song</button>}
            {recording ? <button type="button" className="ks-rec" data-on="true" onClick={() => parts.finish({ split: kept.split, level: kept.level })}><Icon name="stop" size={16} />Finish</button>
              : <button type="button" className="ks-rec" aria-expanded={shown} title="Record your part, hear it back, give it to the band" onClick={() => setShown(!shown)}><i />Record</button>}
            <button type="button" aria-label="Lower on the keyboard" title="Letters play lower (Z)" disabled={home <= 36} onClick={() => setHome(home - 12)}><Icon name="minus" size={17} /></button>
            <span title="Where the letters start">C{home / 12 - 1}</span>
            <button type="button" aria-label="Higher on the keyboard" title="Letters play higher (X)" disabled={home >= 84} onClick={() => setHome(home + 12)}><Icon name="plus" size={17} /></button>
            <button type="button" className="ks-pedal" aria-pressed={foot >= 0.5} style={{ '--lift': foot } as CSSProperties} title="Keep notes ringing (hold Space)" onClick={() => { live.pedal = !live.pedal }}><BandIcon name="pedal" size={18} />Sustain</button>
            <button type="button" className="ks-feel" aria-expanded={feel} title="How the keys and pedal respond" onClick={() => { setFaders(false); setFeel(!feel) }}><Icon name="sliders" size={16} />Touch</button>
          </div>
          {feel && <TouchPanel panel={kept} lift={foot} grand={wantsGrand} onChange={keep} onFaders={() => { setFeel(false); setFaders(true); if (midi.status === 'off') connect() }} onClose={() => setFeel(false)} />}
          {faders && <FaderPanel controls={kept.controls} listen={listen} onChange={setControls} onClose={() => setFaders(false)} />}
          <Knob value={scene.knob} label="Fullness" onChange={(knob) => inScene({ knob })} />
          <div className="ks-wheels">
            <Wheel spring label="Pitch" title="Bend the pitch" value={bend} onChange={setBend} />
            <Wheel label="Mod" title="Vibrato, or a fast organ speaker" value={mod} onChange={setMod} />
          </div>
          {shelf && <SoundShelf scene={scene} mine={kept.mine} packs={packed} canUndo={undo?.at === place} onClose={() => setShelf(false)}
            onLoad={(s) => { load(s); hear() }} onUndo={() => { if (undo) load(undo.scene, true); hear() }}
            onSave={(name) => {
              change((k) => ({ ...k, mine: [{ id: crypto.randomUUID(), name, scene: { ...scene, name } }, ...k.mine] }))
              inScene({ name })
            }}
            onRemove={(id) => change((k) => ({ ...k, mine: k.mine.filter((m) => m.id !== id) }))} />}
          {shown && !recording && <PartsPanel desk={parts} state={desk} song={song} fresh={fresh} onClose={() => setShown(false)}
            onRecord={(withBand) => { setShown(false); live.allOff(); parts.record(withBand) }} />}
          {making && <SoundMaker sound={recordings.find((s) => s.id === making.sound) ?? null} input={settings?.ai.inputDeviceId ?? ''}
            onHear={(id, m) => { void engine.ensureRunning().then(() => { const h = engine.playHand(id, m, 0.8, 0, making.layer, now.current.key); window.setTimeout(() => h.release(), 1300) }) }}
            onDone={(s) => {
              if (s) inScene({ layers: scene.layers.map((l, i) => (i !== making.layer ? l : l ? { ...l, sound: s.id as OwnId } : newLayer(s.id as OwnId))) })
              setMaking(null)
              if (s) hear()
            }} />}
        </section>

        {side !== null && <div className="ks-side">
          <LayerDesk key={bank.scene} scene={scene} levels={levels} split={kept.split} grand={grand} open={side === 'mix' ? null : side} onOpen={setSide} onClose={closeSide} wide={wide} onWide={setMore} waiting={waiting.key === sceneKey ? waiting.at : []} onMake={(layer, sound) => { setShelf(false); setShown(false); setMaking({ layer, sound }) }} onSplit={(split) => keep({ split })} onHear={hear}
            onLayer={(i, layer) => inScene({ layers: scene.layers.map((l, n) => (n === i ? layer : l)) })} />
        </div>}
      </div>

      <div className="ks-deck">
      <section className="mus-panel ks-layers" aria-label="Your layers">
        <div className="ks-tiles">
          {scene.layers.map((l, i) => l && (
            <button key={i} type="button" className="ks-tile" style={{ ...artOf(l.sound), '--now': levels[i] } as CSSProperties} aria-pressed={side === i} data-quiet={levels[i] < 0.02} aria-label={`Layer ${i + 1}: ${soundName(l.sound)}. Change`} title={`${soundName(l.sound)}: change this sound`} onClick={() => setSide(side === i ? null : i)}>
              <strong>{soundName(l.sound)}</strong><i aria-hidden="true" /></button>))}
          {free >= 0 && <button type="button" className="ks-tile ks-plus" aria-label="Add a sound" title="Add a sound on top" aria-pressed={side === free} onClick={() => setSide(side === free ? null : free)}><Icon name="plus" size={20} /></button>}
          <button type="button" className="ks-tile ks-mix" aria-label="Mix the layers" aria-pressed={side === 'mix'} title="A fader for each layer" onClick={() => setSide(side === 'mix' ? null : 'mix')}><Icon name="sliders" size={20} /><span>Mix</span></button>
        </div>
        <label className="ks-level" title="How loud you are beside the band"><Icon name="wave" size={18} /><input type="range" aria-label="My loudness" min={0} max={1.5} step={0.05} value={kept.level} style={{ '--at': `${(kept.level / 1.5) * 100}%` } as CSSProperties} onChange={(e) => keep({ level: Number(e.target.value) })} /><span>{Math.round(kept.level * 100)}%</span></label>
      </section>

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
    </div>
  )
}

export function Pad({ id, number, symbol, on, now, song, title, onPress, onLift }: {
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
