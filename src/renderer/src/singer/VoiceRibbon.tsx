import { useEffect, useRef } from 'react'
import type { SingerDesk } from './singerDesk'

/** Seconds on the screen: sung on the left of now, still to come on the right. */
const PAST = 7
const NEXT = 3.6
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

/** The voice as a ribbon of light: every note sung, the note now, and, once the song is known, the notes to come. */
export function VoiceRibbon({ desk }: { desk: SingerDesk }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = canvas.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    const trail: { t: number; p: number | null; v: number }[] = []
    const off = desk.subscribe(() => {
      const s = desk.getState()
      trail.push({ t: performance.now() / 1000, p: s.pitch, v: s.level })
      if (trail.length > 140) trail.shift()
    })
    let mid = 60
    let dot = 60
    let frame = 0
    const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    let last = 0
    const draw = (ms: number): void => {
      frame = requestAnimationFrame(draw)
      if (calm && ms - last < 200) return
      last = ms
      const scale = Math.min(2, devicePixelRatio || 1)
      const w = c.clientWidth
      const h = c.clientHeight
      if (c.width !== Math.round(w * scale) || c.height !== Math.round(h * scale)) {
        c.width = Math.round(w * scale)
        c.height = Math.round(h * scale)
      }
      g.setTransform(scale, 0, 0, scale, 0, 0)
      g.clearRect(0, 0, w, h)
      const state = desk.getState()
      if (state.stage === 'off') return
      const now = performance.now() / 1000
      const px = w / (PAST + NEXT)
      const at = (t: number): number => (t - now + PAST) * px
      const sung = desk.notes().filter((n) => n.end > now - PAST)
      const next = state.stage === 'resting' ? [] : desk.ahead(now, now + NEXT)
      const all = [...sung, ...next].map((n) => n.midi)
      // The view follows the voice slowly, the way a camera would.
      if (all.length) mid += ((Math.min(...all) + Math.max(...all)) / 2 - mid) * 0.04
      const step = Math.min(h / 17, 26)
      const y = (m: number): number => h / 2 - (m - mid) * step
      const thick = Math.max(6, step * 0.62)
      const bar = (x0: number, x1: number, m: number): void => {
        g.beginPath()
        g.roundRect(x0, y(m) - thick / 2, Math.max(thick, x1 - x0), thick, thick / 2)
      }
      g.textBaseline = 'middle'
      g.font = '650 12px system-ui, sans-serif'
      for (const n of next) {
        const x0 = Math.max(at(n.start), at(now))
        const near = 1 - Math.min(1, (n.start - now) / NEXT)
        bar(x0, at(n.end), n.midi)
        g.strokeStyle = `rgb(255 214 160 / ${0.22 + 0.5 * near})`
        g.lineWidth = 1.5
        g.stroke()
      }
      for (const n of sung) {
        const age = (now - n.end) / PAST
        const a = Math.max(0, 1 - age) ** 0.7
        const x0 = at(n.start)
        const x1 = at(Math.min(n.end, now))
        bar(x0, x1, n.midi)
        g.shadowColor = 'rgb(255 160 60 / .9)'
        g.shadowBlur = 22 * a
        const paint = g.createLinearGradient(x0, 0, Math.max(x1, x0 + 1), 0)
        paint.addColorStop(0, `rgb(255 140 50 / ${0.55 * a})`)
        paint.addColorStop(1, `rgb(255 214 150 / ${0.95 * a})`)
        g.fillStyle = paint
        g.fill()
        g.shadowBlur = 0
        if (x1 - x0 > 26) {
          g.fillStyle = `rgb(40 18 4 / ${0.85 * a})`
          g.fillText(NAMES[((Math.round(n.midi) % 12) + 12) % 12], x0 + thick * 0.6, y(n.midi) + 0.5)
        }
      }
      // The voice itself, with every slide and tremble.
      g.lineWidth = 2
      g.lineJoin = 'round'
      g.strokeStyle = 'rgb(255 244 224 / .75)'
      g.beginPath()
      let prev: { x: number; y: number } | null = null
      trail.forEach((p, i) => {
        // The mean of its neighbours: ten looks a second would draw a tremble as a saw.
        const near = trail.slice(Math.max(0, i - 1), i + 2).filter((q) => q.p !== null && p.p !== null && Math.abs(q.p - p.p) < 1)
        if (p.p === null || p.t < now - PAST) return void (prev = null)
        const v = near.reduce((sum, q) => sum + q.p!, 0) / near.length
        const to = { x: at(p.t), y: y(v) }
        if (!prev) g.moveTo(to.x, to.y)
        else {
          const x = (prev.x + to.x) / 2
          g.bezierCurveTo(x, prev.y, x, to.y, to.x, to.y)
        }
        prev = to
      })
      g.stroke()
      const here = trail.at(-1)
      if (here && here.p !== null && now - here.t < 0.4) {
        dot += (here.p - dot) * (calm ? 1 : 0.35)
        const r = 7 + Math.min(1, here.v * 7) * 9
        const glow = g.createRadialGradient(at(now), y(dot), 0, at(now), y(dot), r * 4)
        glow.addColorStop(0, 'rgb(255 236 205 / .95)')
        glow.addColorStop(0.18, 'rgb(255 190 105 / .75)')
        glow.addColorStop(1, 'rgb(255 150 50 / 0)')
        g.fillStyle = glow
        g.fillRect(at(now) - r * 4, y(dot) - r * 4, r * 8, r * 8)
      }
    }
    frame = requestAnimationFrame(draw)
    return () => {
      off()
      cancelAnimationFrame(frame)
    }
  }, [desk])
  return <canvas ref={canvas} className="sg-ribbon" aria-hidden="true" />
}
