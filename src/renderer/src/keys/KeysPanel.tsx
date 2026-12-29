import { useState, type CSSProperties } from 'react'
import type { HandLayer } from '@shared/band/handPanel'
import { MOVES, PATTERNS, type MoveId, type PatternId } from '@shared/band/handPlay'
import { STOPS, flipStop, hasStop } from '@shared/band/stops'
import { Knob } from './controls'
import { ORGAN, SYNTH, organTabs, rectOf, synthSpots, type View } from './pianoView'

/** What the player can turn on the synth, in the order of its knobs. */
const DIALS = [
  { id: 'bright', name: 'Bright', about: 'From dark and round to open and biting' },
  { id: 'attack', name: 'Soft start', about: 'From struck at once to swelling in slowly' },
  { id: 'release', name: 'Ring on', about: 'How long it carries on after you let go' },
  { id: 'glide', name: 'Glide', about: 'Notes slide from one to the next' },
  { id: 'space', name: 'Space', about: 'The room around the sound' },
  { id: 'echo', name: 'Echo', about: 'Repeats in time with the song' },
  { id: 'width', name: 'Width', about: 'Spreads the sound from side to side' },
  { id: 'warmth', name: 'Warmth', about: 'Rounder and thicker, like an old amplifier' }
] as const
const LEFT: MoveId[] = ['breathe', 'pulse', 'chop', 'open', 'sway']
const RIGHT: PatternId[] = ['roll', 'ripple', 'wave', 'pulse', 'highlife']

export interface PanelProps {
  kind: 'organ' | 'synth'
  layer: HandLayer
  name: string
  /** The organ's speaker turns fast. */
  swirl: boolean
  onSwirl(): void
  onLayer(patch: Partial<HandLayer>): void
}
/** How every tab, knob and button stands, for the picture. */
export const panelValues = ({ kind, layer, swirl }: Pick<PanelProps, 'kind' | 'layer' | 'swirl'>): number[] =>
  kind === 'organ' ? [...STOPS.map((_, i) => Number(hasStop(layer.stops, i))), Number(swirl)]
    : [...DIALS.map((d) => layer[d.id]), ...LEFT.map((m) => Number(layer.move === m)), ...RIGHT.map((p) => Number(layer.pattern === p))]

/** The controls on the instrument behind the keys: clear glass over the drawn ones, with their names. */
export function KeysPanel({ kind, layer, name, swirl, onSwirl, onLayer, view, w, h, whites }: PanelProps & { view: View; w: number; h: number; whites: number }) {
  const [last, setLast] = useState<(typeof DIALS)[number] | null>(null)
  const at = (on: typeof ORGAN, x: number, y: number, z: number, wide: number, deep: number): CSSProperties => {
    const r = rectOf(view, w, h, on, whites / 2, x, y, z, wide, deep)
    return { left: r.x, top: r.y, width: r.w, height: r.h }
  }
  if (kind === 'organ') return (
    <div className="kb-panel" role="group" aria-label="Organ stops">
      {organTabs(whites).map((t, i) => {
        const stop = STOPS[i]
        const on = stop ? hasStop(layer.stops, i) : swirl
        return <button key={i} type="button" className="kb-stop" data-red={i === 4 || i === 6 || i === 7} aria-pressed={on} aria-label={stop ? stop.name : 'Swirl'} style={at(ORGAN, t.x, 0.6, t.z, t.wide, t.deep)}
          title={stop ? `${stop.feet} foot pipes` : 'The speaker spins fast'} onClick={() => (stop ? onLayer({ stops: flipStop(layer.stops, i) }) : onSwirl())}>
          <b>{stop ? `${stop.feet}′` : '≋'}</b><span>{stop ? stop.name : 'Swirl'}</span></button>
      })}
    </div>
  )
  const { wide, dials, buttons } = synthSpots(whites)
  const press = (key: string, label: string, title: string, on: boolean, i: number, act: () => void) =>
    <button key={key} type="button" className="kb-key" aria-pressed={on} title={title} style={at(SYNTH, buttons[i].x, 0.7, buttons[i].z, buttons[i].wide, 1.15)} onClick={act}>{label}</button>
  return (
    <div className="kb-panel" role="group" aria-label="Synth controls">
      {DIALS.map((d, i) => <div key={d.id} className="kb-dial" style={at(SYNTH, dials[i].x, 1, dials[i].z, dials[i].r * 2.5, dials[i].r * 2.5)}>
        <Knob label={d.name} title={d.about} value={layer[d.id]} onChange={(v) => { setLast(d); onLayer({ [d.id]: v }) }} /></div>)}
      <div className="kb-glass" style={at(SYNTH, 0, 0.7, -0.4, wide, 5.2)} aria-hidden="true"><strong>{last ? last.name : name}</strong>{last && <span>{Math.round(layer[last.id] * 100)}</span>}</div>
      {LEFT.map((m, i) => { const x = MOVES.find((y) => y.id === m)!; return press(m, x.name, x.about, layer.move === m, i, () => onLayer({ move: layer.move === m ? 'still' : m })) })}
      {RIGHT.map((p, i) => { const x = PATTERNS.find((y) => y.id === p)!; return press(`r${p}`, x.name === 'Pulse' ? 'Repeat' : x.name, 'Plays the keys you hold in this rhythm', layer.pattern === p, i + 5, () => onLayer({ pattern: layer.pattern === p ? 'hold' : p })) })}
    </div>
  )
}
