import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointer, type ReactNode } from 'react'
import { Loader } from '../components/Loader'
import type { SaxZone, WindId } from '@shared/band/sax'
import type { WindMessage } from './windWorker'
import { noteX, saxView, toPixels, zoneAt, type SaxView } from './saxView'

export interface SaxHandle {
  /** Shows the fingers and the breath of a note, or their end. */
  blow(midi: number, force: number): void
  breath(force: number): void
  rest(): void
}
/** What makes one horn's picture different from another's. */
export interface WindLook {
  /** Read out for people who cannot see it. */
  name: string
  worker(): Worker
  fingers(id: WindId, midi: number): unknown
  /** Drawn when the 3D one cannot be. */
  flat(v: SaxView): ReactNode
  /** How far from the row of notes a finger still plays them. */
  reach: number
  /** Whether a finger is on the bell rather than on the notes. */
  bell?(v: SaxView, x: number, y: number): boolean
}
interface Props {
  look: WindLook
  sax: WindId
  /** How it is dressed; the horn itself, unless more hangs on it. */
  dress?: string
  tint: string
  zones: SaxZone[]
  /** A finger touched the horn, slid to another note, blew harder or softer, or left. */
  onPress(midi: number, force: number): void
  onSlide(midi: number): void
  onBreath(force: number): void
  onLift(): void
  onBell?(): void
}
type Call = Extract<WindMessage, { call: unknown }>['call']
/** How hard a plain touch blows. */
const EASY = 0.6
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** A horn, to be played by touch: along it are the notes, upward is more breath. */
export const Sax = forwardRef<SaxHandle, Props>(function Sax(props, ref) {
  const { look, sax, tint, zones } = props
  const dress = props.dress ?? sax
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 1000, h: 420 })
  const view = useMemo(() => saxView(size.w, size.h), [size])
  const scene = useRef<Worker | null>(null)
  const [mode, setMode] = useState<'waiting' | '3d' | 'flat'>(() => (typeof Worker !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype ? 'waiting' : 'flat'))
  const [lit, setLit] = useState<number | null>(null)
  const tell = (...call: Call): void => scene.current?.postMessage({ call } satisfies WindMessage)
  const latest = useRef(props)
  latest.current = props
  const viewNow = useRef(view)
  viewNow.current = view

  useLayoutEffect(() => {
    const el = box.current!
    const fit = (): void => {
      const w = el.clientWidth, h = el.clientHeight
      if (w && h) setSize((s) => (s.w === w && s.h === h ? s : { w, h }))
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const wants3d = mode !== 'flat'
  useEffect(() => {
    if (!wants3d) return
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    let worker: Worker
    // Never an empty stage: if the picture is not here soon, a drawn horn is.
    const late = window.setTimeout(() => setMode((m) => (m === 'waiting' ? 'flat' : m)), 10000)
    try {
      worker = latest.current.look.worker()
      worker.onmessage = ({ data }) => setMode(data === 'ready' ? '3d' : 'flat')
      worker.onerror = () => setMode('flat')
      box.current!.prepend(canvas)
      const surface = canvas.transferControlToOffscreen()
      worker.postMessage({ canvas: surface, calm: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, ratio: Math.min(1.75, window.devicePixelRatio || 1) } satisfies WindMessage, [surface])
    } catch {
      clearTimeout(late)
      canvas.remove()
      setMode('flat')
      return
    }
    scene.current = worker
    const p = latest.current
    tell('dress', p.dress ?? p.sax, p.tint)
    tell('zones', p.zones)
    tell('size', viewNow.current)
    return () => {
      clearTimeout(late)
      scene.current = null
      worker.terminate()
      canvas.remove()
    }
  }, [wants3d])
  useEffect(() => tell('size', view), [view])
  useEffect(() => tell('dress', dress, tint), [dress, tint])
  useEffect(() => tell('zones', zones), [zones])

  const flat = useRef(false)
  flat.current = mode === 'flat'
  useImperativeHandle(ref, () => ({
    blow(midi, force) { tell('blow', midi, latest.current.look.fingers(latest.current.sax, midi), force); if (flat.current) setLit(midi) },
    breath(force) { tell('breath', force) },
    rest() { tell('rest'); if (flat.current) setLit(null) }
  }), [])

  /* ---------- fingers ---------- */

  const touch = useRef<{ id: number; midi: number; y: number; force: number } | null>(null)
  const where = (e: ReactPointer | PointerEvent): { x: number; y: number } => {
    const r = box.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const down = (e: ReactPointer): void => {
    if (e.button !== 0) return
    const p = where(e)
    if (props.onBell && look.bell?.(view, p.x, p.y)) return props.onBell()
    const zone = zoneAt(view, zones, p.x, p.y, look.reach)
    if (!zone) return
    e.preventDefault()
    box.current!.setPointerCapture?.(e.pointerId)
    // There is one breath: a second finger takes the note over, joined to the first.
    const joined = touch.current !== null
    touch.current = { id: e.pointerId, midi: zone.midi, y: p.y, force: EASY }
    if (joined) props.onSlide(zone.midi)
    else props.onPress(zone.midi, EASY)
  }
  const move = (e: ReactPointer): void => {
    const t = touch.current
    if (!t || t.id !== e.pointerId) return
    const p = where(e)
    const zone = zoneAt(view, zones, p.x, p.y, 99)
    if (zone && zone.midi !== t.midi) { t.midi = zone.midi; props.onSlide(zone.midi) }
    const force = clamp(EASY + ((t.y - p.y) / size.h) * 1.5, 0.12, 1)
    if (Math.abs(force - t.force) > 0.012) { t.force = force; props.onBreath(force) }
  }
  const up = (e: ReactPointer): void => {
    if (touch.current?.id !== e.pointerId) return
    touch.current = null
    props.onLift()
  }
  const v = view
  return (
    <div ref={box} className="gs-guitar ss-sax" data-mode={mode} role="group" aria-label={`${look.name}. Touch along it to play, move up to blow harder`} style={{ '--tint': tint } as CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {mode === 'waiting' && <Loader what={look.name} fill />}
      {mode === 'flat' && (
        <svg viewBox={`0 0 ${v.w} ${v.h}`} aria-hidden="true">
          <g transform={`translate(0 ${v.h / 2 - v.axis * v.unit}) scale(${v.unit})`}>
            {look.flat(v)}
          </g>
          {zones.map((z, i) => { const p = toPixels(v, noteX(v, i, zones.length), v.axis); return <circle key={z.midi} className="ss-dot" data-root={z.root} data-on={lit === z.midi} cx={p.x} cy={p.y} r={Math.min(0.3 * v.unit * v.scale, (p.x / (i + 1)) * 0.4)} /> })}
        </svg>
      )}
    </div>
  )
})
