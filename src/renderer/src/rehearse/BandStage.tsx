import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AudioEngine } from '../audio/engine'
import { Loader } from '../components/Loader'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import type { BandMessage } from './band.worker'
import { PLACES, type PlayerId } from './bandView'
import './rehearse.css'

const ICONS: Record<PlayerId, BandIconName> = { organ: 'organ', keys: 'piano', bass: 'finger', guitar: 'guitar', sax: 'sax', trumpet: 'trumpet', percussion: 'congas' }
type Call = Extract<BandMessage, { call: unknown }>['call']
interface Props {
  engine: AudioEngine
  /** Who is in the band. */
  on: Record<PlayerId, boolean>
  lead: PlayerId | null
  /** What a player's button says when pointed at. */
  about(id: PlayerId): string
  disabled: boolean
  onTap(id: PlayerId): void
  playing: boolean
  praise: boolean
  energy: number
  /** The drum kit, in the middle. */
  children: ReactNode
}
/** The band round the kit. It only listens: it is drawn in a worker and never stands between a tap and the sound. */
export function BandStage({ engine, on, lead, about, disabled, onTap, playing, praise, energy, children }: Props) {
  const box = useRef<HTMLDivElement>(null), worker = useRef<Worker | null>(null)
  const [drawn, setDrawn] = useState(false)
  const [building, setBuilding] = useState(false)
  const call = (...c: Call): void => worker.current?.postMessage({ call: c } satisfies BandMessage)
  useEffect(() => {
    const el = box.current!, canvas = document.createElement('canvas')
    // On a phone the stage is wider than the screen: begin in the middle, at the kit.
    el.parentElement!.scrollLeft = (el.clientWidth - el.parentElement!.clientWidth) / 2
    if (typeof Worker === 'undefined' || !canvas.transferControlToOffscreen) return
    let watch: ResizeObserver | null = null
    const waiting = new Set<number>()
    const clear = (): void => { waiting.forEach((id) => window.clearTimeout(id)); waiting.clear() }
    try {
      const w = (worker.current = new Worker(new URL('./band.worker.ts', import.meta.url), { type: 'module' }))
      setBuilding(true)
      w.onmessage = ({ data }) => { setBuilding(false); setDrawn(data === 'ready') }
      w.onerror = () => { setBuilding(false); setDrawn(false) }
      el.prepend(canvas)
      const surface = canvas.transferControlToOffscreen()
      w.postMessage({ canvas: surface, calm: !!window.matchMedia?.('(prefers-reduced-motion:reduce)').matches, ratio: Math.min(1.5, window.devicePixelRatio) } satisfies BandMessage, [surface])
      watch = new ResizeObserver(() => call('size', el.clientWidth, el.clientHeight))
      watch.observe(el)
    } catch { worker.current = null; setBuilding(false) }
    const release = [
      engine.onBandNote((n) => {
        if (!n) { clear(); return call('silence') }
        const id = window.setTimeout(() => { waiting.delete(id); call('note', n.who, n.midi, n.velocity, n.length) }, n.delay)
        waiting.add(id)
      }),
      engine.onStrain(() => call('ease')),
      // The band was cut short, for a break or a jump.
      engine.onDrumHit((sound) => { if (!sound) { clear(); call('silence') } })
    ]
    return () => {
      release.forEach((f) => f())
      clear()
      watch?.disconnect()
      worker.current?.terminate()
      worker.current = null
      canvas.remove()
      setDrawn(false)
    }
  }, [engine])
  const who = PLACES.filter((p) => on[p.id]).map((p) => p.id).join()
  useEffect(() => call('players', on, lead), [who, lead]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => call('mood', playing, praise, energy), [playing, praise, energy])

  return <div className="bs">
    <div className="bs-room" ref={box} data-drawn={drawn} data-building={building}>
      <div className="bs-kit">{children}</div>
      {building && <Loader what="The band is setting up" fill />}
      <section aria-label="Band">
        {PLACES.map(({ id, name, at }) => <button key={id} style={{ left: `${at * 100}%` }} disabled={disabled} aria-pressed={on[id]} data-lead={lead === id} title={about(id)} onClick={() => onTap(id)}>
          <BandIcon name={ICONS[id]} size={34} /><span>{name}</span>
        </button>)}
      </section>
    </div>
  </div>
}
