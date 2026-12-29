/// <reference lib="webworker" />
import manrope from '../assets/manrope.woff2?url'
import { mountPiano, type Body, type PianoStage } from './pianoScene.js'
import type { Range, View } from './pianoView'

/** Draws the 3D piano away from the page, so a busy picture never holds up a note. */
export type PianoMessage =
  | { canvas: OffscreenCanvas; calm: boolean; ratio: number }
  | { size: { w: number; h: number; range: Range; view: View } }
  | { body: Body; tint: string }
  | { light: number; color: string; on: boolean; strength: number; who: string }
  | { foot: number; tune: number }
  | { panel: number[] }
  | { clear: string }

let stage: PianoStage | null = null
let waiting: PianoMessage[] | null = []

function take(m: PianoMessage): void {
  if (!stage) return
  if ('size' in m) stage.size(m.size.w, m.size.h, m.size.range, m.size.view)
  else if ('body' in m) stage.body(m.body, m.tint)
  else if ('light' in m) stage.light(m.light, m.color, m.on, m.strength, m.who)
  else if ('foot' in m) stage.inside(m.foot, m.tune)
  else if ('panel' in m) stage.panel(m.panel)
  else if ('clear' in m) stage.clear(m.clear)
}
onmessage = async ({ data }: MessageEvent<PianoMessage>) => {
  if (!('canvas' in data)) {
    if (waiting) waiting.push(data)
    else take(data)
    return
  }
  // The name on the front; without the font it is still written.
  const font = new FontFace('Manrope', `url(${manrope})`, { weight: '200 800' })
  await font.load().then((f) => (self as unknown as { fonts: FontFaceSet }).fonts.add(f)).catch(() => undefined)
  try {
    stage = mountPiano(data.canvas, { calm: data.calm, ratio: data.ratio, onLost: () => postMessage('lost') })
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
