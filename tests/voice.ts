/** A made-up singer: a buzzing voice through vowels, with vibrato, slides, consonants, breaths and human timing. */
import { EAR_RATE, type KnownTune } from '../src/shared/ai/singer'

export interface SingOptions {
  /** Semitones from the tune as written. */
  shift?: number
  bpm?: number
  /** Seconds of silence first. */
  wait?: number
  /** Spread of the timing, in seconds. */
  loose?: number
  /** Spread of the pitch, in semitones. */
  wobble?: number
  vibrato?: number
  /** Room noise, 0–1. */
  noise?: number
  /** Speed at the end over speed at the start. */
  drift?: number
  seed?: number
  /** Beats to sing. */
  beats?: number
  /** The first beat sung. */
  from?: number
}
export function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export interface Sung {
  sound: Float32Array
  /** When each beat of the tune was meant to fall, by beat number. */
  timeOf(beat: number): number
}
export function sing(tune: Pick<KnownTune, 'notes' | 'bpm'>, o: SingOptions = {}): Sung {
  const { shift = 0, bpm = tune.bpm, wait = 0.6, loose = 0.02, wobble = 0.12, vibrato = 0.35, noise = 0.002, drift = 1, seed = 1, beats = 48, from = 0 } = o
  const rand = random(seed)
  const bell = (): number => (rand() + rand() + rand() + rand() - 2) * 1.0
  const timeOf = (beat: number): number => {
    // Speed goes evenly from 1 to `drift` over the beats sung.
    const b = beat - from
    const k = (drift - 1) / beats
    return wait + (60 / bpm) * (k ? Math.log(1 + k * b) / k : b)
  }
  const notes = tune.notes.filter((n) => n.beat >= from && n.beat < from + beats)
  const end = timeOf(from + beats) + 0.5
  const sound = new Float32Array(Math.ceil(end * EAR_RATE))
  // The pitch and strength of the voice, sample by sample.
  const pitch = new Float32Array(sound.length)
  const power = new Float32Array(sound.length)
  notes.forEach((n, i) => {
    const start = timeOf(n.beat) + bell() * loose
    const next = notes[i + 1]
    const breath = !next || next.beat - n.beat - n.beats > 0.2 || i % 9 === 8
    const stop = timeOf(n.beat + n.beats) - (breath ? 0.18 : 0.03)
    const midi = n.midi + shift + bell() * wobble
    const loud = 0.13 + rand() * 0.05
    const consonant = rand() < 0.75 ? 0.05 : 0
    for (let s = Math.max(0, Math.round(start * EAR_RATE)); s < stop * EAR_RATE && s < sound.length; s++) {
      const t = s / EAR_RATE - start
      const slide = -0.8 * Math.exp(-t / 0.035)
      pitch[s] = midi + slide + (t > 0.25 ? vibrato * Math.sin(2 * Math.PI * 5.4 * t) : 0)
      power[s] = loud * Math.min(1, t / 0.04) * Math.min(1, (stop - s / EAR_RATE) / 0.05)
    }
    for (let s = Math.round((start - consonant) * EAR_RATE); s < start * EAR_RATE; s++) if (s > 0 && s < sound.length) { power[s] *= 0.15; sound[s] += (rand() - 0.5) * 0.04 }
  })
  let phase = 0
  for (let s = 0; s < sound.length; s++) {
    if (power[s] > 0) {
      const hz = 440 * 2 ** ((pitch[s] - 69) / 12)
      phase += hz / EAR_RATE
      // Twelve harmonics shaped by a mouth saying "ah".
      let v = 0
      for (let h = 1; h <= 12 && h * hz < 7000; h++) {
        const f = h * hz
        const mouth = 0.15 + Math.exp(-(((f - 700) / 260) ** 2)) + 0.7 * Math.exp(-(((f - 1200) / 300) ** 2)) + 0.3 * Math.exp(-(((f - 2700) / 400) ** 2))
        v += (mouth / h) * Math.sin(2 * Math.PI * h * phase)
      }
      sound[s] += power[s] * v
    }
    sound[s] += (rand() - 0.5) * 2 * noise
  }
  return { sound, timeOf }
}
