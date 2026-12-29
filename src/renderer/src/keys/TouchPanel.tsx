import { useEffect, useRef, type CSSProperties } from 'react'
import { TOUCHES, touched, type HandPanel, type Touch } from '@shared/band/handPanel'
import { Icon } from '../components/Icon'
import { Knob } from './controls'

/** How loud a note comes out, for how hard it is played. */
const curve = (t: Touch): string => Array.from({ length: 21 }, (_, i) => `${i ? 'L' : 'M'}${4 + i * 2} ${(30 - touched(i / 20, t) * 26).toFixed(1)}`).join('')

/** How the keys and pedal respond, opened over the keyboard. */
export function TouchPanel({ panel, lift, grand, onChange, onFaders, onClose }: { panel: HandPanel; lift: number; grand: boolean; onChange(patch: Partial<HandPanel>): void; onFaders(): void; onClose(): void }) {
  const first = useRef<HTMLElement>(null)
  useEffect(() => first.current?.focus(), [])
  return (
    <section ref={first} tabIndex={-1} className="ks-touch" aria-label="Touch" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="ks-curves" role="radiogroup" aria-label="Keyboard touch">
        {TOUCHES.map((t) => <button key={t.id} type="button" role="radio" aria-checked={panel.touch === t.id} title={t.about} onClick={() => onChange({ touch: t.id })}>
          <svg viewBox="0 0 48 34" aria-hidden="true"><path d={curve(t.id)} /></svg>{t.name}</button>)}
      </div>
      <div className="ks-foot" role="meter" aria-label="Sustain pedal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lift * 100)} style={{ '--lift': lift } as CSSProperties} title="Where your pedal is. A pedal that sends its whole travel can rest half way.">
        <i /><span>{lift === 0 ? 'Pedal up' : lift === 1 ? 'Pedal down' : 'Half pedal'}</span>
      </div>
      <div className="ks-grandly" data-off={!grand} title={grand ? undefined : 'Heard with the Concert grand'}>
        <Knob small label="Ringing" title="How much the other strings sing along with what you play" value={panel.strings} onChange={(strings) => onChange({ strings })} />
        <Knob small label="Key noise" title="The soft sound of the keys and the pedal" value={panel.noise} onChange={(noise) => onChange({ noise })} />
      </div>
      <button type="button" className="ks-tofaders" title="Use the faders and knobs on your keyboard" onClick={onFaders}><Icon name="sliders" size={22} />Faders</button>
      <button type="button" className="ks-shut" aria-label="Close touch" onClick={onClose}><Icon name="plus" size={18} /></button>
    </section>
  )
}
