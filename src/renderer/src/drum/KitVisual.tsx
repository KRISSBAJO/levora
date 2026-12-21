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

const NAME = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.name])) as Record<InstrumentId, string>

interface Props {
  kit: Kit
  selected: InstrumentId
  /** Pieces that were just hit, for the flash. */
  hits: Partial<Record<InstrumentId, number>>
  onHit(id: InstrumentId, velocity: number): void
  onSelect(id: InstrumentId): void
  onDrop(id: InstrumentId, e: DragEvent): void
}

/**
 * The kit seen from the congregation. Every piece is a button: click or tap
 * to hear it (the centre plays louder than the edge, like a real drum),
 * drop WAV files on it to give it new sounds.
 */
export function KitVisual({ kit, selected, hits, onHit, onSelect, onDrop }: Props) {
  const [dragOver, setDragOver] = useState<InstrumentId | null>(null)

  const piece = (id: InstrumentId, label: { x: number; y: number }, children: ReactNode) => {
    const custom = kit.instruments[id].layers.reduce((n, l) => n + l.samples.length, 0)
    const lit = hits[id] !== undefined
    const isSel = selected === id
    return (
      <g
        key={id}
        role="button"
        tabIndex={0}
        aria-label={`${NAME[id]}${custom ? `, ${custom} sample${custom === 1 ? '' : 's'}` : ', built-in sound'}`}
        aria-pressed={isSel}
        data-piece={id}
        className={`piece cursor-pointer outline-none ${isSel ? 'is-selected' : ''} ${lit ? 'is-hit' : ''} ${
          dragOver === id ? 'is-drop' : ''
        }`}
        onPointerDown={(e: PointerEvent<SVGGElement>) => {
          e.preventDefault()
          onSelect(id)
          onHit(id, velocityFrom(e))
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect(id)
            onHit(id, 0.85)
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
          setDragOver(id)
        }}
        onDragLeave={() => setDragOver((d) => (d === id ? null : d))}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(null)
          onSelect(id)
          onDrop(id, e)
        }}
      >
        {children}
        <text x={label.x} y={label.y} textAnchor="middle" className="piece-label">
          {NAME[id]}
          <tspan className="piece-key" dx={6}>
            {PLAY_KEYS[id]}
          </tspan>
        </text>
        {custom > 0 && <circle cx={label.x} cy={label.y + 10} r={4} className="piece-custom" />}
      </g>
    )
  }

  return (
    <svg viewBox="0 0 1100 610" className="kit-visual h-full w-full select-none" aria-label="Drum kit" role="group">
      <style>{KIT_CSS}</style>

      {/* floor */}
      <ellipse cx={560} cy={585} rx={520} ry={18} className="floor" />

      {/* stands, behind everything */}
      <g className="stand">
        <path d="M150 268 V575 M120 575 L150 548 L180 575" />
        <path d="M260 140 V575 M232 575 L260 552 L288 575" />
        <path d="M420 100 L470 200" />
        <path d="M830 130 V300" />
        <path d="M985 240 V575 M957 575 L985 552 L1013 575" />
        <path d="M300 400 V575 M272 575 L300 552 L328 575" />
        <path d="M515 168 V230" />
      </g>

      {/* Cymbals */}
      {piece('crash', { x: 260, y: 182 }, <Cymbal cx={260} cy={132} rx={108} tilt={-7} />)}
      {piece('splash', { x: 420, y: 130 }, <Cymbal cx={420} cy={94} rx={56} tilt={-4} />)}
      {piece('crash2', { x: 830, y: 172 }, <Cymbal cx={830} cy={122} rx={116} tilt={7} />)}
      {piece('ride', { x: 985, y: 288 }, <Cymbal cx={985} cy={236} rx={112} tilt={5} />)}

      {/* Hi-hat: closed pair, the lifted top cymbal for open, the pedal on the floor */}
      {piece(
        'hatOpen',
        { x: 150, y: 196 },
        <g>
          <ellipse cx={150} cy={222} rx={84} ry={10} className="cymbal ghost" />
          <ellipse cx={150} cy={222} rx={84} ry={20} className="hit-area" />
        </g>
      )}
      {piece(
        'hatClosed',
        { x: 150, y: 304 },
        <g>
          <ellipse cx={150} cy={262} rx={86} ry={10} className="cymbal" />
          <ellipse cx={150} cy={253} rx={86} ry={10} className="cymbal" />
          <ellipse cx={150} cy={252} rx={14} ry={4} className="bell" />
          <ellipse cx={150} cy={258} rx={88} ry={22} className="hit-area" />
        </g>
      )}
      {piece(
        'hatPedal',
        { x: 150, y: 545 },
        <g>
          <rect x={122} y={560} width={56} height={16} rx={5} className="pedal" />
          <rect x={112} y={552} width={76} height={30} className="hit-area" />
        </g>
      )}

      {/* Rack toms and cowbell */}
      {piece('tomHigh', { x: 430, y: 176 }, <Drum cx={430} top={200} w={118} h={74} />)}
      {piece('tomMid', { x: 600, y: 176 }, <Drum cx={600} top={200} w={128} h={78} />)}
      {piece(
        'cowbell',
        { x: 515, y: 128 },
        <g>
          <path d="M498 140 L532 140 L540 176 L490 176 Z" className="metal" />
          <rect x={486} y={136} width={58} height={44} className="hit-area" />
        </g>
      )}

      {/* Kick: the front head faces the congregation */}
      {piece(
        'kick',
        { x: 515, y: 588 },
        <g>
          <circle cx={515} cy={420} r={146} className="shell" />
          <circle cx={515} cy={420} r={132} className="head" />
          <circle cx={515} cy={420} r={48} className="port" />
          <path
            d="M455 420 h18 l10 -24 l16 48 l14 -64 l12 44 h30"
            className="mark"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* Snare: head = snare, rim = cross-stick */}
      {piece(
        'snare',
        { x: 300, y: 455 },
        <g>
          <path d="M220 360 V412 A80 16 0 0 0 380 412 V360" className="shell" />
          <ellipse cx={300} cy={360} rx={70} ry={13} className="head" />
          <ellipse cx={300} cy={360} rx={64} ry={10} className="hit-area" />
        </g>
      )}
      {piece(
        'rim',
        { x: 300, y: 336 },
        <g>
          <ellipse cx={300} cy={360} rx={80} ry={16} className="rim" />
        </g>
      )}

      {/* Floor tom */}
      {piece('tomFloor', { x: 770, y: 548 }, <Drum cx={770} top={360} w={158} h={150} legs />)}

      {/* Hand percussion */}
      {piece(
        'tambourine',
        { x: 925, y: 548 },
        <g>
          <circle cx={925} cy={480} r={42} className="tamb" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2
            return <rect key={i} x={925 + Math.cos(a) * 42 - 7} y={480 + Math.sin(a) * 42 - 4} width={14} height={8} rx={3} className="jingle" />
          })}
          <circle cx={925} cy={480} r={50} className="hit-area" />
        </g>
      )}
      {piece(
        'shaker',
        { x: 1045, y: 548 },
        <g>
          <rect x={1022} y={438} width={46} height={86} rx={23} className="shaker" />
          <rect x={1016} y={432} width={58} height={98} className="hit-area" />
        </g>
      )}
    </svg>
  )
}

