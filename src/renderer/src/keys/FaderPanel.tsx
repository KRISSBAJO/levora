import { useEffect, useRef, useState } from 'react'
import { LAYERS, TURNS, type Control, type Controls } from '@shared/band/handPanel'
import { Icon } from '../components/Icon'

interface Props {
  controls: Controls
  /** Hears every fader and knob that moves until the returned function is called. */
  listen(hear: (c: Control) => void): () => void
  onChange(controls: Controls): void
  onClose(): void
}
const same = (a: Control, b: Control): boolean => a.channel === b.channel && a.number === b.number

/** Teaches Levora which faders and knobs a keyboard has: move them one after another. */
export function FaderPanel({ controls, listen, onChange, onClose }: Props) {
  const [learning, setLearning] = useState<'faders' | 'knobs' | null>(null)
  const now = useRef(controls)
  now.current = controls
  const first = useRef<HTMLElement>(null)
  useEffect(() => first.current?.focus(), [])
  useEffect(() => {
    if (!learning) return
    return listen((c) => {
      const all = now.current
      if ([...all.faders, ...all.knobs].some((x) => same(x, c)) || all[learning].length >= LAYERS) return
      onChange((now.current = { ...all, [learning]: [...all[learning], c] }))
      if (now.current[learning].length === LAYERS) setLearning(null)
    })
  }, [learning, listen, onChange])
  const row = (what: 'faders' | 'knobs', name: string) => (
    <div className="ks-learn" data-on={learning === what}>
      <strong>{name}</strong>
      <div aria-label={`${name} learned: ${controls[what].length} of ${LAYERS}`} role="img">
        {Array.from({ length: LAYERS }, (_, i) => <i key={i} data-shape={what} data-known={i < controls[what].length} data-next={learning === what && i === controls[what].length}>{i + 1}</i>)}
      </div>
      <button type="button" className={learning === what ? 'ks-go' : 'ks-soft'} onClick={() => {
        if (learning === what) return setLearning(null)
        onChange((now.current = { ...controls, [what]: [] }))
        setLearning(what)
      }}>{learning === what ? 'Done' : controls[what].length ? 'Again' : 'Set up'}</button>
    </div>
  )
  return (
    <section ref={first} tabIndex={-1} className="ks-touch ks-faders" aria-label="Faders and knobs" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <p role="status">{learning ? `Move your ${learning}, one after another, from the left.` : 'Your keyboard’s own faders and knobs move the layers.'}</p>
      {row('faders', 'Faders')}
      {row('knobs', 'Knobs')}
      <div className="ks-turns" role="radiogroup" aria-label="Knobs turn"><span>Knobs turn</span>
        {TURNS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={controls.turns === t.id} onClick={() => onChange({ ...controls, turns: t.id })}>{t.name}</button>)}
      </div>
      <button type="button" className="ks-shut" aria-label="Close faders and knobs" onClick={onClose}><Icon name="plus" size={18} /></button>
    </section>
  )
}
