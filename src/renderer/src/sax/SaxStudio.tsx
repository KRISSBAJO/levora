import { EFFECTS, PHRASES, SAXES, SOUNDS, fingering, type SaxId } from '@shared/band/sax'
import type { RouteId } from '../navigation'
import { WindStudio, type WindKit } from './WindStudio'

const KIT: WindKit = {
  title: 'Sax Studio', who: 'sax', store: 'levora.saxStudio', choice: 'Saxophone', icon: 'sax', one: 'saxophone', many: 'saxophones',
  horns: SAXES, sounds: SOUNDS, phrases: PHRASES, effects: EFFECTS,
  look: {
    name: 'Saxophone', reach: 2.5,
    worker: () => new Worker(new URL('./sax.worker.ts', import.meta.url), { type: 'module' }),
    fingers: (id, midi) => fingering(id as SaxId, midi),
    flat: ({ left, right, scale: s }) => <>
      <path className="ss-tube" d={`M${right} ${-0.38 * s}L${left} ${-0.9 * s}C${left - 3.4 * s} ${-0.9 * s} ${left - 3.4 * s} ${-4.4 * s} ${left} ${-4.4 * s}L${left + 4 * s} ${-5.6 * s}L${left + 4.6 * s} ${-1.7 * s}L${left} ${-2.3 * s}C${left - 0.7 * s} ${-2.3 * s} ${left - 0.7 * s} ${0.9 * s} ${left} ${0.9 * s}L${right} ${0.38 * s}Z`} />
      <path className="ss-neck" strokeWidth={0.55 * s} d={`M${right} 0q${2.2 * s} 0 ${2.9 * s} ${2 * s}`} />
    </>
  }
}
export function SaxStudio({ onNavigate }: { onNavigate(id: RouteId): void }) {
  return <WindStudio kit={KIT} onNavigate={onNavigate} />
}
