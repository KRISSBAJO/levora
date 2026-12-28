import { useState, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { BandIcon, type BandIconName } from './BandIcon'

/** One choice from a few: large icon cards, or a slim row when there are no icons. */
export function Choices<T extends string>({ label, items, icons, value, onPick }: {
  label: string; items: { id: T; name: string; description: string }[]; icons?: Record<T, BandIconName>; value: T; onPick(id: T): void
}) {
  return (
    <div role="radiogroup" aria-label={label} className={icons ? 'mus-choices' : 'mus-segments'}>
      {items.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={value === s.id} title={s.description} onClick={() => onPick(s.id)}>
          {icons && <BandIcon name={icons[s.id]} size={28} />}{s.name}
        </button>
      ))}
    </div>
  )
}

/** Detail most people never need, behind one button. */
export function More({ label, children, keep = false }: { label: string; children: ReactNode; /** Closing hides it but loses nothing typed inside. */ keep?: boolean }) {
  const [open, setOpen] = useState(false)
  return <div className="mus-more"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="sliders" size={16} />{label}</button>{keep ? <div hidden={!open}>{children}</div> : open && children}</div>
}
