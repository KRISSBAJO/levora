import { useRef, useState, type CSSProperties } from 'react'
import { SYNTH_ID, isSynth, madeShape, type Shape } from '@shared/band/synthPatches'
import { HAND_SOUNDS, SOUND_GROUPS, groupOf, isOwn, type OwnId, type HandSound, type SoundGroup } from '@shared/band/handKeys'
import { EFFECTS, LAYERS, newLayer, type Effect, type HandLayer, type HandScene, type Zone } from '@shared/band/handPanel'
import { STOPS, flipStop, hasStop, isOrgan, madeStops } from '@shared/band/stops'
import { MOVES, PATTERNS, moveAt, patternNotes, type MoveId, type PatternId } from '@shared/band/handPlay'
import { noteName } from '@shared/hardware'
import players from '../assets/players.webp'
import skies from '../assets/sounds.webp'
import { Icon } from '../components/Icon'
import { Knob } from './controls'
import { ownName, useOwnSounds } from './ownSounds'
import { synthArt } from './synthArt'

const photo = (i: number): CSSProperties => ({ backgroundImage: `url(${players})`, backgroundSize: '200% 200%', backgroundPosition: `${(i % 2) * 100}% ${Math.floor(i / 2) * 100}%` })
const sky = (i: number): CSSProperties => ({ backgroundImage: `url(${skies})`, backgroundSize: '400% 400%', backgroundPosition: `${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%` })
const ART: Record<Exclude<HandSound, OwnId>, CSSProperties> = {
  piano: photo(1), concert: { ...photo(1), backgroundSize: '340% 340%', backgroundPosition: '88% 12%' }, epiano: sky(6), tines: { ...sky(3), backgroundSize: '900% 900%', backgroundPosition: '97% 4%' }, organ: photo(2), pad: sky(9), strings: sky(7), choir: sky(10), softChoir: sky(5), shimmer: sky(12),
  glass: sky(8), dream: sky(4), bells: sky(13), pipes: sky(11), brass: sky(0), lead: sky(3), kora: sky(2), kalimba: sky(1), sub: photo(0),
  ...(Object.fromEntries(SYNTH_ID.map((id) => [id, synthArt(id)])) as Record<(typeof SYNTH_ID)[number], CSSProperties>)
}
/** The picture of a sound. The player's own are lit in colours of their own. */
export function artOf(s: HandSound): CSSProperties {
  if (!isOwn(s)) return ART[s]
  const hue = [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)
  return { background: `radial-gradient(circle at 30% 24%,hsl(${hue} 90% 72%),#0000 46%),radial-gradient(circle at 76% 74%,hsl(${(hue + 50) % 360} 80% 46%),#0000 58%),hsl(${(hue + 20) % 360} 55% 17%)` }
}
export const soundName = (id: HandSound): string => (isOwn(id) ? ownName(id) : HAND_SOUNDS.find((s) => s.id === id)!.name)
const ZONES: { id: Zone; name: string; short: string }[] = [{ id: 'low', name: 'Left', short: 'Left' }, { id: 'all', name: 'All keys', short: 'All' }, { id: 'high', name: 'Right', short: 'Right' }]

const EFFECT: Record<Effect, { name: string; title: string }> = {
  space: { name: 'Space', title: 'The room around the sound, from close to a cathedral' },
  echo: { name: 'Echo', title: 'Repeats in time with the song' },
  width: { name: 'Width', title: 'Spreads the sound from side to side' },
  warmth: { name: 'Warmth', title: 'Rounder and thicker, like an old amplifier' }
}
const TABS = ['Sound', 'Shape', 'Effects', 'Rhythm'] as const
const DIALS: Record<keyof Shape, { name: string; title: string }> = {
  bright: { name: 'Bright', title: 'From dark and round to open and biting' },
  attack: { name: 'Soft start', title: 'From struck at once to swelling in slowly' },
  release: { name: 'Ring on', title: 'How long it carries on after you let go' },
  glide: { name: 'Glide', title: 'Notes slide from one to the next' }
}

/** The shape of a movement over two bars. */
const wave = (id: MoveId): string => Array.from({ length: 129 }, (_, i) => {
  const m = moveAt(id, i / 16, 4, false)
  const v = id === 'open' ? m.open : id === 'sway' ? 0.5 + m.pan / 1.8 : id === 'still' ? 0.5 : m.gain
  return `${i ? 'L' : 'M'}${(i * 100) / 128} ${(27 - v * 23).toFixed(1)}`
}).join('')
/** What a pattern does with a chord of four notes, over one bar. */
const dots = (id: PatternId): { x: number; y: number; w: number }[] => id === 'hold'
  ? [0, 1, 2, 3].map((n) => ({ x: 0, y: n, w: 16 }))
  : Array.from({ length: 16 }, (_, x) => patternNotes(id, x, false, [0, 1, 2, 3].map((midi) => ({ midi, velocity: 1 }))).map((n) => ({ x, y: n.midi >= 12 ? Math.min(4, n.midi - 11) : n.midi, w: Math.min(n.length, 1.6) }))).flat()

