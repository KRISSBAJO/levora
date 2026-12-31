import { memo, useEffect, useRef, useState } from 'react'
import { followKit } from '../audio/kitStrikes'
import type { AudioEngine } from '../audio/engine'
import { Cinema } from '../display/Cinema'
import { cinematics, type Scene } from '../display/looks'
import type { KitMessage } from './kit.worker'
import type { LiveState } from './stageLogic'
import './stageShow.css'

export const showChoices = ['Auto', ...cinematics, 'Liquid Gold', 'Off'] as const
export type ShowChoice = (typeof showChoices)[number]
const KEY = 'levora.stageShow.v1'

export function readShow(): ShowChoice {
  try {
    const saved = localStorage.getItem(KEY)
    return showChoices.find(c => c === saved) ?? 'Auto'
  } catch { return 'Auto' }
}
export function saveShow(choice: ShowChoice): void {
  try { localStorage.setItem(KEY, choice) } catch { /* it still holds until Levora closes */ }
}

/** Auto follows the feel: open sky for worship, fire for praise. */
export function sceneFor(choice: ShowChoice, feel: LiveState['feel']): Scene {
  return choice === 'Auto' || choice === 'Off' ? (feel === 'praise' ? 'Holy Fire' : 'Heavens') : choice
}

/**
 * The show behind the Performance view: a living sky and a drum kit that plays what the band
 * plays. It only listens. The sky and the kit are drawn in workers and the light on
 * each beat is a compositor animation, so none of it stands between the operator's buttons,
 * the scheduler and the sound.
 */
export function StageShow({ engine, state, choice }: { engine: AudioEngine; state: LiveState; choice: ShowChoice }) {
  const playing = state.transport !== 'stopped'
  return (
    <div className="show" data-playing={playing} data-level={state.intensity} aria-hidden="true">
      <Cinema scene={sceneFor(choice, state.feel)} speed={playing ? 0.6 + state.intensity * 0.28 : 0.35} fps={30} />
      <div className="show-shade" />
      <Kit engine={engine} playing={playing} />
    </div>
  )
}

const Kit = memo(function Kit({ engine, playing }: { engine: AudioEngine; playing: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const worker = useRef<Worker | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const box = root.current!
    const calm = !!window.matchMedia?.('(prefers-reduced-motion:reduce)').matches
    const canvas = document.createElement('canvas')
    let kit: Worker | null = null
    let observer: ResizeObserver | null = null
    const send = (m: KitMessage, move: Transferable[] = []) => kit?.postMessage(m, move)
    if (typeof Worker !== 'undefined' && canvas.transferControlToOffscreen) {
      try {
        kit = worker.current = new Worker(new URL('./kit.worker.ts', import.meta.url), { type: 'module' })
        kit.onmessage = ({ data }) => setReady(data === 'ready')
        kit.onerror = () => setReady(false)
        box.append(canvas)
        const surface = canvas.transferControlToOffscreen()
        // Beyond this the extra sharpness costs a church PC more than anyone can see.
        send({ canvas: surface, w: box.clientWidth, h: box.clientHeight, ratio: Math.min(1.5, window.devicePixelRatio), calm }, [surface])
        observer = new ResizeObserver(() => send({ w: box.clientWidth, h: box.clientHeight }))
        observer.observe(box)
      } catch { kit = null }
    }
    const flash = (name: string, frames: Keyframe[], duration: number) =>
      box.querySelector<HTMLElement>('.show-' + name)?.animate?.(frames, { duration, easing: 'cubic-bezier(.1,.7,.3,1)' })
    const release = followKit(engine, (strike, strength, open) => {
      send({ strike, strength, open })
      if (calm) return
      if (strike === 'kick') flash('ring', [{ transform: 'scale(.35)', opacity: 0.85 * strength }, { transform: 'scale(1.25)', opacity: 0 }], 900)
      else if (strike === 'snare') flash('flare', [{ opacity: 0.6 * strength }, { opacity: 0 }], 420)
      else if (strike === 'crash' || strike === 'splash') flash('burst', [{ transform: 'scale(.6)', opacity: strength }, { transform: 'scale(1.5)', opacity: 0 }], 1500)
    }, () => {
      send({ silence: true })
      box.getAnimations?.({ subtree: true }).forEach(a => a.cancel())
    }, (swing, delay) => send({ swing, delay }))
    return () => {
      release()
      observer?.disconnect()
      kit?.terminate()
      worker.current = null
      canvas.remove()
      setReady(false)
    }
  }, [engine])
  useEffect(() => { worker.current?.postMessage({ playing } satisfies KitMessage) }, [playing, engine])
  return (
    <div className="show-kit" ref={root} data-ready={ready}>
      <i className="show-burst" /><i className="show-ring" /><i className="show-flare" />
    </div>
  )
})

export function ShowPicker({ choice, onChoose }: { choice: ShowChoice; onChoose(c: ShowChoice): void }) {
  return (
    <label className="show-picker">
      <span><b>Stage show</b><small>Auto follows Worship and Praise. Turn it off on a slow computer.</small></span>
      <select aria-label="Stage show" value={choice} onChange={e => onChoose(e.target.value as ShowChoice)}>
        {showChoices.map(c => <option key={c}>{c}</option>)}
      </select>
    </label>
  )
}
