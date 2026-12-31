/// <reference lib="webworker" />
import { fingering } from '@shared/band/sax'
import { valves } from '@shared/band/trumpet'
import manrope from '../assets/manrope.woff2?url'
import { mountBand, type BandScene } from './bandScene.js'
import type { PlayerId } from './bandView'

type Calls =
  | ['size', number, number]
  | ['players', Partial<Record<PlayerId, boolean>>, PlayerId | null]
  | ['mood', boolean, boolean, number]
  | ['note', PlayerId, number, number, number]
  | ['ease']
  | ['silence']
/** Draws the band away from the page, so a busy picture never holds up a note. */
export type BandMessage = { canvas: OffscreenCanvas; calm: boolean; ratio: number } | { call: Calls }

let stage: BandScene | null = null
let waiting: Calls[] | null = []
function take(c: Calls): void {
  if (!stage) return
  if (c[0] === 'note') {
    const [, who, midi, velocity, length] = c
    stage.note(who, midi, velocity, length, who === 'sax' ? fingering('alto', midi) : who === 'trumpet' ? { valves: valves('open', midi) } : null)
  } else if (c[0] === 'size') stage.size(c[1], c[2])
  else if (c[0] === 'players') stage.players(c[1], c[2])
  else if (c[0] === 'mood') stage.mood(c[1], c[2], c[3])
  else if (c[0] === 'ease') stage.ease()
  else stage.silence()
}
onmessage = async ({ data }: MessageEvent<BandMessage>) => {
  if ('call' in data) {
    if (waiting) { if (data.call[0] !== 'note') waiting.push(data.call) } else take(data.call)
    return
  }
  const font = new FontFace('Manrope', `url(${manrope})`, { weight: '200 800' })
  await font.load().then((f) => (self as unknown as { fonts: FontFaceSet }).fonts.add(f)).catch(() => undefined)
  try {
    stage = mountBand(data.canvas, { calm: data.calm, ratio: data.ratio, onLost: () => postMessage('lost') })
    const early = waiting ?? []
    waiting = null
    early.forEach(take)
    postMessage(stage ? 'ready' : 'lost')
  } catch (e) {
    console.error(e)
    waiting = null
    stage = null
    postMessage('lost')
  }
}
