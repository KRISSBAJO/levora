/**
 * A sound of the player's own: finds the note in a recording, trims it, and
 * plays it across the keyboard. One recording is enough; more, at different
 * heights, keep it natural further up and down.
 */
import type { LiveVoice } from './liveVoice'

/** One recording, ready to play. */
export interface OwnTake {
  /** Its own note, in semitones, with the part of one it is off by. */
  midi: number
  rate: number
  /** One or two channels. */
  data: Float32Array<ArrayBuffer>[]
}
export interface OwnSound {
  id: string
  name: string
  takes: OwnTake[]
  made: string
}
export interface ReadyTake {
  midi: number
  gain: number
  buffer: AudioBuffer
  /** Where it goes round while a key is held, seconds. */
  loop: [number, number] | null
}
export type OwnBank = ReadonlyMap<string, ReadyTake[]>

export const LONGEST = 12
const LOUD = 0.11

const rmsOf = (x: Float32Array, from: number, to: number): number => {
  let s = 0
  const a = Math.max(0, from)
  const b = Math.min(x.length, to)
  for (let i = a; i < b; i++) s += x[i] * x[i]
  return Math.sqrt(s / Math.max(1, b - a))
}

/** Where the sound begins and ends in a recording, in seconds, without the quiet around it. */
export function edges(x: Float32Array, rate: number): [number, number] {
  const size = Math.max(1, Math.round(rate * 0.005))
  const levels = Array.from({ length: Math.floor(x.length / size) }, (_, i) => rmsOf(x, i * size, (i + 1) * size))
  const top = Math.max(...levels, 0)
  if (top < 1e-4) return [0, x.length / rate]
  const first = levels.findIndex((l) => l > top * 0.06)
  let last = levels.length - 1
  while (last > first && levels[last] < top * 0.006) last--
  const from = Math.max(0, (first * size) / rate - 0.006)
  return [from, Math.min(x.length / rate, from + LONGEST, ((last + 1) * size) / rate + 0.02)]
}

/** The note in a recording, or null where there is none to find (a clap, speech, noise). */
export function findNote(x: Float32Array, rate: number): number | null {
  // 11 kHz is plenty for a note, and quick to go through.
  const step = Math.max(1, Math.round(rate / 11025))
  const r = rate / step
  const low = new Float32Array(Math.floor(x.length / step))
  for (let i = 0; i < low.length; i++) {
    let s = 0
    for (let k = 0; k < step; k++) s += x[i * step + k]
    low[i] = s / step
  }
  const longest = Math.ceil(r / 45)
  const size = Math.min(1400, low.length - longest - 2)
  if (size < 500) return null
  const loud = rmsOf(low, 0, low.length)
  const found: number[] = []
  let looked = 0
  for (let n = 0; n < 9; n++) {
    // Past the strike, where the note has settled.
    const at = Math.floor((low.length - longest - size - 1) * (0.06 + n * 0.08))
    if (at < 0 || rmsOf(low, at, at + size) < loud * 0.12) continue
    looked++
    const lag = period(low, at, size, Math.floor(r / 2100), longest)
    if (lag) found.push(69 + 12 * Math.log2(r / lag / 440))
  }
  if (found.length < Math.max(2, looked * 0.5)) return null
  found.sort((a, b) => a - b)
  const middle = found[found.length >> 1]
  const near = found.filter((f) => Math.abs(f - middle) < 0.6)
  return near.length >= found.length * 0.5 ? near.reduce((a, b) => a + b, 0) / near.length : null
}
/** The first length after which the wave repeats itself (after YIN), samples, or 0. */
function period(x: Float32Array, at: number, size: number, shortest: number, longest: number): number {
  const d = new Float32Array(longest + 2)
  let sum = 0
  for (let lag = 1; lag <= longest + 1; lag++) {
    let s = 0
    for (let i = 0; i < size; i++) {
      const v = x[at + i] - x[at + i + lag]
      s += v * v
    }
    sum += s
    d[lag] = sum ? (s * lag) / sum : 1
  }
  for (let lag = Math.max(2, shortest); lag <= longest; lag++) {
    if (d[lag] > 0.14) continue
    while (lag < longest && d[lag + 1] < d[lag]) lag++
    const [a, b, c] = [d[lag - 1], d[lag], d[lag + 1]]
    const bend = a - 2 * b + c
    return lag + (bend > 0 ? (a - c) / (2 * bend) : 0)
  }
  return 0
}

