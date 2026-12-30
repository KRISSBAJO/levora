/** The listening model: how well the last few seconds of sound fit words that are already known. Nothing leaves this computer. */
import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm'

export const EAR_RATE = 16000
/** The model hears eight seconds: six of the singers and the quiet after them. */
const ROOM = 8 * EAR_RATE
export const LOOK_SECONDS = 6
/** Start, English, write down, no times: how the model is told what it is doing. */
const LEAD = [50258, 50259, 50359, 50363]
const END = 50257
/** How far the words' own likelihood is taken off: a common phrase must not win by being common. */
const COMMON = 0.8

interface Engine {
  InferenceSession: { create(model: ArrayBuffer | Uint8Array, options: InferenceSession.SessionOptions): Promise<InferenceSession> }
  Tensor: typeof Tensor
}

export class WordEar {
  private quiet: Tensor | null = null
  private readonly plain = new Map<string, Float32Array>()
  private constructor(private readonly ort: Engine, private readonly ear: InferenceSession, private readonly fit: InferenceSession) {}

  static async load(ort: Engine, ear: ArrayBuffer | Uint8Array, fit: ArrayBuffer | Uint8Array): Promise<WordEar> {
    const options = { executionProviders: ['wasm'] }
    return new WordEar(ort, await ort.InferenceSession.create(ear, options), await ort.InferenceSession.create(fit, options))
  }

  /** What was heard, ready to be compared with any words. */
  async hear(sound: Float32Array): Promise<Tensor> {
    const room = new Float32Array(ROOM)
    room.set(sound.subarray(-LOOK_SECONDS * EAR_RATE))
    return (await this.ear.run({ sound: new this.ort.Tensor('float32', room, [1, ROOM]) })).h as Tensor
  }
  private async score(runs: readonly number[][], h: Tensor): Promise<Float32Array[]> {
    const long = Math.max(...runs.map((r) => r.length))
    const wide = LEAD.length + long
    const ids = new BigInt64Array(runs.length * wide).fill(BigInt(END))
    runs.forEach((r, i) => [...LEAD, ...r].forEach((id, k) => (ids[i * wide + k] = BigInt(id))))
    const out = (await this.fit.run({ ids: new this.ort.Tensor('int64', ids, [runs.length, wide]), h })).fit.data as Float32Array
    return runs.map((r, i) => out.slice(i * long, i * long + r.length))
  }

  /** What the model expects of these words before it hears anything, worked out once. */
  async learn(runs: readonly number[][]): Promise<void> {
    const fresh = runs.filter((r) => !this.plain.has(r.join()))
    if (fresh.length) {
      this.quiet ??= await this.hear(new Float32Array(LOOK_SECONDS * EAR_RATE))
      const z = await this.score(fresh, this.quiet)
      fresh.forEach((r, i) => this.plain.set(r.join(), z[i]))
    }
  }
  /** For each piece of each run of words: how much likelier the sound makes it. */
  async compare(h: Tensor, runs: readonly number[][]): Promise<Float32Array[]> {
    if (!runs.length) return []
    await this.learn(runs)
    const got = await this.score(runs, h)
    return got.map((g, i) => {
      const z = this.plain.get(runs[i].join())!
      return g.map((v, k) => v - COMMON * z[k])
    })
  }
}
