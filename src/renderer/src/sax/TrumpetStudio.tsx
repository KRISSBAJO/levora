import { TRUMPETS, type TrumpetId } from '@shared/band/sax'
import { TRUMPET_EFFECTS, TRUMPET_PHRASES, TRUMPET_SOUNDS, valves } from '@shared/band/trumpet'
import type { RouteId } from '../navigation'
import { WindStudio, type WindKit } from './WindStudio'

const KIT: WindKit = {
  title: 'Trumpet Studio', who: 'trumpet', store: 'levora.trumpetStudio', choice: 'Trumpet', icon: 'trumpet', one: 'trumpet', many: 'trumpets',
  horns: TRUMPETS, sounds: TRUMPET_SOUNDS, phrases: TRUMPET_PHRASES, effects: TRUMPET_EFFECTS,
  dress: (setup) => setup.sax + (setup.effects.wah.on ? '+wah' : ''),
  look: {
    name: 'Trumpet', reach: 4.4,
    worker: () => new Worker(new URL('./trumpet.worker.ts', import.meta.url), { type: 'module' }),
    fingers: (id, midi) => ({ valves: valves(id as TrumpetId, midi) }),
    // Tapping the bell changes what is in it.
    bell: (v, x, y) => { const X = x / v.unit, Y = (v.h / 2 - y) / v.unit - v.axis; return X < v.left + 1.9 * v.scale && Y > 0.75 * v.scale && Y < 4.8 * v.scale },
    flat: ({ left, right, scale: s }) => <>
      <path className="ss-neck" strokeWidth={0.55 * s} d={`M${right + 2 * s} ${-2.5 * s}H${left + 4 * s}a${1.35 * s} ${1.35 * s} 0 0 0 0 ${2.7 * s}H${right - 1.4 * s}a${1.35 * s} ${1.35 * s} 0 0 0 0 ${-2.7 * s}`} />
      <path className="ss-tube" d={`M${left - 0.3 * s} ${-4.5 * s}Q${left + 0.6 * s} ${-2.9 * s} ${left + 6 * s} ${-2.8 * s}V${-2.2 * s}Q${left + 0.6 * s} ${-2.1 * s} ${left - 0.3 * s} ${-0.5 * s}Z`} />
      {[-1, 0, 1].map((i) => <rect key={i} className="ss-tube" x={(left + right) / 2 + (i - 0.1) * 1.06 * s} y={-3.6 * s} width={0.84 * s} height={4.2 * s} rx={0.12 * s} />)}
    </>
  }
}
export function TrumpetStudio({ onNavigate }: { onNavigate(id: RouteId): void }) {
  return <WindStudio kit={KIT} onNavigate={onNavigate} />
}
