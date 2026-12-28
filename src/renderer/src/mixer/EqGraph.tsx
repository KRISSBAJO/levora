import { useRef, useState, type PointerEvent } from 'react'
import { EQ_HIGH_HZ, EQ_LOW_HZ, EQ_RANGE_DB, MID_FREQ_MAX, MID_FREQ_MIN, type ChannelSettings } from '@shared/mixer'

type Eq = ChannelSettings['eq']
type Band = 'low' | 'mid' | 'high'
const W = 600
const H = 190
const F0 = 30
const F1 = 18000
const RATE = 48000

const xOf = (f: number): number => (Math.log(f / F0) / Math.log(F1 / F0)) * W
const fOf = (x: number): number => F0 * Math.pow(F1 / F0, x / W)
const yOf = (db: number): number => H / 2 - (db / (EQ_RANGE_DB + 3)) * (H / 2)
const dB = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`
const hz = (v: number): string => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`)

/** What one filter does at a frequency, in dB: the same filters the mixer plays through. */
export function bandDb(kind: Band, gain: number, freq: number, at: number): number {
  if (!gain) return 0
  const A = Math.pow(10, gain / 40)
  const w0 = (2 * Math.PI * freq) / RATE
  const c = Math.cos(w0)
  const s = Math.sin(w0)
  let b: number[]
  let a: number[]
  if (kind === 'mid') {
    const al = s / 2
    b = [1 + al * A, -2 * c, 1 - al * A]
    a = [1 + al / A, -2 * c, 1 - al / A]
  } else {
    const k = 2 * Math.sqrt(A) * (s / 2) * Math.SQRT2
    const d = kind === 'low' ? 1 : -1
    b = [A * (A + 1 - d * (A - 1) * c + k), 2 * d * A * (A - 1 - d * (A + 1) * c), A * (A + 1 - d * (A - 1) * c - k)]
    a = [A + 1 + d * (A - 1) * c + k, -2 * d * (A - 1 + d * (A + 1) * c), A + 1 + d * (A - 1) * c - k]
  }
  const w = (2 * Math.PI * at) / RATE
  const power = (q: number[]): number => {
    const re = q[0] + q[1] * Math.cos(w) + q[2] * Math.cos(2 * w)
    const im = q[1] * Math.sin(w) + q[2] * Math.sin(2 * w)
    return re * re + im * im
  }
  return 10 * Math.log10(power(b) / power(a))
}

/** The tone of a channel as one curve: pull a dot up or down (the middle one also moves sideways). */
export function EqGraph({ name, eq, onChange }: { name: string; eq: Eq; onChange(eq: Eq): void }) {
  const svg = useRef<SVGSVGElement>(null)
  const [held, hold] = useState<Band | null>(null)
  const [focus, setFocus] = useState<Band | null>(null)
  const points: string[] = []
  for (let x = 0; x <= W; x += 6) {
    const f = fOf(x)
    points.push(`${x},${yOf(bandDb('low', eq.low, EQ_LOW_HZ, f) + bandDb('mid', eq.mid, eq.midFreq, f) + bandDb('high', eq.high, EQ_HIGH_HZ, f)).toFixed(1)}`)
  }
  const curve = `M${points.join('L')}`
  const nodes: Array<{ id: Band; f: number }> = [{ id: 'low', f: EQ_LOW_HZ }, { id: 'mid', f: eq.midFreq }, { id: 'high', f: EQ_HIGH_HZ }]
  const move = (e: PointerEvent<SVGSVGElement>): void => {
    if (!held || !svg.current) return
    const r = svg.current.getBoundingClientRect()
    const db = ((H / 2 - ((e.clientY - r.top) / r.height) * H) / (H / 2)) * (EQ_RANGE_DB + 3)
    const gain = Math.round(Math.min(EQ_RANGE_DB, Math.max(-EQ_RANGE_DB, db)) * 2) / 2
    const next = { ...eq, [held]: gain }
    if (held === 'mid') next.midFreq = Math.round(Math.min(MID_FREQ_MAX, Math.max(MID_FREQ_MIN, fOf(((e.clientX - r.left) / r.width) * W))))
    onChange(next)
  }
  const slider = (id: Band, label: string) => (
    <input type="range" aria-label={label} aria-valuetext={dB(eq[id])} min={-EQ_RANGE_DB} max={EQ_RANGE_DB} step={0.5} value={eq[id]}
      onFocus={() => setFocus(id)} onBlur={() => setFocus(null)} onChange={(e) => onChange({ ...eq, [id]: Number(e.target.value) })} />
  )
  return (
    <div className="desk-eq">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true"
        onPointerMove={move} onPointerUp={() => hold(null)} onPointerCancel={() => hold(null)}>
        {[100, 1000, 10000].map((f) => <line key={f} x1={xOf(f)} x2={xOf(f)} y1={0} y2={H} />)}
        <line className="mid" x1={0} x2={W} y1={H / 2} y2={H / 2} />
        <path className="fill" d={`${curve}L${W},${H / 2}L0,${H / 2}Z`} />
        <path className="curve" d={curve} />
        {nodes.map((n) => (
          <line key={n.id} className="grab" x1={xOf(n.f)} x2={xOf(n.f)} y1={yOf(eq[n.id])} y2={yOf(eq[n.id])}
            onPointerDown={(e) => { svg.current?.setPointerCapture?.(e.pointerId); hold(n.id) }}
            onDoubleClick={() => onChange({ ...eq, [n.id]: 0 })} />
        ))}
      </svg>
      {nodes.map((n) => (
        <span key={n.id} className="desk-eq-dot" data-on={held === n.id || focus === n.id} style={{ left: `${(xOf(n.f) / W) * 100}%`, top: `${(yOf(eq[n.id]) / H) * 100}%` }}>
          <em>{n.id === 'mid' ? `${hz(eq.midFreq)} · ` : ''}{dB(eq[n.id])}</em>
        </span>
      ))}
      <div className="desk-eq-names" aria-hidden="true"><span style={{ left: `${(xOf(EQ_LOW_HZ) / W) * 100}%` }}>Low</span><span style={{ left: '53%' }}>Middle</span><span style={{ left: `${(xOf(EQ_HIGH_HZ) / W) * 100}%` }}>High</span></div>
      <div className="desk-hidden" role="group" aria-label={`${name} equalizer`}>
        {slider('low', 'Low (100 Hz)')}{slider('mid', 'Mid')}
        <input type="range" aria-label="Mid frequency" aria-valuetext={hz(eq.midFreq)} min={MID_FREQ_MIN} max={MID_FREQ_MAX} step={50} value={eq.midFreq}
          onFocus={() => setFocus('mid')} onBlur={() => setFocus(null)} onChange={(e) => onChange({ ...eq, midFreq: Number(e.target.value) })} />
        {slider('high', 'High (8 kHz)')}
      </div>
    </div>
  )
}
