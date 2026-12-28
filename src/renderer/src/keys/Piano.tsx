import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { noteName } from '@shared/hardware'
import { TYPING } from '@shared/band/handKeys'

const BLACK = new Set([1, 3, 6, 8, 10])
/** `auto` is a pattern playing the keys that are held. */
export type Who = 'me' | 'auto' | 'band' | 'tune'
const LIGHT: Record<Who, string> = { me: '255,184,92', auto: '255,222,140', band: '89,214,194', tune: '195,162,255' }

export interface PianoHandle {
  /** Lights a key, or puts it out. */
  light(midi: number, who: Who, on: boolean): void
  clear(who: Who): void
}

interface Props {
  /** The C the computer keyboard starts from. */
  home: number
  /** The lowest key of the right hand, when the keyboard is split. */
  split?: number | null
  onDown(midi: number, velocity: number): void
  onUp(midi: number): void
}

interface Ribbon { midi: number; who: Who; from: number; to: number | null }

/**
 * The keyboard, with light rising from every key that sounds. Keys are lit
 * straight in the page, not through React, so they answer with the sound.
 */
export const Piano = forwardRef<PianoHandle, Props>(function Piano({ home, split, onDown, onUp }, ref) {
  const box = useRef<HTMLDivElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const keys = useRef(new Map<number, HTMLButtonElement>())
  const lit = useRef(new Map<number, Set<Who>>())
  const ribbons = useRef<Ribbon[]>([])
  const wake = useRef<() => void>(() => {})
  const [octaves, setOctaves] = useState(4)

  useLayoutEffect(() => {
    const el = box.current!
    const fit = (): void => {
      const w = el.clientWidth
      if (w) setOctaves(Math.max(2, Math.min(6, Math.floor(w / 252))))
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const first = octaves >= 6 ? 24 : octaves >= 4 ? 36 : 48
  const last = first + octaves * 12

  const paint = (midi: number): void => {
    const who = lit.current.get(midi)
    const el = keys.current.get(midi)
    if (el) el.dataset.on = who?.has('auto') ? 'auto' : who?.has('me') ? 'me' : who?.has('tune') ? 'tune' : who?.has('band') ? 'band' : ''
  }
  useImperativeHandle(ref, () => ({
    light(midi, who, on) {
      const set = lit.current.get(midi) ?? new Set<Who>()
      if (on === set.has(who) && !on) return
      if (on) set.add(who)
      else set.delete(who)
      lit.current.set(midi, set)
      paint(midi)
      for (const r of ribbons.current) if (r.midi === midi && r.who === who && r.to === null) r.to = performance.now()
      if (on) ribbons.current.push({ midi, who, from: performance.now(), to: null })
      wake.current()
    },
    clear(who) {
      for (const [midi, set] of lit.current) if (set.delete(who)) paint(midi)
      for (const r of ribbons.current) if (r.who === who && r.to === null) r.to = performance.now()
    }
  }), [])
  // Keys that were lit stay lit when the keyboard grows or shrinks.
  useEffect(() => { for (const midi of lit.current.keys()) paint(midi) }, [octaves])

  // The light above the keys. It only runs while there is something to show.
  useEffect(() => {
    const canvas = sky.current!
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
  }, [])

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

  const letters = new Map(Object.entries(TYPING).map(([k, n]) => [home + n, k.toUpperCase()]))
  const whites = octaves * 7 + 1
  let white = -1
  return (
    <div className="kb" ref={box}>
      <canvas ref={sky} aria-hidden="true" />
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
          const black = BLACK.has(midi % 12)
          if (!black) white++
          const width = 100 / whites
          return (
            <button key={midi} type="button" tabIndex={-1} data-midi={midi} data-hand={split == null ? undefined : midi < split ? 'low' : 'high'} data-black={black} aria-label={noteName(midi)}
              ref={(el) => { if (el) keys.current.set(midi, el); else keys.current.delete(midi) }}
              style={black ? { left: `${(white + 1) * width - width * 0.31}%`, width: `${width * 0.62}%` } : { left: `${white * width}%`, width: `${width}%` }}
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
    </div>
  )
})
