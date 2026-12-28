import { useState, type DragEvent, type PointerEvent, type ReactNode } from 'react'
import { INSTRUMENTS, type InstrumentId, type Kit } from '@shared/kit'

/** Keys that play each piece in the Drum Studio. */
export const PLAY_KEYS: Record<InstrumentId, string> = {
  hatClosed: 'Q',
  hatOpen: 'W',
  hatPedal: 'A',
  snare: 'S',
  rim: 'D',
  kick: 'X',
  tomHigh: 'F',
  tomMid: 'G',
  tomFloor: 'H',
  crash: 'E',
  splash: 'R',
  crash2: 'T',
  ride: 'Y',
  cowbell: 'J',
  tambourine: 'K',
  shaker: 'L'
}

export const NAME = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.name])) as Record<InstrumentId, string>
/** Short enough for a pad. */
const SHORT: Partial<Record<InstrumentId, string>> = {
  rim: 'Rim', hatClosed: 'Closed hat', hatOpen: 'Open hat', hatPedal: 'Hat pedal', tomMid: 'Mid tom'
}
const ORDER: InstrumentId[] = [
  'kick', 'snare', 'rim', 'tomHigh', 'tomMid', 'tomFloor', 'hatClosed', 'hatOpen',
  'hatPedal', 'crash', 'crash2', 'ride', 'splash', 'cowbell', 'tambourine', 'shaker'
]

interface Props {
  kit: Kit
  selected: InstrumentId
  /** Pieces that were just hit, for the flash. */
  hits: Partial<Record<InstrumentId, number>>
  onHit(id: InstrumentId, velocity: number): void
  onDrop(id: InstrumentId, e: DragEvent): void
}

/** Every piece of the kit as a picture: tap to hear and choose it, drop WAV files on it to change its sound. */
export function KitPads({ kit, selected, hits, onHit, onDrop }: Props) {
  const [over, setOver] = useState<InstrumentId | null>(null)
  return (
    <div className="ds-pads" role="group" aria-label="Drum kit">
      {ORDER.map((id) => {
        const own = kit.instruments[id].layers.reduce((n, l) => n + l.samples.length, 0)
        return (
          <button
            key={id}
            type="button"
            aria-label={`${NAME[id]}, ${own ? `${own} sound${own === 1 ? '' : 's'} of your own` : 'built-in sound'}`}
            title={`${NAME[id]} (key ${PLAY_KEYS[id]})`}
            aria-pressed={selected === id}
            data-hit={hits[id] !== undefined}
            data-over={over === id}
            // On the way down, so it answers like a drum. Enter and Space arrive as a click with no pointer.
            onPointerDown={(e) => e.button === 0 && onHit(id, velocityFrom(e))}
            onClick={(e) => e.detail === 0 && onHit(id, 0.85)}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              setOver(id)
            }}
            onDragLeave={() => setOver((d) => (d === id ? null : d))}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              onDrop(id, e)
            }}
          >
            <DrumPicture id={id} />
            <span>{SHORT[id] ?? NAME[id]}</span>
            <kbd aria-hidden="true">{PLAY_KEYS[id]}</kbd>
            {own > 0 && <i aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}

/** Louder in the middle of a pad, softer at the edge. */
function velocityFrom(e: PointerEvent<HTMLElement>): number {
  const r = e.currentTarget.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return 0.85
  const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2)
  const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2)
  return Math.round((1 - Math.min(1, Math.hypot(dx, dy)) * 0.5) * 100) / 100
}

/* ---------- pictures, in the colours of the 3D kit ---------- */

const drum = (w: number, h: number, chrome = false): ReactNode => {
  const x = 40 - w / 2, y = 30 - h / 2, ry = w * 0.15
  return (
    <>
      <path d={`M${x} ${y}v${h}a${w / 2} ${ry} 0 0 0 ${w} 0v${-h}z`} fill={chrome ? 'url(#dp-chrome)' : 'url(#dp-wood)'} />
      <path d={`M${x} ${y + h}a${w / 2} ${ry} 0 0 0 ${w} 0`} fill="none" stroke="#d9d4cd" strokeWidth="2.4" />
      {[0.18, 0.5, 0.82].map((n) => <path key={n} d={`M${x + w * n} ${y + ry * 1.2}v${h * 0.75}`} stroke="#eee9e2" strokeWidth="1.6" opacity=".75" />)}
      <ellipse cx="40" cy={y} rx={w / 2} ry={ry} fill="#f3eee6" stroke="#c9c3ba" strokeWidth="2.2" />
    </>
  )
}
const cymbal = (rx: number, y = 24, tilt = -8): ReactNode => (
  <g transform={`rotate(${tilt} 40 ${y})`}>
    <ellipse cx="40" cy={y} rx={rx} ry={rx * 0.27} fill="url(#dp-brass)" />
    <ellipse cx="40" cy={y} rx={rx * 0.66} ry={rx * 0.17} fill="none" stroke="#8a5514" strokeOpacity=".45" />
    <ellipse cx="40" cy={y - 1.5} rx={rx * 0.2} ry={rx * 0.09} fill="#ffe2a1" />
  </g>
)
const stand = <path d="M40 24v28M30 55l10-7 10 7" stroke="#a9a39b" strokeWidth="2.4" fill="none" strokeLinecap="round" />
const stick = <path d="M20 10 58 31" stroke="#e6bd83" strokeWidth="3.6" strokeLinecap="round" />

