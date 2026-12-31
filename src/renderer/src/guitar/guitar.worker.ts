/// <reference lib="webworker" />
import manrope from '../assets/manrope.woff2?url'
import { mountGuitar, type GuitarStage } from './guitarScene.js'

type Calls = { [K in Exclude<keyof GuitarStage, 'dispose'>]: [K, ...Parameters<GuitarStage[K]>] }[Exclude<keyof GuitarStage, 'dispose'>]
/** Draws the 3D guitar away from the page, so a busy picture never holds up a note. */
export type GuitarMessage = { canvas: OffscreenCanvas; calm: boolean; ratio: number } | { call: Calls }

let stage: GuitarStage | null = null
let waiting: Calls[] | null = []
const take = ([name, ...args]: Calls): void => (stage?.[name] as ((...a: unknown[]) => void) | undefined)?.(...args)

onmessage = async ({ data }: MessageEvent<GuitarMessage>) => {
  if ('call' in data) {
    if (waiting) waiting.push(data.call)
    else take(data.call)
    return
  }
  // The note names on the fingers; without the font they are still written.
  const font = new FontFace('Manrope', `url(${manrope})`, { weight: '200 800' })
  await font.load().then((f) => (self as unknown as { fonts: FontFaceSet }).fonts.add(f)).catch(() => undefined)
  try {
    stage = mountGuitar(data.canvas, { calm: data.calm, ratio: data.ratio, onLost: () => postMessage('lost') })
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
