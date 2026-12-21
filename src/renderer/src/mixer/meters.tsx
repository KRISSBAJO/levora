import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import type { MixerLevels } from '../audio/mixerGraph'
import type { AudioEngine } from '../audio/engine'

type Reader = (l: MixerLevels) => number

/**
 * Polls the engine's levels once per frame while a mixer screen is open and
 * hands them to the meters, which draw themselves without a React render.
 */
class LevelBus {
  private readers = new Set<(l: MixerLevels | null) => void>()
  private frame = 0
  /** Set on every render: the engine appears after the first one. */
  engine: AudioEngine | null = null

  add(fn: (l: MixerLevels | null) => void): () => void {
    this.readers.add(fn)
    if (this.readers.size === 1) this.start()
    return () => {
      this.readers.delete(fn)
      if (this.readers.size === 0) cancelAnimationFrame(this.frame)
    }
  }

  private start(): void {
    let last = 0
    const loop = (t: number): void => {
      this.frame = requestAnimationFrame(loop)
      if (t - last < 30) return // about 30 times a second is plenty for eyes
      last = t
      const l = this.engine?.levels() ?? null
      for (const r of this.readers) r(l)
    }
    this.frame = requestAnimationFrame(loop)
  }
}

const Bus = createContext<LevelBus | null>(null)

export function LevelProvider({ engine, children }: { engine: AudioEngine | null; children: ReactNode }) {
  const bus = useRef<LevelBus | null>(null)
  if (!bus.current) bus.current = new LevelBus()
  bus.current.engine = engine
  return <Bus.Provider value={bus.current}>{children}</Bus.Provider>
}

const FLOOR_DB = -48
/** 0–1 bar height for a peak level, on a dB scale. */
export function meterHeight(peak: number): number {
  if (peak <= 0) return 0
  const db = 20 * Math.log10(peak)
  return Math.max(0, Math.min(1, (db - FLOOR_DB) / -FLOOR_DB))
}

/**
 * A vertical level meter. Falls back gently, holds the peak for a second and
 * lights the clip lamp for two when the signal reaches full scale.
 */
export function Meter({ read, label, className = '' }: { read: Reader; label: string; className?: string }) {
  const bus = useContext(Bus)
  const bar = useRef<HTMLDivElement>(null)
  const hold = useRef<HTMLDivElement>(null)
  const clip = useRef<HTMLDivElement>(null)
  const readRef = useRef(read)
  readRef.current = read

  useEffect(() => {
    if (!bus) return
    let shown = 0
    let held = 0
    let heldAt = 0
    let clipAt = -1e9
    return bus.add((l) => {
      const now = performance.now()
      const h = l ? meterHeight(readRef.current(l)) : 0
      shown = h >= shown ? h : Math.max(h, shown - 0.04)
      if (h >= held || now - heldAt > 1000) {
        held = h
        heldAt = now
      }
      if (l && readRef.current(l) >= 0.99) clipAt = now
      if (bar.current) bar.current.style.transform = `scaleY(${shown})`
      if (hold.current) hold.current.style.bottom = `${held * 100}%`
      if (clip.current) clip.current.dataset.on = String(now - clipAt < 2000)
    })
  }, [bus])

  return (
    <div className={`flex w-2.5 flex-col items-center gap-1 ${className}`} role="meter" aria-label={label}>
      <div ref={clip} data-on="false" className="size-2.5 rounded-full bg-line data-[on=true]:bg-danger" title="Clip" />
      <div className="relative w-full flex-1 overflow-hidden rounded-sm bg-raised">
        <div
          ref={bar}
          className="absolute inset-0 origin-bottom bg-[linear-gradient(to_top,#22c55e_0%,#22c55e_70%,#eab308_85%,#ef4444_100%)]"
          style={{ transform: 'scaleY(0)' }}
        />
        <div ref={hold} className="absolute inset-x-0 h-px bg-text/80" style={{ bottom: '0%' }} />
      </div>
    </div>
  )
}

/** Limiter gain reduction, drawn from the top down. */
export function ReductionMeter({ label }: { label: string }) {
  const bus = useContext(Bus)
  const bar = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!bus) return
    return bus.add((l) => {
      const db = Math.min(0, l?.reduction ?? 0)
      if (bar.current) bar.current.style.transform = `scaleY(${Math.min(1, -db / 12)})`
      if (text.current) text.current.textContent = db < -0.5 ? `${db.toFixed(0)} dB` : '0 dB'
    })
  }, [bus])
  return (
    <div className="flex flex-col items-center gap-1" role="meter" aria-label={label}>
      <div className="relative h-24 w-2.5 overflow-hidden rounded-sm bg-raised">
        <div ref={bar} className="absolute inset-0 origin-top bg-accent" style={{ transform: 'scaleY(0)' }} />
      </div>
      <span ref={text} className="text-[10px] text-muted tabular-nums">
        0 dB
      </span>
    </div>
  )
}
