/** Listens on its own thread, so neither the screen nor the band ever waits for it. */
import * as ort from 'onnxruntime-web/wasm'
import { wordPieces } from '@shared/ai/wordPieces'
import { WordTracker, type Heard, type TrackPage } from '@shared/ai/wordTracker'
import { WordEar } from './wordEar'

export interface ListenModel {
  wasm: ArrayBuffer
  ear: ArrayBuffer
  fit: ArrayBuffer
  tokens: string[]
}
export type ToEar =
  | { do: 'load'; model: ListenModel }
  | { do: 'song'; song: number; pages: TrackPage[]; page: number }
  | { do: 'page'; page: number }
  | { do: 'look'; song: number; sound: Float32Array; seconds: number }
export type FromEar = { ready: true } | { song: number; heard: Heard } | { error: string }

const say = (m: FromEar): void => self.postMessage(m)
let ear: WordEar | null = null
let spell: (word: string) => number[] = () => []
let tracker: WordTracker | null = null
let song = -1
/** Where the operator went while a look was under way: what was heard before it no longer counts. */
let moved = false

async function work(m: ToEar): Promise<void> {
  if (m.do === 'load') {
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmBinary = m.model.wasm
    spell = wordPieces(m.model.tokens)
    ear = await WordEar.load(ort, m.model.ear, m.model.fit)
    say({ ready: true })
  } else if (m.do === 'song') {
    tracker = new WordTracker(m.pages, spell)
    tracker.reset(m.page)
    song = m.song
    moved = true
  } else if (m.do === 'page') {
    tracker?.reset(m.page)
    moved = true
  } else if (ear && tracker && m.song === song) {
    const mine = tracker
    moved = false
    const paths = mine.paths()
    const fits = await ear.look(m.sound, paths.map((p) => p.ids))
    if (!moved) mine.hear(paths, fits, m.seconds)
    if (mine === tracker) say({ song, heard: moved ? { ...mine.where(), singing: false } : mine.where() })
  } else say({ song: m.song, heard: { page: -1, sure: 0, left: 0, singing: false } })
}
self.onmessage = ({ data }: MessageEvent<ToEar>) => {
  work(data).catch((err: unknown) => say({ error: err instanceof Error ? err.message : String(err) }))
}
