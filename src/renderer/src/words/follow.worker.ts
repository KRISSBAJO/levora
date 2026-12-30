/** Listens on its own thread, so neither the screen nor the band ever waits for it. */
import * as ort from 'onnxruntime-web/wasm'
import { wordPieces } from '@shared/ai/wordPieces'
import { SongFinder, SongProof, type Guess, type Tune } from '@shared/ai/songFinder'
import { WordTracker, type Heard, type Path, type TrackPage } from '@shared/ai/wordTracker'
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
  | { do: 'songs'; songs: Tune[] }
  | { do: 'page'; page: number; end: boolean }
  | { do: 'look'; song: number; sound: Float32Array; seconds: number }
export type FromEar = { ready: true } | { song: number; heard: Heard; guesses: Guess[] | null; found: Guess | null } | { error: string }

const say = (m: FromEar): void => self.postMessage(m)
let ear: WordEar | null = null
let spell: (word: string) => number[] = () => []
let tracker: WordTracker | null = null
let song = -1
/** Where the operator went while a look was under way: what was heard before it no longer counts. */
let moved = false
let finder: SongFinder | null = null
/** The song it probably is, while the next words are awaited. */
let proof: SongProof | null = null
/** Tried of the song on the screen, while another is looked for. */
const FEW = 12
/** Looks in a row that did not hear the song on the screen. After two, it may be another song. */
let lost = 0
/** A slide of the song is on the screen. */
let begun = false
const LOST = 2

const none = (song: number): void => say({ song, heard: { page: -1, sure: 0, left: 0, at: -1, singing: false }, guesses: null, found: null })

function forget(): void {
  finder?.forget()
  proof = null
}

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
    // Before the first slide and after the last, any song may come.
    begun = m.page >= 0 && m.page < m.pages.length
    lost = begun ? 0 : LOST
    forget()
  } else if (m.do === 'songs') {
    finder = new SongFinder(m.songs, spell)
    const runs = finder.runs()
    await ear?.learn(runs.map((r) => r.ids))
  } else if (m.do === 'page') {
    tracker?.reset(m.page)
    moved = true
    begun = !m.end
    lost = begun ? 0 : LOST
    forget()
  } else if (ear && tracker && m.song === song) {
    const mine = tracker
    moved = false
    const h = await ear.hear(m.sound)
    const try_ = (paths: Path[]): Promise<Float32Array[]> => ear!.compare(h, paths.map((p) => p.ids))
    const paths = mine.paths(lost >= LOST ? FEW : undefined)
    const fits = await try_(paths)
    if (mine !== tracker) return none(m.song)
    if (!moved) mine.hear(paths, fits, m.seconds)
    const heard = moved ? { ...mine.where(), singing: false } : mine.where()
    // Sure of the place: the page turns there by itself.
    if (heard.singing && heard.sure >= 0.85) begun = true
    if (!moved) lost = heard.singing && begun ? 0 : lost + 1
    let found: Guess | null = null
    if (moved || lost < LOST || !finder) forget()
    else {
      const seek = finder
      const prove = async (): Promise<void> => {
        const p = proof!
        const next = p.paths()
        const got = await try_(next)
        // The operator may have chosen a song meanwhile.
        if (moved || p !== proof) return
        const known = p.hear(next, got, m.seconds)
        if (known) found = known
        if (known !== null) forget()
      }
      if (proof) await prove()
      else {
        const runs = seek.runs()
        const got = await ear.compare(h, runs.map((r) => r.ids))
        if (moved || seek !== finder) return none(m.song)
        seek.hear(runs, got)
        const lead = seek.lead()
        if (lead) {
          proof = new SongProof(lead.tune, lead.page, spell)
          await prove()
        }
      }
      if (moved) return none(m.song)
    }
    say({ song, heard, guesses: lost >= LOST ? (finder?.guesses() ?? null) : null, found })
  } else none(m.song)
}
let queue = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<ToEar>) => {
  const run = (): Promise<void> => work(data).catch((err: unknown) => say({ error: err instanceof Error ? err.message : String(err) }))
  // The model does one thing at a time; what the operator does counts at once.
  if (data.do === 'song' || data.do === 'page') void run()
  else queue = queue.then(run)
}