/** Cuts a recording to what is wanted and takes the clicks off its ends. */
export function cut(channels: Float32Array[], rate: number, from: number, to: number): Float32Array<ArrayBuffer>[] {
  const a = Math.max(0, Math.round(from * rate))
  const b = Math.min(channels[0].length, Math.round(Math.min(to, from + LONGEST) * rate))
  const same = channels.length > 1 && channels[0].every((v, i) => Math.abs(v - channels[1][i]) < 1e-4)
  return (same ? channels.slice(0, 1) : channels.slice(0, 2)).map((c) => {
    const out = new Float32Array(c.subarray(a, b))
    const start = Math.min(out.length, Math.round(rate * 0.002))
    const end = Math.min(out.length, Math.round(rate * 0.015))
    for (let i = 0; i < start; i++) out[i] *= i / start
    for (let i = 0; i < end; i++) out[out.length - 1 - i] *= i / end
    return out
  })
}

/** Joins the end of the held part to its beginning, so it can go round without a click. */
export function goRound(channels: Float32Array[], rate: number): { data: Float32Array<ArrayBuffer>[]; loop: [number, number] } | null {
  const n = channels[0].length
  if (n < rate * 0.35) return null
  const from = Math.round(n * 0.4)
  const to = Math.round(n * 0.88)
  const join = Math.round(Math.min((to - from) * 0.45, from * 0.9, rate * 0.35))
  const data = channels.map((c) => {
    const out = new Float32Array(c.subarray(0, to + 2))
    for (let i = 0; i < join; i++) {
      const x = ((i / join) * Math.PI) / 2
      out[to - join + i] = c[to - join + i] * Math.cos(x) + c[from - join + i] * Math.sin(x)
    }
    // One sample past the seam, for the notes between samples.
    out[to] = out[from]
    out[to + 1] = out[from + 1]
    return out
  })
  return { data, loop: [from / rate, to / rate] }
}

export function readyTake(ctx: BaseAudioContext, take: OwnTake, holds: boolean): ReadyTake {
  const round = holds ? goRound(take.data, take.rate) : null
  const data = round?.data ?? take.data
  const buffer = ctx.createBuffer(data.length, data[0].length, take.rate)
  data.forEach((d, i) => buffer.copyToChannel(d, i))
  // By its loudest stretch, so a short pluck and a long note come out alike.
  const size = Math.round(take.rate * 0.25)
  let top = 1e-4
  for (let i = 0; i < data[0].length; i += size >> 1) top = Math.max(top, rmsOf(data[0], i, i + size))
  return { midi: take.midi, buffer, loop: round?.loop ?? null, gain: Math.min(12, LOUD / top) }
}

export function playOwn(ctx: BaseAudioContext, dest: AudioNode, takes: ReadyTake[], midi: number, velocity: number, start: number,
  letGo: (gain: GainNode, src: AudioBufferSourceNode, fall: number, delay?: number) => void): LiveVoice {
  const take = takes.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a))
  const rate = 2 ** ((midi - take.midi) / 12)
  const src = ctx.createBufferSource()
  src.buffer = take.buffer
  src.playbackRate.value = rate
  let end = start + take.buffer.duration / rate
  if (take.loop) {
    src.loop = true
    ;[src.loopStart, src.loopEnd] = take.loop
    end = Infinity
  }
  const tone = ctx.createBiquadFilter()
  tone.Q.value = 0.5
  tone.frequency.value = 2600 + velocity * velocity * 15000
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(take.gain * velocity ** 1.3, start)
  src.connect(tone).connect(gain).connect(dest)
  src.start(start)
  return {
    src,
    gain,
    end,
    tuning: [src.detune],
    release: (delay) => letGo(gain, src, take.loop ? 0.12 : 0.09, delay),
    onEnded: (cb) => {
      src.onended = () => {
        for (const n of [src, tone, gain]) n.disconnect()
        cb()
      }
    }
  }
}
