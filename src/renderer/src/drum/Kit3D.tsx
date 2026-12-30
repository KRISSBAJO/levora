import { busy } from '../audio/busy'
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { InstrumentId } from '@shared/kit'
import type { AudioEngine } from '../audio/engine'
import { followKit, kitVoices, pieceOf } from '../audio/kitStrikes'
import './kit3d.css'

type Props = {
  engine: AudioEngine
  disabled?: boolean
  /** The piece being worked on, softly lit. */
  chosen?: InstrumentId
  /** What a tap does. Plays the drum if left out. */
  onPlay?(id: InstrumentId): void
  onDrop?(id: InstrumentId, e: DragEvent): void
  /** Shown where the 3D kit cannot be drawn. */
  fallback?: ReactNode
}

/** The kit in 3D: it moves with what is heard, and can be played and turned. */
export function Kit3D({ engine, disabled = false, chosen, onPlay, onDrop, fallback }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const rotate = useRef<HTMLButtonElement>(null)
  const [flat, setFlat] = useState(false)
  const [ready, setReady] = useState(false)
  const play = useRef(onPlay)
  play.current = onPlay
  useEffect(() => {
    const el = canvas.current!
    let closed = false
    let dispose: (() => void) | null = null
    const release = followKit(engine,
      (name, strength) => { if (dispose) el.dispatchEvent(new CustomEvent('strike', { detail: { name, strength } })) },
      () => el.dispatchEvent(new Event('silence')))
    const hit = (event: Event) => {
      if (el.getAttribute('aria-disabled') === 'true') return
      const id = kitVoices[(event as CustomEvent).detail]
      if (play.current) play.current(id)
      else void engine.audition(id)
    }
    el.addEventListener('playhit', hit)
    void import('../../../../website/kitScene.js').then(({ mountKit }) => {
      if (closed) return
      busy(1.6)
      dispose = mountKit(el, label.current!, rotate.current!, () => setFlat(true))
      if (dispose) setReady(true)
      else setFlat(true)
    }).catch(() => { if (!closed) setFlat(true) })
    return () => {
      closed = true
      release()
      dispose?.()
      el.removeEventListener('playhit', hit)
    }
  }, [engine])

  const light = (id?: InstrumentId) => canvas.current?.dispatchEvent(new CustomEvent('choose', { detail: id && pieceOf(id) }))
  useEffect(() => { if (ready) light(chosen) }, [ready, chosen])

  /** The drum under the pointer while something is dragged over the kit. */
  const under = (e: DragEvent): InstrumentId | undefined => {
    const detail: { clientX: number; clientY: number; name?: string } = { clientX: e.clientX, clientY: e.clientY }
    canvas.current?.dispatchEvent(new CustomEvent('locate', { detail }))
    return detail.name ? kitVoices[detail.name] : undefined
  }
  const drops = onDrop && {
    onDragOver: (e: DragEvent) => { const id = under(e); light(id ?? chosen); if (id) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } },
    onDragLeave: () => light(chosen),
    onDrop: (e: DragEvent) => { e.preventDefault(); const id = under(e); light(chosen); if (id) onDrop(id, e) }
  }
  return <div className="instrument-view">
    <canvas ref={canvas} tabIndex={0} aria-disabled={disabled} hidden={flat} {...drops}
      aria-label="Play drums with keys 1 to 9, rotate with arrow keys" />
    {flat && (fallback ?? <div className="grid grid-cols-3 gap-2 p-6">
      {Object.entries(kitVoices).map(([key,id]) => <button key={id} disabled={disabled} className="tool capitalize"
        onClick={() => onPlay ? onPlay(id) : void engine.audition(id)}>{key}</button>)}
    </div>)}
    <div hidden={flat} className="kit-caption">
      <span ref={label}>Tap a drum to play</span>
      <button ref={rotate}>Drag to rotate ↻</button>
    </div>
  </div>
}
