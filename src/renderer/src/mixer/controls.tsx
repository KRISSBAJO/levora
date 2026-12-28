import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { FADER_MIN_DB, dbToFader, faderToDb, formatDb } from '@shared/mixer'

const clamp = (v: number): number => Math.min(1, Math.max(0, v))

/**
 * Dragging moves a control from where it is, so touching it never makes the
 * sound jump. `travel` is how far to drag for the whole range, in pixels.
 */
function useDrag(position: number, travel: () => number, sideways: boolean, onMove: (p: number) => void) {
  const from = useRef<{ x: number; y: number; at: number } | null>(null)
  const end = (): void => {
    from.current = null
  }
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.currentTarget.querySelector('input')?.focus({ preventScroll: true })
      from.current = { x: e.clientX, y: e.clientY, at: position }
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // The pointer has already gone: the drag simply ends when it leaves.
      }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const f = from.current
      if (f) onMove(clamp(f.at + (f.y - e.clientY + (sideways ? e.clientX - f.x : 0)) / Math.max(1, travel())))
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end
  }
}

/** A rotary knob: drag up or right to turn it up, double-click to reset. */
export function Knob({ label, name, value, min, max, step, format, onChange, reset, center, size = 58 }: {
  label: string
  /** Shown under the knob; the label if left out, nothing if null. */
  name?: string | null
  value: number
  min: number
  max: number
  step: number
  format(v: number): string
  onChange(v: number): void
  reset?: number
  /** The arc grows from the middle (pan). */
  center?: boolean
  size?: number
}) {
  const p = clamp((value - min) / (max - min))
  const snap = (v: number): number => Number((min + Math.round((v - min) / step) * step).toFixed(4))
  const drag = useDrag(p, () => 170, true, (q) => onChange(snap(min + q * (max - min))))
  const from = center ? 0.5 : 0
  return (
    <label className="desk-knob" title={reset === undefined ? label : `${label}. Double-click to reset`} onClick={(e) => e.preventDefault()}>
      <span
        className="desk-dial"
        style={{ width: size, height: size, '--turn': `${-135 + p * 270}deg` } as CSSProperties}
        {...drag}
        onDoubleClick={() => reset !== undefined && onChange(reset)}
      >
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M9.150 38.850A21 21 0 1 1 38.850 38.850" pathLength={100} />
          <path className="on" d="M9.150 38.850A21 21 0 1 1 38.850 38.850" pathLength={100} strokeDasharray={`0 ${Math.min(from, p) * 100} ${Math.abs(p - from) * 100} 200`} />
        </svg>
        <i />
        <input type="range" aria-label={label} aria-valuetext={format(value)} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </span>
      {name !== null && <span className="desk-knob-name">{name ?? label}</span>}
      {name !== null && <output>{format(value)}</output>}
    </label>
  )
}

/** A long-throw fader with a console's travel. */
export function Fader({ label, db, maxDb, onChange, meter }: { label: string; db: number; maxDb: number; onChange(db: number): void; meter?: ReactNode }) {
  const lane = useRef<HTMLDivElement>(null)
  const p = dbToFader(db, maxDb)
  const drag = useDrag(p, () => (lane.current?.clientHeight ?? 200) - 30, false, (q) => onChange(Math.round(faderToDb(q, maxDb) * 2) / 2))
  const zero = dbToFader(0, maxDb)
  return (
    <div className="desk-lane">
      <div className="desk-fader" ref={lane} title="Drag to change. Double-click for 0 dB" {...drag} onDoubleClick={() => onChange(0)}>
        {[0, -6, -12, -24, -40].map((d) => <i key={d} data-zero={d === 0} style={{ bottom: `calc(15px + (100% - 30px) * ${d === 0 ? zero : dbToFader(d, maxDb)})` }} />)}
        <b style={{ bottom: `calc((100% - 30px) * ${p})` }} />
        <input
          type="range" aria-label={label} aria-valuetext={`${formatDb(db)} dB`} aria-orientation="vertical"
          min={FADER_MIN_DB} max={maxDb} step={0.5} value={Math.max(FADER_MIN_DB, db)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
      {meter}
    </div>
  )
}
