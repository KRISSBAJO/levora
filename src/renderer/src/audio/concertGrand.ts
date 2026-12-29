/**
 * The concert grand: a real piano recorded at five loudness levels, so a soft
 * touch is a soft recording and not a loud one turned down. Its files are
 * fetched the first time it is chosen.
 */
import { KEYS, VELOCITIES, type ConcertKey } from './concert/index'
import type { LiveVoice } from './liveVoice'

const FILES = import.meta.glob<string>('./concert/*.ogg', { query: '?url', import: 'default', eager: true })
export type ConcertBank = (ConcertKey & { buffer: AudioBuffer })[]

export async function loadConcert(): Promise<ConcertBank> {
  const bank: ConcertBank = []
  const left = [...KEYS]
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let k = left.shift(); k; k = left.shift()) {
      const file = await fetch(FILES[`./concert/${k.midi}.ogg`])
      if (!file.ok) throw Error(`Piano recording ${k.midi} is missing`)
      // Low strings have nothing up high to lose, and are long: half the memory at the lower rate.
      const buffer = await new OfflineAudioContext(2, 1, k.midi < 60 ? 32000 : 48000).decodeAudioData(await file.arrayBuffer())
      const last = k.levels.at(-1)!
      if (buffer.duration < last[0] + last[2]) throw Error(`Piano recording ${k.midi} is cut short`)
      bank.push({ ...k, buffer })
    }
  }))
  return bank.sort((a, b) => a.midi - b.midi)
}

/** The recording for a velocity. */
export function levelFor(velocity: number): number {
  let best = 0
  VELOCITIES.forEach((v, i) => { if (Math.abs(v - velocity) < Math.abs(VELOCITIES[best] - velocity)) best = i })
  return best
}
/** How loud a key is at a velocity, dB: a smooth line through its recordings, so changing recording is no step. */
export function loudnessAt(key: ConcertKey, velocity: number): number {
  const at = (i: number): number => key.levels[i][4]
  if (velocity <= VELOCITIES[0]) return at(0) + 26 * Math.log10(Math.max(0.05, velocity) / VELOCITIES[0])
  const i = VELOCITIES.findIndex((v) => v >= velocity)
  if (i < 0) return at(VELOCITIES.length - 1)
  const x = (velocity - VELOCITIES[i - 1]) / (VELOCITIES[i] - VELOCITIES[i - 1])
  return at(i - 1) + (at(i) - at(i - 1)) * x
}

/** Beside the other sounds: as loud as the other piano at a medium touch. */
export const CONCERT_LEVEL = 0.335

export function playConcert(ctx: BaseAudioContext, bank: ConcertBank, dest: AudioNode, midi: number, velocity: number, start: number,
  letGo: (gain: GainNode, src: AudioBufferSourceNode, fall: number, delay?: number) => void): LiveVoice | null {
  if (!bank.length) return null
  const key = bank.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a))
  const [at, tail, end, fade, , stored] = key.levels[levelFor(velocity)]
  const rate = 2 ** ((midi - key.midi + key.tune / 100) / 12)
  const src = ctx.createBufferSource()
  src.buffer = key.buffer
  src.playbackRate.value = rate
  src.loop = true
  src.loopStart = at + tail
  src.loopEnd = at + end
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(CONCERT_LEVEL * 10 ** ((loudnessAt(key, velocity) - stored) / 20), start)
  // Once it goes round, it dies away at the speed the string did.
  gain.gain.setTargetAtTime(0, start + tail / rate, 1 / (fade * rate))
  src.connect(gain).connect(dest)
  src.start(start, at)
  const over = start + tail / rate + 7 / (fade * rate)
  src.stop(over)
  return {
    src,
    gain,
    end: over,
    tuning: [src.detune],
    // Heavy bass strings take longer to stop. The top strings of a grand have no dampers at all.
    release: (delay) => letGo(gain, src, midi > 88 ? 0.7 : midi < 45 ? 0.13 : 0.085, delay),
    onEnded: (cb) => {
      src.onended = () => {
        src.disconnect()
        gain.disconnect()
        cb()
      }
    }
  }
}
