/**
 * What a grand piano does besides its notes: the key coming back up, the
 * strings as the damper meets them, the pedal under the foot, and every free
 * string humming along with what is played (strings.worklet.js).
 */
import file from './concert/touch.ogg?url'
import worklet from './strings.worklet.js?url&no-inline'
import { KEYS } from './concert/index'
import { KEY_UP, PEDAL, SECONDS, STRING_UP, type Clip } from './concert/touch'
import { CONCERT_LEVEL } from './concertGrand'

export async function loadTouch(): Promise<AudioBuffer> {
  const got = await fetch(file)
  if (!got.ok) throw Error('Piano touch recordings are missing')
  const buffer = await new OfflineAudioContext(2, 1, 32000).decodeAudioData(await got.arrayBuffer())
  if (buffer.duration < SECONDS - 0.1) throw Error('Piano touch recordings are cut short')
  return buffer
}

/** One of the small sounds: where it is, how loud, and how much faster or slower to play it. */
export interface Noise {
  clip: Clip
  gain: number
  rate: number
}
const db = (v: number): number => 10 ** (v / 20)
/** Half way round is a real piano; all the way is four times as loud. */
export const amount = (v: number): number => (v / 0.5) ** 2
const near = <T extends [number, ...Clip]>(rows: T[], midi: number): T => rows.reduce((a, b) => (Math.abs(b[0] - midi) < Math.abs(a[0] - midi) ? b : a))
const rest = ([, at, length, gain]: [number, ...Clip]): Clip => [at, length, gain]

/** A key coming back up. The longer it was held, the less there is to hear. */
export function keyUp(midi: number, velocity: number, seconds: number): Noise {
  const clip = rest(near(KEY_UP, midi))
  return { clip, gain: CONCERT_LEVEL * clip[2] * db(-37 - 2 * seconds) * (0.18 + 0.82 * velocity * velocity), rate: 1 }
}
/** The damper meeting a string that is still sounding. The top strings have none. */
export function stringUp(midi: number, velocity: number, seconds: number): Noise | null {
  if (midi > 88) return null
  const row = near(STRING_UP, midi)
  const clip = rest(row)
  const gain = CONCERT_LEVEL * clip[2] * db(-4 - (midi < 45 ? 7 : 9) * seconds) * velocity * velocity
  const tune = KEYS.find((k) => k.midi === row[0])?.tune ?? 0
  return gain < 1e-5 ? null : { clip, gain, rate: 2 ** ((midi - row[0] + tune / 100) / 12) }
}
export function pedalNoise(down: boolean, take: number): Noise {
  const clip = PEDAL[down ? 'down' : 'up'][take % 2]
  return { clip, gain: CONCERT_LEVEL * clip[2] * db(down ? -20 : -19), rate: 1 }
}

const ready = new WeakMap<BaseAudioContext, Promise<boolean>>()
/** Has the string model ready on an audio device. False where it cannot run; the piano then plays without it. */
export function stringsReady(ctx: BaseAudioContext): Promise<boolean> {
  let r = ready.get(ctx)
  if (!r) {
    r = ctx.audioWorklet ? ctx.audioWorklet.addModule(worklet).then(() => true, () => false) : Promise.resolve(false)
    ready.set(ctx, r)
  }
  return r
}

/** The free strings of one piano. */
export class StringRing {
  private node: AudioWorkletNode
  private out: GainNode
  private resting = false
  private joined = true
  private leaving?: ReturnType<typeof setTimeout>

  constructor(ctx: BaseAudioContext, private input: AudioNode, private dest: AudioNode, private loud: number, lift: number) {
    this.node = new AudioWorkletNode(ctx, 'levora-strings', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 1, channelCountMode: 'explicit' })
    this.out = ctx.createGain()
    this.out.gain.value = amount(loud)
    input.connect(this.node).connect(this.out).connect(dest)
    this.lift(lift)
  }
  level(v: number, t: number): void {
    this.loud = v
    if (!this.resting) this.out.gain.setTargetAtTime(amount(v), t, 0.03)
  }
  /** Rests while the computer is short of time: the quietest part of a piano, and not the cheapest. */
  rest(on: boolean): void {
    if (on === this.resting) return
    this.resting = on
    clearTimeout(this.leaving)
    // Faded, or it would be heard to go.
    this.out.gain.setTargetAtTime(on ? 0 : amount(this.loud), this.out.context.currentTime, 0.06)
    if (on) {
      this.leaving = setTimeout(() => {
        this.joined = false
        this.input.disconnect(this.node)
        this.out.disconnect()
      }, 500)
    } else if (!this.joined) {
      this.joined = true
      this.input.connect(this.node)
      this.out.connect(this.dest)
    }
  }
  /** How far the pedal holds the dampers off, 0–1. */
  lift(lift: number): void {
    this.node.port.postMessage({ lift })
  }
  key(key: number, down: boolean): void {
    this.node.port.postMessage({ key, down })
  }
  close(): void {
    clearTimeout(this.leaving)
    this.node.port.postMessage({ end: true })
    this.node.port.close()
    this.node.disconnect()
    this.out.disconnect()
  }
}
