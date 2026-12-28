import { useEffect, useRef, useState, type RefObject } from 'react'
import type { GenreId } from '@shared/groove'
import { Icon } from '../components/Icon'
import { styleArt } from '../groove/styleArt'

const BARS = 120
const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Loudness around the take, 0–1 for each bar. */
async function shapeOf(file: File): Promise<number[]> {
  const ctx = new OfflineAudioContext(1, 1, 44100)
  const data = (await ctx.decodeAudioData(await file.arrayBuffer())).getChannelData(0)
  const size = Math.max(1, Math.floor(data.length / BARS))
  const step = Math.max(1, Math.floor(size / 400))
  const bars = Array.from({ length: BARS }, (_, i) => {
    let sum = 0
    let n = 0
    for (let k = i * size; k < (i + 1) * size && k < data.length; k += step, n++) sum += data[k] * data[k]
    return Math.sqrt(sum / Math.max(1, n))
  })
  const top = Math.max(...bars, 0.0001)
  return bars.map((b) => b / top)
}

/** The take as a record: its own sound drawn round the edge, turning while it plays. */
export function TakeRecord({ player, url, file, style, making, locked, onPlay }: {
  player: RefObject<HTMLAudioElement | null>; url: string; file?: File; style: GenreId; making: boolean; locked: boolean; onPlay(): void
}) {
  const [bars, setBars] = useState<number[] | null>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [length, setLength] = useState(0)
  const ready = !!file && !!url
  useEffect(() => {
    let alive = true
    setBars(null)
    setAt(0)
    setLength(0)
    setPlaying(false)
    if (file && typeof OfflineAudioContext !== 'undefined') void shapeOf(file).then((b) => alive && setBars(b), () => {})
    return () => {
      alive = false
    }
  }, [file])
  const raf = useRef(0)
  useEffect(() => {
    if (!playing) return
    const tick = (): void => {
      setAt(player.current?.currentTime ?? 0)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [playing, player])
  const done = length ? at / length : 0
  const toggle = (): void => {
    const p = player.current
    if (!p) return
    if (p.paused) void p.play().catch(() => {})
    else p.pause()
  }
  return (
    <div className="ais-record" data-playing={playing} data-making={making}>
      <div className="ais-disc">
        <svg viewBox="0 0 400 400" aria-hidden="true">
          {Array.from({ length: BARS }, (_, i) => {
            const h = 3 + (bars?.[i] ?? 0) * 34
            return <line key={i} x1={200} x2={200} y1={42} y2={42 - h} data-done={ready && i / BARS < done} style={{ animationDelay: `${(i % 30) * 50}ms` }} transform={`rotate(${(i / BARS) * 360} 200 200)`} />
          })}
        </svg>
        <div className="ais-vinyl"><i style={styleArt(style)} /></div>
        <button type="button" disabled={!ready || locked} aria-label={playing ? 'Pause the take' : 'Play the take'} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} size={34} /></button>
      </div>
      {ready && (
        <>
          <audio ref={player} src={url} onLoadedMetadata={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
            onPlay={() => { setPlaying(true); onPlay() }} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setAt(0) }} />
          <label className="ais-seek"><span>{time(at)}</span>
            <input type="range" aria-label="Position in the take" min={0} max={length || 1} step={0.1} value={Math.min(at, length || 1)} onChange={(e) => { const t = Number(e.target.value); if (player.current) player.current.currentTime = t; setAt(t) }} />
            <span>{time(length)}</span></label>
        </>
      )}
    </div>
  )
}
