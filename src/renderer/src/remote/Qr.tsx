import { qrCode } from '@shared/qr'

export function Qr({ text, label }: { text: string; label?: string }) {
  const m = qrCode(text)
  const n = m.length + 8 // the quiet border a camera needs
  return (
    <svg className="team-qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} aria-hidden={!label} shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${n}v${n}H0z`} />
      <path d={m.flatMap((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')} />
    </svg>
  )
}