const PICTURES: Record<InstrumentId, ReactNode> = {
  kick: (
    <>
      <path d="m20 50-5 7M60 50l5 7" stroke="#a9a39b" strokeWidth="3" strokeLinecap="round" />
      <circle cx="40" cy="30" r="26" fill="url(#dp-wood)" />
      <circle cx="40" cy="30" r="21.5" fill="#15120f" stroke="#d9d4cd" strokeWidth="2" />
      <path d="M30 26v8M35 21v18M40 25v10M45 19v22M50 26v8" stroke="#ffb75a" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  snare: drum(54, 19, true),
  rim: <>{drum(54, 19, true)}{stick}</>,
  tomHigh: drum(40, 24),
  tomMid: drum(48, 27),
  tomFloor: <><path d="M17 26v31M63 26v31" stroke="#a9a39b" strokeWidth="2.6" strokeLinecap="round" />{drum(46, 36)}</>,
  hatClosed: <>{stand}{cymbal(28, 28, 0)}{cymbal(28, 24, 0)}</>,
  hatOpen: <>{stand}{cymbal(28, 34, 0)}{cymbal(28, 17, -7)}</>,
  hatPedal: (
    <>
      <path d="M40 4v36" stroke="#a9a39b" strokeWidth="2.6" />
      <path d="m27 55 6-29h14l6 29z" fill="url(#dp-chrome)" stroke="#8f8981" strokeWidth="1.4" />
      <path d="M33 34h14M32 41h16M30 48h20" stroke="#6d6861" strokeWidth="1.8" />
    </>
  ),
  crash: <>{stand}{cymbal(34, 22, -11)}</>,
  crash2: <>{stand}{cymbal(34, 22, 11)}</>,
  ride: <>{stand}{cymbal(38, 24, 4)}</>,
  splash: <>{stand}{cymbal(21, 22, -6)}</>,
  cowbell: <><path d="M31 11h18l9 38H22z" fill="url(#dp-brass)" /><ellipse cx="40" cy="49" rx="18" ry="4.6" fill="#5b3a12" /><path d="M35 11V6h10v5" fill="none" stroke="#a9a39b" strokeWidth="2.6" /></>,
  tambourine: (
    <>
      <circle cx="40" cy="30" r="22" fill="#f3eee614" stroke="url(#dp-wood)" strokeWidth="7" />
      {Array.from({ length: 8 }, (_, i) => <ellipse key={i} cx={40 + 22 * Math.cos((i * Math.PI) / 4)} cy={30 + 22 * Math.sin((i * Math.PI) / 4)} rx="4.6" ry="3" fill="#ffd98a" stroke="#8a5514" strokeWidth=".8" />)}
    </>
  ),
  shaker: <g transform="rotate(28 40 30)"><rect x="27" y="6" width="26" height="48" rx="13" fill="url(#dp-wood)" /><path d="M27 21h26M27 39h26" stroke="#ffd98a" strokeWidth="3" /></g>
}

export function DrumPicture({ id }: { id: InstrumentId }) {
  return <svg viewBox="0 0 80 60" aria-hidden="true" className="drum-picture">{PICTURES[id]}</svg>
}

/** The colours the pictures share. Once per page. */
export function PictureColours() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        <linearGradient id="dp-wood"><stop stopColor="#6d1f0a" /><stop offset=".35" stopColor="#d4561f" /><stop offset=".55" stopColor="#ef8038" /><stop offset="1" stopColor="#7c260d" /></linearGradient>
        <linearGradient id="dp-chrome"><stop stopColor="#8b867f" /><stop offset=".35" stopColor="#f4f1ed" /><stop offset=".6" stopColor="#bdb7af" /><stop offset="1" stopColor="#7d7871" /></linearGradient>
        <linearGradient id="dp-brass"><stop stopColor="#b9771f" /><stop offset=".4" stopColor="#ffd27a" /><stop offset=".62" stopColor="#e0a03f" /><stop offset="1" stopColor="#a4641a" /></linearGradient>
      </defs>
    </svg>
  )
}
