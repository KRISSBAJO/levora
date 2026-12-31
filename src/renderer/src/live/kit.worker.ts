/// <reference lib="webworker" />
import { mountKit } from '../../../../website/prismStage.js'
import manrope from '../assets/manrope.woff2?url'

/**
 * The show's 3D drum kit, off the main thread. Building it takes about a second, and the
 * scheduler works only 0.12 s ahead: on the main thread, opening it mid-song would cost beats.
 *
 * The scene was written for a page, so the few page things it touches are stood in for here.
 */
export type KitMessage =
  | { canvas: OffscreenCanvas; w: number; h: number; ratio: number; calm: boolean }
  | { w: number; h: number }
  | { strike: string; strength: number; open: boolean }
  | { swing: string; delay: number }
  | { silence: true }
  | { playing: boolean }

type Stage = OffscreenCanvas & { clientWidth: number; clientHeight: number; id: string }
let stage: Stage | null = null
let resized: () => void = () => undefined
let calm = false
let playing = false
let turning = false
let time = 0
let last = 0
let size = { w: 0, h: 0 }

function setUp(ratio: number): void {
  Object.assign(self, {
    window: { devicePixelRatio: ratio },
    document: { createElement: () => new OffscreenCanvas(1, 1) },
    matchMedia: () => ({ matches: calm }),
    ResizeObserver: class {
      constructor(callback: () => void) { resized = callback }
      observe(): void { /* sizes arrive as messages */ }
      disconnect(): void { /* nothing to release */ }
    }
  })
}

/** While the band plays, the camera drifts slowly round the front of the kit. */
function drift(now: number): void {
  if (!playing || calm || !stage) { turning = false; return }
  time += Math.min(0.1, (now - last) / 1000)
  last = now
  stage.dispatchEvent(new CustomEvent('turn', { detail: 0.3 + 0.24 * Math.sin(time * 0.22) }))
  requestAnimationFrame(drift)
}

onmessage = async ({ data }: MessageEvent<KitMessage>) => {
  if ('canvas' in data) {
    calm = data.calm
    setUp(data.ratio)
    // The name on the bass drum; without the font it is still written, in Arial.
    const font = new FontFace('Manrope', `url(${manrope})`, { weight: '200 800' })
    await font.load().then(f => (self as unknown as { fonts: FontFaceSet }).fonts.add(f)).catch(() => undefined)
    const canvas = Object.assign(data.canvas, { clientWidth: size.w || data.w, clientHeight: size.h || data.h, id: 'kit' }) as Stage
    const made = mountKit(canvas as unknown as HTMLCanvasElement, {} as HTMLElement, {} as HTMLButtonElement, () => postMessage('lost'), { smoke: false })
    if (!made) return postMessage('lost')
    stage = canvas
    postMessage('ready')
    start()
  } else if ('w' in data) {
    size = data
    if (stage) { Object.assign(stage, { clientWidth: data.w, clientHeight: data.h }); resized() }
  } else if ('strike' in data) {
    stage?.dispatchEvent(new CustomEvent('strike', { detail: { name: data.strike, strength: data.strength, open: data.open } }))
  } else if ('swing' in data) {
    // A worker's clock starts later than the page's, so the time left is what is sent.
    stage?.dispatchEvent(new CustomEvent('swing', { detail: { name: data.swing, when: performance.now() + data.delay } }))
  } else if ('silence' in data) {
    stage?.dispatchEvent(new Event('silence'))
  } else {
    playing = data.playing
    start()
  }
}
function start(): void {
  if (!stage || !playing || turning || calm) return
  turning = true
  last = performance.now()
  requestAnimationFrame(drift)
}
