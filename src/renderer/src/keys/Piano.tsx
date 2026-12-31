import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react'
import { Loader } from '../components/Loader'
import { noteName } from '@shared/hardware'
import { TYPING } from '@shared/band/handKeys'
import { MOST_TUNE } from '@shared/band/handPanel'
import type { PianoMessage } from './piano.worker'
import { KeysPanel, panelValues, type PanelProps } from './KeysPanel'
import type { Body } from './pianoScene.js'
import { KEY, insideAt, isBlack, layFlat, moveTo, overWhites, placeOf, rangeFor, toScreen, viewFor, whitesIn, type Range } from './pianoView'

/** `auto` is a pattern playing the keys that are held. */
export type Who = 'me' | 'auto' | 'band' | 'tune'
const LIGHT: Record<Who, string> = { me: '255,184,92', auto: '255,222,140', band: '89,214,194', tune: '195,162,255' }

/** The left hand and the right, when the keyboard is split. */
const HANDS = ['91,155,245', '240,100,165']

/** What the A above middle C is tuned to. */
const hz = (cents: number): string => String(Math.round(440 * 2 ** (cents / 1200)))

export interface PianoHandle {
  /** Lights a key, or puts it out. */
  light(midi: number, who: Who, on: boolean, velocity?: number): void
  clear(who: Who): void
  /** Moves the keys along until this one can be seen. */
  show(midi: number): void
}

interface Props {
  /** The C the computer keyboard starts from. */
  home: number
  /** The lowest key of the right hand, when the keyboard is split. */
  split?: number | null
  /** What stands behind the keys, and the color it is lit in. */
  body: Body
  tint: string
  /** The keys a connected keyboard is on now. */
  reach?: Range | null
  /** How far the pedal holds the dampers up, 0–1, and the tuning in hundredths of a semitone. */
  foot: number
  tune: number
  /** The organ's or the synth's own controls, behind the keys. */
  panel?: PanelProps
  onDampers(): void
  onStrum(midi: number, velocity: number): void
  onTune(cents: number): void
  onDown(midi: number, velocity: number): void
  onUp(midi: number): void
}

interface Ribbon { midi: number; who: Who; from: number; to: number | null }

/**
 * The keyboard, with light rising from every key that sounds. Keys are lit
 * straight in the page, not through React, so they answer with the sound.
 */
