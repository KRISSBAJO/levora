import { useState, type CSSProperties } from 'react'
import { HAND_SOUNDS, type HandSound } from '@shared/band/handKeys'
import { EFFECTS, newLayer, type Effect, type HandLayer, type HandScene, type Zone } from '@shared/band/handPanel'
import { MOVES, PATTERNS, moveAt, patternNotes, type MoveId, type PatternId } from '@shared/band/handPlay'
import { noteName } from '@shared/hardware'
import players from '../assets/players.webp'
import skies from '../assets/sounds.webp'
import { Icon } from '../components/Icon'
import { Knob } from './controls'

const photo = (i: number): CSSProperties => ({ backgroundImage: `url(${players})`, backgroundSize: '200% 200%', backgroundPosition: `${(i % 2) * 100}% ${Math.floor(i / 2) * 100}%` })
const sky = (i: number): CSSProperties => ({ backgroundImage: `url(${skies})`, backgroundSize: '400% 400%', backgroundPosition: `${((i % 4) * 100) / 3}% ${(Math.floor(i / 4) * 100) / 3}%` })
export const ART: Record<HandSound, CSSProperties> = {
  piano: photo(1), concert: { ...photo(1), backgroundSize: '340% 340%', backgroundPosition: '88% 12%' }, epiano: sky(6), organ: photo(2), pad: sky(9), strings: sky(7), choir: sky(10), softChoir: sky(5), shimmer: sky(12),
  glass: sky(8), dream: sky(4), bells: sky(13), pipes: sky(11), brass: sky(0), lead: sky(3), kora: sky(2), kalimba: sky(1), sub: photo(0)
}
export const soundName = (id: HandSound): string => HAND_SOUNDS.find((s) => s.id === id)!.name
const ZONES: { id: Zone; name: string; short: string }[] = [{ id: 'low', name: 'Left', short: 'Left' }, { id: 'all', name: 'All keys', short: 'All' }, { id: 'high', name: 'Right', short: 'Right' }]

const EFFECT: Record<Effect, { name: string; title: string }> = {
  space: { name: 'Space', title: 'The room around the sound, from close to a cathedral' },
  echo: { name: 'Echo', title: 'Repeats in time with the song' },
  width: { name: 'Width', title: 'Spreads the sound from side to side' },
  warmth: { name: 'Warmth', title: 'Rounder and thicker, like an old amplifier' }
}
const TABS = ['Sound', 'Effects', 'Rhythm'] as const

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
}

/** Four layers side by side, each a picture and a fader. Tapping a picture opens that layer. */
export function LayerDesk({ scene, levels, split, grand, onLayer, onSplit, onHear }: Props) {
  const [open, setOpen] = useState<number | null>(null)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Sound')
  if (open !== null) {
    const layer = scene.layers[open]
    const set = (patch: Partial<HandLayer>): void => { if (layer) onLayer(open, { ...layer, ...patch }) }
    const pick = (sound: HandSound): void => {
      onLayer(open, layer ? { ...layer, sound } : newLayer(sound))
      onHear()
    }
    return (
      <section className="mus-panel ks-desk ks-picker" aria-label={`Layer ${open + 1}`}>
        <header>
          <button type="button" className="ks-back" onClick={() => setOpen(null)}><Icon name="chevron" size={17} />Layers</button>
          {layer && <strong>{soundName(layer.sound)}</strong>}
          {layer && <button type="button" className="ks-remove" onClick={() => { onLayer(open, null); setOpen(null) }}>Remove</button>}
        </header>
        {layer && <div className="mus-segments ks-tabs" role="tablist" aria-label="Layer settings">
          {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}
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
        {(!layer || tab === 'Sound') && <div className="ks-covers" role="radiogroup" aria-label="Sound">
          {HAND_SOUNDS.map((s) => <button key={s.id} type="button" role="radio" aria-checked={layer?.sound === s.id} style={ART[s.id]} onClick={() => pick(s.id)}><strong>{s.id === 'concert' && layer?.sound === 'concert' && grand ? (grand === 'loading' ? 'Loading…' : 'Not found') : s.name}</strong></button>)}
        </div>}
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
    <section className="mus-panel ks-desk" aria-label="Layers">
      {scene.layers.map((l, i) => l ? (
        <div key={i} className="ks-strip" data-quiet={levels[i] < 0.02}>
          <button type="button" className="ks-art" style={ART[l.sound]} aria-label={`Layer ${i + 1}: ${soundName(l.sound)}. Change`} title="Change this sound" onClick={() => { setTab('Sound'); setOpen(i) }}>
            {l.rise && <Icon name="wave" size={16} />}
            {l.pattern !== 'hold' && <span title={`Rhythm: ${PATTERNS.find((p) => p.id === l.pattern)!.name}`}><Icon name="metronome" size={16} /></span>}
          </button>
          <strong>{soundName(l.sound)}</strong>
          <span className="ks-fader" style={{ '--at': l.level, '--now': levels[i] } as CSSProperties}>
            <input type="range" aria-label={`${soundName(l.sound)} level`} min={0} max={1} step={0.01} value={l.level} onChange={(e) => onLayer(i, { ...l, level: Number(e.target.value) })} />
          </span>
          <button type="button" className="ks-zone" data-zone={l.zone} aria-label={`${soundName(l.sound)} plays: ${ZONES.find((z) => z.id === l.zone)!.name}. Change`} title="All keys, left hand or right hand"
            onClick={() => onLayer(i, { ...l, zone: l.zone === 'all' ? 'low' : l.zone === 'low' ? 'high' : 'all' })}>{ZONES.find((z) => z.id === l.zone)!.short}</button>
        </div>
      ) : (
        <button key={i} type="button" className="ks-empty" aria-label={`Add layer ${i + 1}`} onClick={() => setOpen(i)}><Icon name="plus" size={22} />Add</button>
      ))}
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
