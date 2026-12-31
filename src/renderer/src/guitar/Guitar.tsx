import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointer } from 'react'
import { Loader } from '../components/Loader'
import type { GuitarId, GuitarSetup } from '@shared/band/guitar'
import type { GuitarMessage } from './guitar.worker'
import type { Finger, GuidePoint } from './guitarScene.js'
import { KNOBS, crossed, fingerX, fretX, guitarView, spotAt, stringY, toPixels } from './guitarView'

export interface GuitarHandle {
  /** Shows a string being plucked, or stopped. */
  pluck(string: number, fret: number, power: number, muted: boolean): void
  still(string: number): void
}
interface Props {
  guitar: GuitarId
  tint: string
  setup: GuitarSetup
  capo: number
  fingers: Finger[]
  guide: GuidePoint[]
  onKnob(patch: Partial<GuitarSetup>): void
  /** A finger went down on the neck, moved along the string, pushed it sideways, or left. */
  onPress(string: number, fret: number, velocity: number): void
  onSlide(string: number, fret: number): void
  onBend(string: number, semitones: number): void
  onLift(string: number, fret: number, ms: number): void
  /** A pick crossed a string over the body. */
  onPick(string: number, velocity: number, muted: boolean): void
}
type Call = Extract<GuitarMessage, { call: unknown }>['call']
interface Touch { neck: boolean; string: number; fret: number; y: number; from: number; at: number; time: number; bend: number }
const PICKUPS = ['Neck pickup, warm', 'Both pickups', 'Bridge pickup, bright']
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** The guitar, to be touched: the neck plays notes, the strings over the body are strummed. */
export const Guitar = forwardRef<GuitarHandle, Props>(function Guitar(props, ref) {
  const { guitar, tint, setup, capo, fingers, guide } = props
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 1000, h: 420 })
  const view = useMemo(() => guitarView(size.w, size.h), [size])
  const flat = useRef<(SVGLineElement | null)[]>([])
  const scene = useRef<Worker | null>(null)
  const [mode, setMode] = useState<'waiting' | '3d' | 'flat'>(() => (typeof Worker !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype ? 'waiting' : 'flat'))
  const tell = (...call: Call): void => scene.current?.postMessage({ call } satisfies GuitarMessage)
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
    // Never an empty stage: if the picture is not here soon, a drawn guitar is.
    const late = window.setTimeout(() => setMode((m) => (m === 'waiting' ? 'flat' : m)), 8000)
    try {
      worker = new Worker(new URL('./guitar.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => setMode(data === 'ready' ? '3d' : 'flat')
      worker.onerror = () => setMode('flat')
      box.current!.prepend(canvas)
      const surface = canvas.transferControlToOffscreen()
      worker.postMessage({ canvas: surface, calm: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, ratio: Math.min(1.75, window.devicePixelRatio || 1) } satisfies GuitarMessage, [surface])
    } catch {
      clearTimeout(late)
      canvas.remove()
      setMode('flat')
      return
    }
    scene.current = worker
    const p = latest.current
    tell('dress', p.guitar, p.tint)
    tell('knobs', { gain: p.setup.gain, tone: p.setup.tone, pickup: p.setup.pickup })
    tell('capo', p.capo)
    tell('hold', p.fingers)
    tell('guide', p.guide)
    tell('size', viewNow.current)
    return () => {
      clearTimeout(late)
      scene.current = null
      worker.terminate()
      canvas.remove()
    }
  }, [wants3d])
  useEffect(() => tell('size', view), [view])
  useEffect(() => tell('dress', guitar, tint), [guitar, tint])
  useEffect(() => tell('knobs', { gain: setup.gain, tone: setup.tone, pickup: setup.pickup }), [setup.gain, setup.tone, setup.pickup])
  useEffect(() => tell('capo', capo), [capo])
  useEffect(() => tell('hold', fingers), [fingers])
  useEffect(() => tell('guide', guide), [guide])

  useImperativeHandle(ref, () => ({
    pluck(string, fret, power, muted) {
      tell('pluck', string, Math.min(fret, viewNow.current.frets), power, muted)
      const line = flat.current[string]
      if (line) { line.classList.remove('on'); void line.getBoundingClientRect(); line.classList.add('on') }
    },
    still(string) { tell('still', string); flat.current[string]?.classList.remove('on') }
  }), [])

  /* ---------- fingers ---------- */

  const touches = useRef(new Map<number, Touch>())
  const where = (e: ReactPointer | PointerEvent): { x: number; y: number } => {
    const r = box.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  /** Resting by the bridge damps the strings, as the side of a hand does. */
  const damped = (x: number): boolean => x / view.unit > view.bridge - 1.7
  const down = (e: ReactPointer): void => {
    if (e.button !== 0) return
    const p = where(e)
    const over = p.x / view.unit >= view.join
    const spot = spotAt(view, p.x, p.y, over ? 4 : 0.75)
    if (!spot) return
    e.preventDefault()
    box.current!.setPointerCapture?.(e.pointerId)
    const t: Touch = { neck: spot.fret !== null, string: spot.string, fret: Math.max(capo, spot.fret ?? 0), y: spot.y, from: spot.y, at: e.timeStamp, time: e.timeStamp, bend: 0 }
    touches.current.set(e.pointerId, t)
    if (t.neck) return props.onPress(t.string, t.fret, e.pressure > 0.05 && e.pressure !== 0.5 ? 0.45 + e.pressure * 0.5 : 0.74)
    if (Math.abs(spot.y - spot.string) < 0.34) props.onPick(spot.string, 0.66, damped(p.x))
  }
  const move = (e: ReactPointer): void => {
    const t = touches.current.get(e.pointerId)
    if (!t) return
    // Every place the finger has been since the last picture, so a fast strum misses no string.
    const all = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const at of all.length ? all : [e.nativeEvent]) {
      const p = where(at)
      if (t.neck) {
        const spot = spotAt(view, Math.min(p.x, view.join * view.unit - 1), p.y, 99)!
        const y = view.drop - (p.y - view.h / 2) / view.unit + 2.5
        const push = Math.abs(y - t.from)
        const bend = clamp((push - 0.45) * 1.25, 0, 2)
        const fret = Math.max(capo, spot.fret ?? 0)
        if (fret !== t.fret && fret > 0) { t.fret = fret; t.bend = 0; props.onSlide(t.string, fret) }
        if (t.fret > capo && Math.abs(bend - t.bend) > 0.02) { t.bend = bend; props.onBend(t.string, bend) }
        continue
      }
      const y = view.drop - (p.y - view.h / 2) / view.unit + 2.5
      const hit = crossed(t.y, y)
      if (hit.length) {
        const speed = Math.abs(y - t.y) / Math.max(1, at.timeStamp - t.at)
        for (const s of hit) props.onPick(s, clamp(0.4 + speed * 9, 0.42, 0.96), damped(p.x))
      }
      t.y = y
      t.at = at.timeStamp
    }
  }
  const up = (e: ReactPointer): void => {
    const t = touches.current.get(e.pointerId)
    if (!t) return
    touches.current.delete(e.pointerId)
    if (t.neck) props.onLift(t.string, t.fret, e.timeStamp - t.time)
  }

  /* ---------- the controls on its body ---------- */

  const spin = useRef<{ x: number; y: number; from: number } | null>(null)
  const place = (id: keyof typeof KNOBS, wide: number): CSSProperties => {
    const p = toPixels(view, view.join + KNOBS[id].x, KNOBS[id].y)
    return { left: p.x, top: p.y, width: wide * view.unit, height: 2.5 * view.unit }
  }
  const turn = (id: 'gain' | 'tone', name: string) => {
    const value = setup[id]
    const to = (v: number): void => props.onKnob({ [id]: clamp(v, 0, 1) })
    return (
      <div className="gs-knob" role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} title={`${name}: drag up or down`} style={place(id, 2.5)}
        onKeyDown={(e: KeyboardEvent) => {
          const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key]
          if (step) { e.preventDefault(); e.stopPropagation(); to(value + step) }
        }}
        onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); spin.current = { x: e.clientX, y: e.clientY, from: value } }}
        onPointerMove={(e) => { const s = spin.current; if (s) to(s.from + (s.y - e.clientY + e.clientX - s.x) / 170) }}
        onPointerUp={() => { spin.current = null }} onPointerCancel={() => { spin.current = null }}><span>{name}</span></div>
    )
  }
  return (
    <div ref={box} className="gs-guitar" data-mode={mode} role="group" aria-label="Guitar. The neck plays notes, the strings over the body are strummed" style={{ '--tint': tint } as CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {mode === 'waiting' && <Loader what="Guitar" fill />}
      {mode === 'flat' && (
        <svg viewBox={`0 0 ${view.wide} ${view.high}`} preserveAspectRatio="none" aria-hidden="true">
          <g transform={`translate(0 ${view.high / 2 + view.drop}) scale(1 -1)`}>
            <rect className="gs-body" x={view.join} y={-9} width={30} height={18} rx={3} />
            <rect className="gs-neck" x={0} y={-3.1} width={view.join + 1.5} height={6.2} />
            {Array.from({ length: view.frets }, (_, i) => <line key={i} className="gs-fret" x1={fretX(view, i + 1)} x2={fretX(view, i + 1)} y1={-3.1} y2={3.1} />)}
            <line className="gs-nut" x1={view.nut} x2={view.nut} y1={-3.1} y2={3.1} />
            {[0, 1, 2, 3, 4, 5].map((s) => <line key={s} ref={(el) => { flat.current[s] = el }} className="gs-string" strokeWidth={0.18 - s * 0.022} x1={0} x2={view.bridge} y1={stringY(s)} y2={stringY(s)} />)}
            {capo > 0 && <rect className="gs-capo" x={fingerX(view, capo) - 0.25} y={-3.4} width={0.5} height={6.8} rx={0.25} />}
            {guide.filter((g) => g.fret <= view.frets).map((g) => <circle key={`${g.string}.${g.fret}`} className="gs-point" data-root={g.root} cx={fingerX(view, g.fret)} cy={stringY(g.string)} r={0.2} />)}
            {fingers.filter((f) => f.fret > capo).map((f) => <circle key={f.string} className="gs-finger" cx={fingerX(view, f.fret)} cy={stringY(f.string)} r={0.42} />)}
          </g>
        </svg>
      )}
      {guitar === 'electric' && <>
        {turn('gain', 'Gain')}{turn('tone', 'Tone')}
        <button type="button" className="gs-knob" aria-label={`Pickup: ${PICKUPS[setup.pickup]}. Change`} title={PICKUPS[setup.pickup]} style={place('pickup', 3.6)}
          onPointerDown={(e) => e.stopPropagation()} onClick={() => props.onKnob({ pickup: ((setup.pickup + 1) % 3) as 0 | 1 | 2 })}><span>Pickup</span></button>
      </>}
    </div>
  )
})
