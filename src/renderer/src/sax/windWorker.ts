/// <reference lib="webworker" />
import manrope from '../assets/manrope.woff2?url'
import type { MountWind, WindScene } from './windStage.js'

type Calls = { [K in Exclude<keyof WindScene, 'dispose'>]: [K, ...Parameters<WindScene[K]>] }[Exclude<keyof WindScene, 'dispose'>]
/** Draws a 3D horn away from the page, so a busy picture never holds up a note. */
export type WindMessage = { canvas: OffscreenCanvas; calm: boolean; ratio: number } | { call: Calls }

/** Answers the page with the horn that `mount` draws. */
export function serve(mount: MountWind<never>): void {
  let stage: WindScene | null = null
  let waiting: Calls[] | null = []
  const take = ([name, ...args]: Calls): void => (stage?.[name] as ((...a: unknown[]) => void) | undefined)?.(...args)

  onmessage = async ({ data }: MessageEvent<WindMessage>) => {
    if ('call' in data) {
      if (waiting) waiting.push(data.call)
      else take(data.call)
      return
    }
    // The maker's name on the bell; without the font it is still engraved.
    const font = new FontFace('Manrope', `url(${manrope})`, { weight: '200 800' })
    await font.load().then((f) => (self as unknown as { fonts: FontFaceSet }).fonts.add(f)).catch(() => undefined)
    try {
      stage = mount(data.canvas, { calm: data.calm, ratio: data.ratio, onLost: () => postMessage('lost') })
      const early = waiting ?? []
      waiting = null
      early.forEach(take)
      postMessage(stage ? 'ready' : 'lost')
    } catch {
      waiting = null
      stage = null
      postMessage('lost')
    }
  }
}