export const Piano = forwardRef<PianoHandle, Props>(function Piano({ home, split, body, tint, reach, foot, tune, panel, onDampers, onStrum, onTune, onDown, onUp }, ref) {
  const box = useRef<HTMLDivElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const keys = useRef(new Map<number, HTMLButtonElement>())
  const lit = useRef(new Map<number, Set<Who>>())
  const ribbons = useRef<Ribbon[]>([])
  const wake = useRef<() => void>(() => {})
  const [box2, setBox] = useState({ w: 0, h: 0, range: rangeFor(1000) })
  const { range } = box2
  const { first, last } = range
  const splitNow = useRef(split)
  splitNow.current = split
  const colorOf = (midi: number, who: Who): string => {
    const s = splitNow.current
    return `rgb(${who === 'me' && s != null ? HANDS[midi < s ? 0 : 1] : LIGHT[who]})`
  }

  /* ---------- the piano in 3D, drawn in a worker ---------- */

  const scene = useRef<Worker | null>(null)
  const [view, setView] = useState<'waiting' | '3d' | 'flat'>(() => (typeof Worker !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype ? 'waiting' : 'flat'))
  const tell = (m: PianoMessage): void => scene.current?.postMessage(m)
  const wants3d = view !== 'flat'
  const values = panel ? panelValues(panel) : []
  const latest = useRef({ body, tint, box: box2, foot, tune, values })
  latest.current = { body, tint, box: box2, foot, tune, values }
  useEffect(() => {
    if (!wants3d) return
    const canvas = document.createElement('canvas')
    canvas.className = 'kb-scene'
    canvas.setAttribute('aria-hidden', 'true')
    let worker: Worker
    // Never an empty stage: if the picture is not here soon, the flat keys are.
    const late = window.setTimeout(() => setView((v) => (v === 'waiting' ? 'flat' : v)), 8000)
    try {
      worker = new Worker(new URL('./piano.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => setView(data === 'ready' ? '3d' : 'flat')
      worker.onerror = () => setView('flat')
      box.current!.prepend(canvas)
      const surface = canvas.transferControlToOffscreen()
      worker.postMessage({ canvas: surface, calm: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, ratio: Math.min(1.75, window.devicePixelRatio || 1) } satisfies PianoMessage, [surface])
    } catch {
      clearTimeout(late)
      canvas.remove()
      setView('flat')
      return
    }
    scene.current = worker
    const { box: at, body, tint } = latest.current
    tell({ body, tint })
    tell({ foot: latest.current.foot, tune: latest.current.tune / MOST_TUNE })
    tell({ panel: latest.current.values })
    if (at.w) tell({ size: { ...at, view: viewFor(at.w, at.h, whitesIn(at.range)) } })
    return () => {
      clearTimeout(late)
      scene.current = null
      worker.terminate()
      canvas.remove()
    }
  }, [wants3d])
  useEffect(() => tell({ body, tint }), [body, tint])
  useEffect(() => tell({ foot, tune: tune / MOST_TUNE }), [foot, tune])
  useEffect(() => tell({ panel: latest.current.values }), [values.join()])
  const drawn = useRef(range)
  useEffect(() => {
    if (box2.w) tell({ size: { ...box2, view: viewFor(box2.w, box2.h, whitesIn(box2.range)) } })
    if (drawn.current === box2.range) return
    drawn.current = box2.range
    // Other keys are drawn now: light again what is still down.
    for (const [midi, set] of lit.current) for (const who of set) tell({ light: midi, color: colorOf(midi, who), on: true, strength: 0.7, who })
  }, [box2])

  useLayoutEffect(() => {
    const el = box.current!
    const fit = (): void => {
      const w = el.clientWidth, h = el.clientHeight
      if (w && h) setBox((b) => (b.w === w && b.h === h ? b : { w, h, range: rangeFor(w) }))
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const paint = (midi: number): void => {
    const who = lit.current.get(midi)
    const el = keys.current.get(midi)
    if (el) el.dataset.on = who?.has('auto') ? 'auto' : who?.has('me') ? 'me' : who?.has('tune') ? 'tune' : who?.has('band') ? 'band' : ''
  }
  useImperativeHandle(ref, () => ({
    light(midi, who, on, velocity = 0.7) {
      const set = lit.current.get(midi) ?? new Set<Who>()
      if (on === set.has(who) && !on) return
      if (on) set.add(who)
      else set.delete(who)
      lit.current.set(midi, set)
      paint(midi)
      if (scene.current) return tell({ light: midi, color: colorOf(midi, who), on, strength: velocity, who })
      for (const r of ribbons.current) if (r.midi === midi && r.who === who && r.to === null) r.to = performance.now()
      if (on) ribbons.current.push({ midi, who, from: performance.now(), to: null })
      wake.current()
    },
    show: (midi) => setBox((b) => { const range = moveTo(b.range, midi); return range === b.range ? b : { ...b, range } }),
    clear(who) {
      tell({ clear: who })
      for (const [midi, set] of lit.current) if (set.delete(who)) paint(midi)
      for (const r of ribbons.current) if (r.who === who && r.to === null) r.to = performance.now()
    }
  }), [])
  // Keys that were lit stay lit when the keyboard grows or shrinks.
  useEffect(() => { for (const midi of lit.current.keys()) paint(midi) }, [first, last, view])

  // The light above the keys. It only runs while there is something to show.
  useEffect(() => {
    const canvas = sky.current
    if (!canvas) return
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const g = still ? null : canvas.getContext?.('2d')
    if (!g) return
    let frame = 0
    const draw = (): void => {
      frame = 0
      const scale = Math.min(2, devicePixelRatio || 1)
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
        canvas.width = Math.round(w * scale)
        canvas.height = Math.round(h * scale)
      }
      g.setTransform(scale, 0, 0, scale, 0, 0)
      g.clearRect(0, 0, w, h)
      const now = performance.now()
      const speed = 0.11 // px per ms
      ribbons.current = ribbons.current.filter((r) => r.to === null || h - (now - r.to) * speed > 0)
      g.globalCompositeOperation = 'lighter'
      for (const r of ribbons.current) {
        const key = keys.current.get(r.midi)
        if (!key) continue
        const x = key.offsetLeft + 2, width = key.offsetWidth - 4
        const top = Math.max(-20, h - (now - r.from) * speed)
        const bottom = r.to === null ? h + 8 : h - (now - r.to) * speed
        const c = LIGHT[r.who]
        const fill = g.createLinearGradient(0, 0, 0, h)
        fill.addColorStop(0, `rgba(${c},0)`)
        fill.addColorStop(0.55, `rgba(${c},.45)`)
        fill.addColorStop(1, `rgba(${c},.95)`)
        g.fillStyle = fill
        const tall = Math.max(6, bottom - top)
        g.globalAlpha = 0.2
        g.beginPath(); g.roundRect(x - 7, top - 7, width + 14, tall + 14, 13); g.fill()
        g.globalAlpha = 0.85
        g.beginPath(); g.roundRect(x, top, width, tall, 6); g.fill()
      }
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      if (ribbons.current.length) frame = requestAnimationFrame(draw)
    }
    wake.current = () => { if (!frame) frame = requestAnimationFrame(draw) }
    return () => { cancelAnimationFrame(frame); wake.current = () => {} }
  }, [wants3d])

  // Fingers and mice: each pointer holds one key, and can slide to the next.
  const pointers = useRef(new Map<number, number>())
  const under = (x: number, y: number): { midi: number; velocity: number } | null => {
    const el = (document.elementFromPoint?.(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-midi]')
    if (!el || !box.current?.contains(el)) return null
    const r = el.getBoundingClientRect()
    // Lower on the key is louder, as if pressed further from the hinge.
    return { midi: Number(el.dataset.midi), velocity: r.height ? 0.42 + 0.5 * Math.min(1, Math.max(0, (y - r.top) / r.height)) : 0.7 }
  }
  const move = (id: number, to: { midi: number; velocity: number } | null): void => {
    const was = pointers.current.get(id)
    if (was === to?.midi) return
    if (was !== undefined) onUp(was)
    if (to) {
      pointers.current.set(id, to.midi)
      onDown(to.midi, to.velocity)
    } else pointers.current.set(id, -1)
  }
  /** Plays every key a quick slide passes over, not only where it was seen. */
  const spots = useRef(new Map<number, { x: number; y: number }>())
  const slide = (id: number, x: number, y: number): void => {
    const from = spots.current.get(id) ?? { x, y }
    const steps = Math.min(60, Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / 8)))
    for (let i = 1; i <= steps; i++) move(id, under(from.x + ((x - from.x) * i) / steps, from.y + ((y - from.y) * i) / steps))
    spots.current.set(id, { x, y })
  }
  const lift = (id: number): void => {
    const was = pointers.current.get(id)
    pointers.current.delete(id)
    spots.current.delete(id)
    if (was !== undefined && was >= 0) onUp(was)
  }
  const lifted = useRef(lift)
  lifted.current = lift
  useEffect(() => {
    const up = (e: PointerEvent): void => lifted.current(e.pointerId)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  /* ---------- inside the grand: strings to strum, dampers to lift, pins to turn ---------- */

  const [over, setOver] = useState<'pins' | 'dampers' | 'strings' | null>(null)
  const hand = useRef<{ part: 'pins' | 'strings'; x: number; y: number; from: number; midi: number; at: number } | null>(null)
  const find = (e: { clientX: number; clientY: number }): ReturnType<typeof insideAt> => {
    const r = box.current!.getBoundingClientRect()
    const { w, h, range } = box2, n = whitesIn(range)
    return insideAt(viewFor(w, h, n), w, h, ((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h, range, n)
  }
  const tuneTo = (cents: number): void => onTune(Math.max(-MOST_TUNE, Math.min(MOST_TUNE, Math.round(cents))))
  const reachIn = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.button !== 0) return
    const hit = find(e)
    if (!hit) return
    e.preventDefault()
    if (hit.part === 'dampers') return onDampers()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    hand.current = { part: hit.part, x: e.clientX, y: e.clientY, from: tune, midi: hit.midi, at: e.timeStamp }
    if (hit.part === 'strings') onStrum(hit.midi, 0.62)
  }
  const moveIn = (e: ReactPointer<HTMLDivElement>): void => {
    const had = hand.current, hit = find(e)
    if (!had) return setOver(hit?.part ?? null)
    if (had.part === 'pins') return tuneTo(had.from + (e.clientX - had.x - (e.clientY - had.y)) / 4)
    if (!hit || hit.midi === had.midi) return
    // Every string the hand crosses sounds, louder when it moves fast.
    const step = Math.sign(hit.midi - had.midi), speed = Math.abs(hit.midi - had.midi) / Math.max(4, e.timeStamp - had.at)
    for (let m = had.midi + step; m !== hit.midi + step; m += step) onStrum(m, Math.max(0.35, Math.min(0.9, 0.4 + speed * 2.2)))
    had.midi = hit.midi
    had.at = e.timeStamp
  }
  const grand = view === '3d' && body === 'grand'

  const letters = new Map(Object.entries(TYPING).map(([k, n]) => [home + n, k.toUpperCase()]))
  const whites = whitesIn(range)
  // In 3D the keys on the page are clear glass, bent to lie on the ones that are drawn.
  const eye = wants3d && box2.w ? viewFor(box2.w, box2.h, whites) : null
  const wide = box2.w, tall = Math.round((wide / whites) * KEY.long)
  const percent = (n: number, of: number): string => `${(n / of) * 100}%`
  const marked = reach && (reach.first > first || reach.last < last) && reach.last >= first && reach.first <= last ? { from: placeOf(Math.max(first, reach.first), first), to: placeOf(Math.min(last, reach.last), first) + 1 } : null
  const pin = grand && eye ? toScreen(eye, box2.w, box2.h, whites / 2, -0.2, -13.6) : null
  let white = -1
  return (
    <div className="kb" ref={box} data-view={view}>
      {view === 'waiting' && <Loader what="Keys" fill />}
      {!wants3d && <canvas ref={sky} aria-hidden="true" />}
      {grand && <div className="kb-inside" data-over={over} aria-hidden="true" onPointerDown={reachIn} onPointerMove={moveIn} onPointerUp={() => { hand.current = null }} onPointerCancel={() => { hand.current = null }} onPointerLeave={() => setOver(null)} onDoubleClick={(e) => { if (find(e)?.part === 'pins') onTune(0) }} />}
      {(pin || tune !== 0) && <div className="kb-tune" role="slider" tabIndex={0} aria-label="Tuning" aria-valuemin={-MOST_TUNE} aria-valuemax={MOST_TUNE} aria-valuenow={tune} aria-valuetext={`A ${hz(tune)}`} data-off={tune !== 0} title="Drag the pins to tune. Double-click for A 440" style={pin ? { left: pin.x, top: Math.max(pin.y, 78) } : undefined}
        onDoubleClick={() => onTune(0)}
        onKeyDown={(e) => {
          const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]
          if (!by) return
          e.preventDefault()
          tuneTo(tune + by)
        }}>A {hz(tune)}</div>}
      {grand && (over === 'strings' || over === 'dampers') && <div className="kb-hint" aria-hidden="true">{over === 'strings' ? 'Drag to strum' : foot >= 0.5 ? 'Tap to stop the ringing' : 'Tap to let notes ring'}</div>}
      {view === '3d' && eye && panel && <KeysPanel key={panel.kind} {...panel} view={eye} w={box2.w} h={box2.h} whites={whites} />}
      <div className="kb-plane" style={eye ? { width: wide, height: tall, transform: layFlat(eye, box2.w, box2.h, whites, wide, tall) } : undefined}>
      <div className="kb-keys" role="group" aria-label="Piano keys"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const el = (e.target as HTMLElement).closest<HTMLElement>('[data-midi]')
          if (!el) return
          e.preventDefault()
          // Let the pointer go, so sliding reaches the other keys on a touchscreen.
          if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)
          spots.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          move(e.pointerId, under(e.clientX, e.clientY) ?? { midi: Number(el.dataset.midi), velocity: 0.7 })
        }}
        onPointerMove={(e) => { if (pointers.current.has(e.pointerId)) slide(e.pointerId, e.clientX, e.clientY) }}
        onPointerLeave={(e) => { if (pointers.current.has(e.pointerId)) move(e.pointerId, null) }}>
        {Array.from({ length: last - first + 1 }, (_, i) => {
          const midi = first + i
          const black = isBlack(midi)
          if (!black) white++
          const width = 100 / whites
          const over = black && eye ? overWhites(eye, white + 1) : null
          return (
            <button key={midi} type="button" tabIndex={-1} data-midi={midi} data-hand={split == null ? undefined : midi < split ? 'low' : 'high'} data-black={black} aria-label={noteName(midi)}
              ref={(el) => { if (el) keys.current.set(midi, el); else keys.current.delete(midi) }}
              style={over ? { left: percent(over.left, whites), width: percent(over.wide, whites), top: percent(over.top, KEY.long), height: percent(over.long, KEY.long) } : black ? { left: `${(white + 1) * width - width * 0.31}%`, width: `${width * 0.62}%` } : { left: `${white * width}%`, width: `${width}%` }}
              onClick={(e) => {
                // A screen reader's press has no pointer: a short note.
                if (e.detail !== 0) return
                onDown(midi, 0.7)
                setTimeout(() => onUp(midi), 500)
              }}>
              <span aria-hidden="true">{letters.get(midi) ?? (midi % 12 === 0 ? `C${midi / 12 - 1}` : '')}</span>
            </button>
          )
        })}
      </div>
      {marked && eye && <div className="kb-reach" title="The keys your keyboard is on" style={{ left: percent(marked.from, whites), width: percent(marked.to - marked.from, whites) }}><span>Your keyboard</span></div>}
      </div>
    </div>
  )
})
