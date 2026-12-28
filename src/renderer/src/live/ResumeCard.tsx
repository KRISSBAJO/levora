import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ago, type Moment } from '@shared/moment'
import { keyLabel } from '@shared/band/flow'
import { Icon } from '../components/Icon'
import { sectionName } from './moment'
import './safetyNet.css'

/** Levora died mid-song. The room is waiting: one big button, already on the right section. */
export function ResumeCard({ moment: m, onResume, onForget }: {
  moment: Moment
  onResume(section: number, how: 'play' | 'count-in' | 'pad'): void
  onForget(): void
}) {
  const [at, choose] = useState(m.section)
  const go = useRef<HTMLButtonElement>(null)
  useEffect(() => go.current?.focus(), [])
  const name = sectionName(m.sections, at)
  return (
    <div className="sc-back" role="alertdialog" aria-modal="true" aria-label="Pick up where you were" onKeyDown={(e) => e.stopPropagation()}>
      <div className="rc">
        <p className="rc-when"><Icon name="alert" size={15} /> Levora stopped unexpectedly, {ago(m.at)}</p>
        <h2>{m.title || 'Free play'}</h2>
        <div className="rc-map" role="group" aria-label="Start from">
          {m.sections.map((s, i) => (
            <button key={i} type="button" aria-pressed={i === at} data-was={i === m.section} title={sectionName(m.sections, i)} onClick={() => choose(i)} style={{ flexGrow: s.bars, '--rise': s.intensity } as CSSProperties}>
              <i aria-hidden="true" /><span>{sectionName(m.sections, i)}</span>
            </button>
          ))}
        </div>
        {m.pad && <button ref={go} type="button" className="rc-go" onClick={() => onResume(at, 'pad')}><Icon name="wave" size={26} /> Bring back the pad in {keyLabel(m.pad)}</button>}
        <button ref={m.pad ? undefined : go} type="button" className={m.pad ? 'rc-second' : 'rc-go'} onClick={() => onResume(at, 'play')}><Icon name="play" size={m.pad ? 18 : 26} className="fill-current" /> {m.pad ? 'Play' : 'Resume'} from {name}</button>
        <div className="rc-more">
          <button type="button" onClick={() => onResume(at, 'count-in')}><Icon name="metronome" size={17} /> Count in first</button>
          <button type="button" onClick={onForget}>Not now</button>
        </div>
      </div>
    </div>
  )
}
