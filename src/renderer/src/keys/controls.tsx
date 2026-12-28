import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** The big knob: drag up and down, or use the arrow keys. */
export function Knob({ value, label, small, title, onChange }: { value: number; label: string; small?: boolean; title?: string; onChange(v: number): void }) {
  const drag = useRef<{ y: number; x: number; from: number } | null>(null)
  const turn = -135 + 270 * value
  const arc = 2 * Math.PI * 44 * 0.75
  const onKey = (e: KeyboardEvent): void => {
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05, PageUp: 0.2, PageDown: -0.2, Home: -1, End: 1 }[e.key]
    if (step === undefined) return
    e.preventDefault()
    onChange(clamp(value + step, 0, 1))
  }
  return (
    <div className={small ? 'ks-knob ks-dial' : 'ks-knob'} role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
      title={title ?? 'Turn up for a fuller, brighter sound: drag up or down'} style={{ '--v': value } as CSSProperties} onKeyDown={onKey}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, x: e.clientX, from: value } }}
      onPointerMove={(e) => { const d = drag.current; if (d) onChange(clamp(d.from + (d.y - e.clientY + e.clientX - d.x) / 190, 0, 1)) }}
      onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" pathLength={arc / 0.75} strokeDasharray={`${arc} 999`} transform="rotate(135 50 50)" />
        <circle className="on" cx="50" cy="50" r="44" pathLength={arc / 0.75} strokeDasharray={`${arc * value} 999`} transform="rotate(135 50 50)" />
      </svg>
      <i style={{ transform: `rotate(${turn}deg)` }} />
      <span>{label}</span>
    </div>
  )
}

/** A wheel beside the keys. The pitch wheel springs back; the other stays where it is put. */
export function Wheel({ label, title, spring, value, onChange }: { label: string; title: string; spring?: boolean; value: number; onChange(v: number): void }) {
  const lo = spring ? -1 : 0
  const from = useRef<{ y: number; v: number } | null>(null)
  const [held, setHeld] = useState(false)
  const at = (value - lo) / (1 - lo)
  const lift = (): void => {
    if (!from.current) return
    from.current = null
    setHeld(false)
    if (spring) onChange(0)
  }
  return (
    <div className="ks-wheel" role="slider" tabIndex={0} aria-label={title} title={title} aria-orientation="vertical" aria-valuemin={lo * 100} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
      data-held={held} style={{ '--at': at } as CSSProperties}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowDown' ? -0.1 : 0
        if (!step) return
        e.preventDefault()
        onChange(clamp(value + step, lo, 1))
      }}
      onKeyUp={(e) => { if (spring && e.key.startsWith('Arrow')) onChange(0) }}
      onBlur={() => { if (spring && value) onChange(0) }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); from.current = { y: e.clientY, v: value }; setHeld(true) }}
      onPointerMove={(e) => { const f = from.current; if (f) onChange(clamp(f.v + ((f.y - e.clientY) / 90) * (spring ? 1.4 : 1), lo, 1)) }}
      onPointerUp={lift} onPointerCancel={lift}>
      <i /><span aria-hidden="true">{label}</span>
    </div>
  )
}