function Cymbal({ cx, cy, rx, tilt }: { cx: number; cy: number; rx: number; tilt: number }) {
  return (
    <g transform={`rotate(${tilt} ${cx} ${cy})`}>
      <ellipse cx={cx} cy={cy} rx={rx} ry={rx * 0.11} className="cymbal" />
      <ellipse cx={cx} cy={cy - 2} rx={rx * 0.16} ry={rx * 0.05} className="bell" />
      <ellipse cx={cx} cy={cy} rx={rx + 6} ry={Math.max(20, rx * 0.22)} className="hit-area" />
    </g>
  )
}

function Drum({ cx, top, w, h, legs }: { cx: number; top: number; w: number; h: number; legs?: boolean }) {
  const x = cx - w / 2
  const ry = w * 0.12
  return (
    <g>
      {legs && <path d={`M${x + 12} ${top + h} L${x} 575 M${x + w - 12} ${top + h} L${x + w} 575`} className="stand" />}
      <path d={`M${x} ${top} V${top + h} A${w / 2} ${ry} 0 0 0 ${x + w} ${top + h} V${top}`} className="shell" />
      <ellipse cx={cx} cy={top} rx={w / 2} ry={ry} className="head" />
      <ellipse cx={cx} cy={top} rx={w / 2 + 4} ry={ry + 4} className="hoop" />
      <rect x={x - 6} y={top - ry - 6} width={w + 12} height={h + ry * 2 + 12} className="hit-area" />
    </g>
  )
}