interface Props {
  scene: HandScene
  levels: number[]
  split: number
  onLayer(i: number, layer: HandLayer | null): void
  onSplit(key: number): void
  /** The concert grand's recordings: being fetched, or could not be read. */
  grand: 'loading' | 'missing' | null
  /** Plays a note of a sound, to hear it. */
  onHear(): void
  /** The layer that is open, or null for the faders. */
  open: number | null
  onOpen(at: number | 'mix'): void
  onClose(): void
  /** All eight side by side, not only the first four. */
  wide: boolean
  onWide(wide: boolean): void
  /** Where a keyboard's own fader stands, until it reaches the one on the screen. */
  waiting: (number | null)[]
  /** Opens the sound maker for a layer: with one of the player's own to change, or a new one. */
  onMake(layer: number, sound: OwnId | null): void
}

/** Four layers side by side, or all eight, each a picture and a fader. Tapping a picture opens that layer. */
export function LayerDesk({ scene, levels, split, grand, onLayer, onSplit, onHear, open, onOpen, onClose, wide, onWide, waiting, onMake }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Sound')
  const [drawer, setDrawer] = useState<SoundGroup>('Keys')
  // Each layer opens on its sound, in the drawer that sound came from.
  const shows = useRef<number | null>(null)
  if (shows.current !== open) {
    shows.current = open
    if (open !== null) {
      const l = scene.layers[open]
      setTab('Sound')
      setDrawer(l ? groupOf(l.sound) : 'Keys')
    }
  }
  const own = useOwnSounds()
  if (open !== null) {
    const layer = scene.layers[open]
    const set = (patch: Partial<HandLayer>): void => { if (layer) onLayer(open, { ...layer, ...patch }) }
    const pick = (sound: HandSound): void => {
      onLayer(open, layer ? { ...layer, sound, stops: madeStops(sound), ...madeShape(sound) } : newLayer(sound))
      onHear()
    }
    return (
      <section className="mus-panel ks-desk ks-picker" aria-label={`Layer ${open + 1}`}>
        <header>
          <button type="button" className="ks-back" onClick={onClose}><Icon name="chevron" size={17} />Done</button>
          {layer && <strong>{soundName(layer.sound)}</strong>}
          {layer && <button type="button" className="ks-remove" onClick={() => { onLayer(open, null); onClose() }}>Remove</button>}
        </header>
        {layer && <div className="mus-segments ks-tabs" role="tablist" aria-label="Layer settings">
          {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}
        </div>}
        {layer && tab === 'Shape' && <div className="ks-fx ks-shape">
          <i style={artOf(layer.sound)} aria-hidden="true" />
          <div className="ks-dials">{(Object.keys(DIALS) as (keyof Shape)[]).map((d) => <Knob key={d} small label={DIALS[d].name} title={DIALS[d].title} value={layer[d]} onChange={(v) => set({ [d]: v })} />)}</div>
          {isOrgan(layer.sound) && <div className="ks-stops" role="group" aria-label="Stops">{STOPS.map((s, i) => <button key={s.feet} type="button" aria-pressed={hasStop(layer.stops, i)} onClick={() => set({ stops: flipStop(layer.stops, i) })}>{s.name}</button>)}</div>}
          <button type="button" className="ks-rise" onClick={() => { set({ stops: madeStops(layer.sound), ...madeShape(layer.sound) }); onHear() }}><Icon name="repeat" size={16} />As it was made</button>
        </div>}
        {layer && tab === 'Effects' && <div className="ks-fx">
          <div className="ks-dials">{EFFECTS.map((e) => <Knob key={e} small label={EFFECT[e].name} title={EFFECT[e].title} value={layer[e]} onChange={(v) => set({ [e]: v })} />)}</div>
          <div className="ks-moves" role="radiogroup" aria-label="Movement">
            {MOVES.map((m) => <button key={m.id} type="button" role="radio" aria-checked={layer.move === m.id} title={m.about} onClick={() => { set({ move: m.id }); if (m.id !== 'still') onHear() }}>
              <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d={wave(m.id)} /></svg>{m.name}</button>)}
          </div>
        </div>}
        {layer && tab === 'Rhythm' && <div className="ks-beats" role="radiogroup" aria-label="Rhythm">
          {PATTERNS.map((p) => <button key={p.id} type="button" role="radio" aria-checked={layer.pattern === p.id} onClick={() => { set({ pattern: p.id }); onHear() }}>
            <svg viewBox="0 0 96 30" preserveAspectRatio="none" aria-hidden="true">{dots(p.id).map((d, i) => <rect key={i} x={d.x * 6 + 0.5} y={25 - d.y * 5.6} width={d.w * 6 - 1.5} height="4" rx="1.6" />)}</svg>{p.name}</button>)}
        </div>}
        {(!layer || tab === 'Sound') && <div className="ks-drawers" role="group" aria-label="Kinds of sound">
          {SOUND_GROUPS.map((g) => <button key={g} type="button" aria-pressed={drawer === g} onClick={() => setDrawer(g)}>{g}</button>)}
        </div>}
        {(!layer || tab === 'Sound') && <div className="ks-covers" role="radiogroup" aria-label="Sound">
          {(drawer === 'Mine' ? own.map((s) => ({ id: s.id as OwnId, name: s.name })) : HAND_SOUNDS.filter((s) => groupOf(s.id) === drawer)).sort((a, b) => Number(isSynth(b.id)) - Number(isSynth(a.id))).map((s) => <button key={s.id} type="button" role="radio" aria-checked={layer?.sound === s.id} style={artOf(s.id)} onClick={() => pick(s.id)}><strong>{s.id === 'concert' && layer?.sound === 'concert' && grand ? (grand === 'loading' ? 'Loading…' : 'Not found') : s.name}</strong></button>)}
          {drawer === 'Mine' && <button type="button" className="ks-new" onClick={() => onMake(open, null)}><Icon name="plus" size={20} /><strong>Make a sound</strong></button>}
        </div>}
        {layer && tab === 'Sound' && isOwn(layer.sound) && own.some((s) => s.id === layer.sound) && <button type="button" className="ks-rise" onClick={() => onMake(open, layer.sound as OwnId)}><Icon name="sliders" size={16} />Change this sound</button>}
        {layer && tab === 'Sound' && <div className="ks-where">
          <div className="mus-segments" role="radiogroup" aria-label="Hand">
            {ZONES.map((z) => <button key={z.id} type="button" role="radio" aria-checked={layer.zone === z.id} onClick={() => set({ zone: z.id })}>{z.name}</button>)}
          </div>
          <div className="ks-rowset">
            <Step label="Octave" value={layer.octave > 0 ? '+1' : String(layer.octave).replace('-', '−')} down={layer.octave > -1} up={layer.octave < 1} onStep={(d) => set({ octave: (layer.octave + d) as HandLayer['octave'] })} />
            {layer.zone !== 'all' && <Step label="Split" value={noteName(split)} down={split > 40} up={split < 84} onStep={(d) => onSplit(split + d)} />}
          </div>
          <button type="button" className="ks-rise" role="switch" aria-checked={layer.rise} title="Silent when the knob is low, full when it is high" onClick={() => set({ rise: !layer.rise })}><Icon name="wave" size={17} />Comes in with the knob<i /></button>
        </div>}
      </section>
    )
  }
  return (
    <section className="mus-panel ks-desk" data-wide={wide} aria-label="Layers">
      {scene.layers.slice(0, wide ? LAYERS : 4).map((l, i) => l ? (
        <div key={i} className="ks-strip" data-quiet={levels[i] < 0.02}>
          <button type="button" className="ks-art" style={artOf(l.sound)} aria-label={`Open ${soundName(l.sound)}`} title="Change this sound" onClick={() => onOpen(i)}>
            {l.rise && <Icon name="wave" size={16} />}
            {l.pattern !== 'hold' && <span title={`Rhythm: ${PATTERNS.find((p) => p.id === l.pattern)!.name}`}><Icon name="metronome" size={16} /></span>}
          </button>
          <strong>{soundName(l.sound)}</strong>
          <span className="ks-fader" style={{ '--at': l.level, '--now': levels[i], '--mine': waiting[i] ?? 0 } as CSSProperties} data-waiting={waiting[i] !== null && waiting[i] !== undefined} title={waiting[i] != null ? 'Move your fader to the line to take over' : undefined}>
            <input type="range" aria-label={`${soundName(l.sound)} level`} min={0} max={1} step={0.01} value={l.level} onChange={(e) => onLayer(i, { ...l, level: Number(e.target.value) })} />
          </span>
          <button type="button" className="ks-zone" data-zone={l.zone} aria-label={`${soundName(l.sound)} plays: ${ZONES.find((z) => z.id === l.zone)!.name}. Change`} title="All keys, left hand or right hand"
            onClick={() => onLayer(i, { ...l, zone: l.zone === 'all' ? 'low' : l.zone === 'low' ? 'high' : 'all' })}>{ZONES.find((z) => z.id === l.zone)!.short}</button>
        </div>
      ) : (
        <button key={i} type="button" className="ks-empty" aria-label={`Add layer ${i + 1}`} onClick={() => onOpen(i)}><Icon name="plus" size={22} />Add</button>
      ))}
      {!scene.layers.slice(4).some(Boolean) && <button type="button" className="ks-more" aria-expanded={wide} aria-label={wide ? 'Show four layers' : 'Show eight layers'} title={wide ? 'Show four layers' : 'Show eight layers'} onClick={() => onWide(!wide)}><Icon name="chevron" size={18} /></button>}
    </section>
  )
}

function Step({ label, value, down, up, onStep }: { label: string; value: string; down: boolean; up: boolean; onStep(d: number): void }) {
  return (
    <div className="ks-step" role="group" aria-label={label}><small>{label}</small>
      <button type="button" aria-label={`${label} down`} disabled={!down} onClick={() => onStep(-1)}><Icon name="minus" size={15} /></button>
      <output>{value}</output>
      <button type="button" aria-label={`${label} up`} disabled={!up} onClick={() => onStep(1)}><Icon name="plus" size={15} /></button>
    </div>
  )
}
