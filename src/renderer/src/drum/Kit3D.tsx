import { busy } from '../audio/busy'
import { Loader } from '../components/Loader'
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { InstrumentId } from '@shared/kit'
import type { AudioEngine } from '../audio/engine'
import { followKit, kitVoices, pieceOf } from '../audio/kitStrikes'
import './kit3d.css'

/** The glass kit from the front page, or the wooden one. Kept on this computer. */
type Look = 'glass' | 'wood'
const KEY = 'levora.kitLook'
const saved = (): Look => { try { return localStorage.getItem(KEY) === 'wood' ? 'wood' : 'glass' } catch { return 'glass' } }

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
  const [look, setLook] = useState(saved)
  const [flat, setFlat] = useState(false)
  const [ready, setReady] = useState(false)
  const play = useRef(onPlay)
  play.current = onPlay
  useEffect(() => {
    const el = canvas.current!
    let closed = false
    let dispose: (() => void) | null = null
    const release = followKit(engine,
      (name, strength, open) => { if (dispose) el.dispatchEvent(new CustomEvent('strike', { detail: { name, strength, open } })) },
      () => el.dispatchEvent(new Event('silence')),
      (name, delay) => { if (dispose) el.dispatchEvent(new CustomEvent('swing', { detail: { name, when: performance.now() + delay } })) })
    const hit = (event: Event) => {
      if (el.getAttribute('aria-disabled') === 'true') return
      const id = kitVoices[(event as CustomEvent).detail]
      if (play.current) play.current(id)
      else void engine.audition(id)
    }
    el.addEventListener('playhit', hit)
    const scene = look === 'wood' ? import('../../../../website/kitScene.js') : import('../../../../website/prismStage.js')
    // Building it holds up the page for a moment: the loader is on the screen, and moving, before that.
    void Promise.all([scene, new Promise((go) => window.setTimeout(go, 200))]).then(([{ mountKit }]) => {
      if (closed) return
      busy(1.6)
      dispose = mountKit(el, label.current!, rotate.current!, () => setFlat(true), { smoke: false, angle: 0.3 })
      if (dispose) setReady(true)
      else setFlat(true)
    }).catch(() => { if (!closed) setFlat(true) })
    return () => {
      closed = true
      release()
      dispose?.()
      el.removeEventListener('playhit', hit)
    }
  }, [engine, look])
  const swap = () => {
    const next = look === 'glass' ? 'wood' : 'glass'
    try { localStorage.setItem(KEY, next) } catch { /* it still holds until Levora closes */ }
    setReady(false)
    setLook(next)
  }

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
  return <div className="instrument-view" data-ready={ready || flat}>
    {!ready && !flat && <Loader what="Drums" fill />}
    <canvas key={look} ref={canvas} tabIndex={0} aria-disabled={disabled} hidden={flat} {...drops}
      aria-label="Play drums with keys 1 to 9, rotate with arrow keys" />
    {flat && (fallback ?? <div className="grid grid-cols-3 gap-2 p-6">
      {Object.entries(kitVoices).map(([key,id]) => <button key={id} disabled={disabled} className="tool capitalize"
        onClick={() => onPlay ? onPlay(id) : void engine.audition(id)}>{key}</button>)}
    </div>)}
    <div hidden={flat} className="kit-caption">
      <span ref={label}>Tap a drum to play</span>
      <button type="button" onClick={swap}>{look === 'glass' ? 'Wooden kit' : 'Glass kit'}</button>
      <button ref={rotate}>Drag to rotate ↻</button>
    </div>
  </div>
}