/** Louder in the middle of a drum, softer at the edge. */
function velocityFrom(e: PointerEvent<SVGGElement>): number {
  const r = e.currentTarget.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return 0.85
  const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2)
  const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2)
  const dist = Math.min(1, Math.hypot(dx, dy))
  return Math.round((1 - dist * 0.5) * 100) / 100
}

const KIT_CSS = `
.kit-visual .floor { fill: var(--raised); opacity: .6 }
.kit-visual .stand, .kit-visual .stand path { fill: none; stroke: var(--line); stroke-width: 4; stroke-linecap: round }
.kit-visual .shell { fill: var(--raised); stroke: var(--line); stroke-width: 2 }
.kit-visual .head { fill: var(--surface); stroke: var(--muted); stroke-opacity: .5; stroke-width: 1.5 }
.kit-visual .hoop { fill: none; stroke: var(--muted); stroke-opacity: .35; stroke-width: 2 }
.kit-visual .port { fill: var(--bg); stroke: var(--line); stroke-width: 2 }
.kit-visual .mark { stroke: var(--accent); stroke-width: 5; opacity: .8 }
.kit-visual .rim { fill: none; stroke: var(--muted); stroke-opacity: .55; stroke-width: 9 }
.kit-visual .cymbal { fill: color-mix(in srgb, var(--accent) 30%, var(--raised)); stroke: color-mix(in srgb, var(--accent) 70%, var(--line)); stroke-width: 1.5 }
.kit-visual .cymbal.ghost { fill: none; stroke-dasharray: 6 6 }
.kit-visual .bell { fill: color-mix(in srgb, var(--accent) 55%, var(--raised)) }
.kit-visual .metal, .kit-visual .pedal { fill: var(--raised); stroke: var(--muted); stroke-opacity: .6; stroke-width: 2 }
.kit-visual .tamb { fill: none; stroke: var(--muted); stroke-opacity: .7; stroke-width: 10 }
.kit-visual .jingle { fill: color-mix(in srgb, var(--accent) 45%, var(--raised)) }
.kit-visual .shaker { fill: var(--raised); stroke: var(--muted); stroke-opacity: .6; stroke-width: 2 }
.kit-visual .hit-area { fill: transparent }
.kit-visual .piece-label { fill: var(--muted); font-size: 15px; font-weight: 600; pointer-events: none }
.kit-visual .piece-key { fill: var(--muted); opacity: .55; font-size: 12px }
.kit-visual .piece-custom { fill: var(--accent) }
.kit-visual .piece > *:not(text) { transition: filter .12s, opacity .12s }
.kit-visual .piece:hover > *:not(text) { filter: brightness(1.15) }
.kit-visual .piece.is-selected .piece-label { fill: var(--accent) }
.kit-visual .piece.is-selected .head, .kit-visual .piece.is-selected .cymbal, .kit-visual .piece.is-selected .rim,
.kit-visual .piece.is-selected .metal, .kit-visual .piece.is-selected .tamb, .kit-visual .piece.is-selected .shaker,
.kit-visual .piece.is-selected .pedal { stroke: var(--accent); stroke-opacity: 1 }
.kit-visual .piece.is-hit > *:not(text) { filter: brightness(1.7) drop-shadow(0 0 10px var(--accent)) }
.kit-visual .piece.is-drop > *:not(text) { filter: drop-shadow(0 0 8px var(--accent)) }
.kit-visual .piece:focus-visible .piece-label { text-decoration: underline }
`
