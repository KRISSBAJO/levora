/**
 * Levora's own instruments, made entirely in code: no recordings and nothing
 * to license. Each function returns the finished samples of one note. They
 * are worked out once, in a worker, before they are needed.
 *
 * Plucked and struck instruments are sums of partials that die away at their
 * own rates. The choir and glass are written so that every frequency fits the
 * loop exactly, which lets a chord be held for any length without a seam.
 */
import type { SignatureVoice } from '@shared/band/signature'

export const RATE = 32000
/** Seconds in a held note's loop. All its frequencies are multiples of 1 / LOOP. */
export const LOOP = 4
const TAU = Math.PI * 2

/** The notes each instrument is made at; the ones between are pitched from the nearest. */
export const PITCHES: Record<SignatureVoice, number[]> = {
  logDrum: [36, 41, 46, 51, 56],
  balafon: [60, 65, 70, 75, 80, 85],
  kalimba: [64, 69, 74, 79, 84, 89],
  kora: [55, 60, 65, 70, 75, 80, 85],
  choirAh: [55, 59, 63, 67, 71, 75],
  choirOoh: [53, 57, 61, 65, 69, 73],
  glass: [60, 64, 68, 72, 76],
  // Unpitched: several takes of each, so repeated hits are never identical.
  clap: [0, 1, 2, 3], stomp: [0, 1, 2], uduLow: [0, 1, 2], uduTap: [0, 1, 2], rise: [0], boom: [0]
}

export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

function random(seed: number): () => number {
  let s = (seed * 2654435761 + 1013904223) >>> 0 || 1
  return () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >>> 17
    s ^= s << 5
    s >>>= 0
    return s / 0xffffffff
  }
}

/** Adds one dying partial. */
function partial(out: Float64Array, f: number, amp: number, t60: number, phase = 0, from = 0): void {
  if (f >= RATE * 0.46 || amp === 0) return
  const w = (TAU * f) / RATE
  const r = Math.exp(-6.91 / (t60 * RATE))
  const c = 2 * r * Math.cos(w)
  let y1 = amp * Math.sin(phase - w) / r
  let y2 = amp * Math.sin(phase - 2 * w) / (r * r)
  const n = Math.min(out.length, from + Math.ceil(t60 * RATE * 1.3))
  for (let i = from; i < n; i++) {
    const y = c * y1 - r * r * y2
    out[i] += y
    y2 = y1
    y1 = y
  }
}

/** Adds a burst of noise around one frequency. */
function burst(out: Float64Array, rand: () => number, f: number, q: number, amp: number, t60: number, from = 0, attack = 0.0006): void {
  const g = Math.tan((Math.PI * Math.min(f, RATE * 0.45)) / RATE)
  const k = 1 / q
  const a = 1 / (1 + g * (g + k))
  let s1 = 0
  let s2 = 0
  const n = Math.min(out.length, from + Math.ceil(t60 * RATE * 1.2))
  for (let i = from; i < n; i++) {
    const t = (i - from) / RATE
    const v3 = rand() * 2 - 1 - s2
    const v1 = a * s1 + g * a * v3
    const v2 = s2 + g * a * s1 + g * g * a * v3
    s1 = 2 * v1 - s1
    s2 = 2 * v2 - s2
    out[i] += v1 * k * amp * Math.min(1, t / attack) * Math.exp((-6.91 * t) / t60)
  }
}

function finish(x: Float64Array, fadeSeconds: number): Float32Array {
  let peak = 0
  for (const v of x) peak = Math.max(peak, Math.abs(v))
  const fade = Math.round(fadeSeconds * RATE)
  const out = new Float32Array(x.length)
  for (let i = 0; i < x.length; i++) out[i] = ((x[i] * 0.9) / (peak || 1)) * (fade ? Math.min(1, (x.length - 1 - i) / fade) : 1)
  return out
}
const seconds = (s: number): Float64Array => new Float64Array(Math.round(s * RATE))

function kora(midi: number, rand: () => number): Float32Array {
  const x = seconds(2.6)
  const f = hz(midi)
  const ring = 2.7 * 2 ** ((60 - midi) / 24)
  for (let k = 1; k <= 60; k++) {
    const amp = (Math.sin(Math.PI * k * 0.17) / k ** 0.95) * Math.exp(-k * 0.018)
    // Nylon strings die faster the higher they vibrate; two near-equal modes make the note shimmer.
    const t = ring / (1 + 0.16 * k + 0.012 * k * k)
    const fk = f * k * Math.sqrt(1 + 0.00006 * k * k)
    partial(x, fk, amp, t)
    partial(x, fk * 1.0009, amp * 0.35, t * 1.25)
  }
  // The skin-covered gourd, and the thumb.
  partial(x, 118, 0.22, 0.18)
  partial(x, 236, 0.14, 0.12)
  burst(x, rand, 2600, 0.8, 0.5, 0.018)
  return finish(x, 0.25)
}

function kalimba(midi: number, rand: () => number): Float32Array {
  const x = seconds(2.2)
  const f = hz(midi)
  const ring = 1.9 * 2 ** ((72 - midi) / 24)
  partial(x, f, 1, ring)
  partial(x, f * 1.0012, 0.3, ring * 1.1)
  partial(x, f * 2.004, 0.13, ring * 0.45)
  partial(x, f * 5.42, 0.2, 0.22)
  partial(x, f * 8.9, 0.06, 0.09)
  partial(x, 205, 0.16, 0.1)
  burst(x, rand, 1500, 1, 0.32, 0.02)
  return finish(x, 0.2)
}

function balafon(midi: number, rand: () => number): Float32Array {
  const x = seconds(1.1)
  const f = hz(midi)
  const ring = 0.75 * 2 ** ((66 - midi) / 24)
  partial(x, f, 1, ring)
  partial(x, f * 3.94, 0.3, ring * 0.32)
  partial(x, f * 9.3, 0.12, 0.05)
  // The buzzing membranes on its gourds.
  for (let k = 2; k <= 13; k++) partial(x, f * k * (1 + 0.0015 * (k % 3)), 0.12 / Math.sqrt(k), 0.26, k * 1.7)
  burst(x, rand, 1100, 1.1, 0.5, 0.022)
  burst(x, rand, 3300, 1, 0.22, 0.01)
  return finish(x, 0.1)
}

function logDrum(midi: number, rand: () => number): Float32Array {
  const x = seconds(1.4)
  const f = hz(midi)
  let phase = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE
    // Struck high and falling into the note: the slide that gives the log drum its voice.
    phase += (TAU * f * (1 + 0.62 * Math.exp(-t / 0.016) + 0.05 * Math.exp(-t / 0.09))) / RATE
    const env = Math.min(1, t / 0.0015) * (0.72 * Math.exp(-t / 0.26) + 0.28 * Math.exp(-t / 0.07))
    x[i] = Math.tanh(2.3 * env * (Math.sin(phase) + 0.3 * Math.sin(2 * phase) * Math.exp(-t / 0.08) + 0.14 * Math.sin(3 * phase) * Math.exp(-t / 0.05)))
  }
  burst(x, rand, 900, 1.2, 0.35, 0.02)
  return finish(x, 0.2)
}

/** Vowels: [frequency, bandwidth, level in dB] of each resonance of the mouth. */
const AH: [number, number, number][] = [[760, 130, 0], [1180, 150, -5], [2700, 220, -17], [3500, 300, -21]]
const OOH: [number, number, number][] = [[350, 90, 0], [780, 120, -13], [2500, 250, -36], [3300, 300, -40]]

function choir(midi: number, vowel: [number, number, number][], singers: number, rand: () => number): Float32Array {
  const n = LOOP * RATE
  const x = new Float64Array(n)
  const step = 1 / LOOP
  const fit = (f: number): number => Math.round(f / step) * step
  const f0 = hz(midi)
  for (let s = 0; s < singers; s++) {
    const f = fit(f0 * 2 ** (((s / (singers - 1) - 0.5) * 22 + (rand() - 0.5) * 6) / 1200))
    const size = 0.94 + 0.14 * rand()
    const rate = fit(4.6 + rand() * 1.3)
    const depth = (f * 0.0075) / rate
    const at = rand() * TAU
    const wander = rand() * TAU
    const top = Math.min(40, Math.floor(6000 / f))
    const cosines = new Float64Array(top + 1)
    const sines = new Float64Array(top + 1)
    for (let k = 1; k <= top; k++) {
      let a = 0
      for (const [centre, width, db] of vowel) a += 10 ** (db / 20) / (1 + ((k * f - centre * size) / width) ** 2)
      a = (a + 0.012) / k ** 0.55
      const p = rand() * TAU
      cosines[k] = a * Math.cos(p)
      sines[k] = a * Math.sin(p)
    }
    for (let i = 0; i < n; i++) {
      const t = i / RATE
      const phi = TAU * f * t + depth * Math.sin(TAU * rate * t + at)
      const c = Math.cos(phi)
      const d = Math.sin(phi)
      let re = 1
      let im = 0
      let y = 0
      for (let k = 1; k <= top; k++) {
        const next = re * c - im * d
        im = re * d + im * c
        re = next
        y += cosines[k] * im + sines[k] * re
      }
      x[i] += y * (1 + 0.18 * Math.sin(TAU * step * t + wander))
    }
  }
  // Breath: noise shaped by the same mouth, run round the loop twice so that its ends meet.
  let breath = 0
  const noise = Float64Array.from({ length: n }, () => rand() * 2 - 1)
  const w = (TAU * vowel[1][0]) / RATE
  let y1 = 0
  let y2 = 0
  let level = 0
  for (const v of x) level += v * v
  level = Math.sqrt(level / n)
  for (let i = 0; i < 2 * n; i++) {
    breath = noise[i % n] + 1.94 * Math.cos(w) * y1 - 0.9409 * y2
    y2 = y1
    y1 = breath
    if (i >= n) x[i - n] += breath * level * 0.008
  }
  return finish(x, 0)
}

function glass(midi: number, rand: () => number): Float32Array {
  const n = LOOP * RATE
  const x = new Float64Array(n)
  const step = 1 / LOOP
  const fit = (f: number): number => Math.round(f / step) * step
  for (const [ratio, amp] of [[0.5, 0.25], [1, 1], [2, 0.5], [3, 0.22], [4, 0.2], [6, 0.08], [8, 0.06]]) {
    for (const cents of [-5, 0, 5]) {
      const f = fit(hz(midi) * ratio * 2 ** (cents / 1200))
      const p = rand() * TAU
      const breathe = rand() * TAU
      const cycles = 1 + Math.floor(rand() * 2)
      for (let i = 0; i < n; i++) {
        const t = i / RATE
        x[i] += amp * Math.sin(TAU * f * t + p) * (0.65 + 0.35 * Math.sin(TAU * step * cycles * t + breathe))
      }
    }
  }
  return finish(x, 0)
}

function clap(rand: () => number): Float32Array {
  const x = seconds(0.42)
  // A row of people, close but never quite together.
  for (let hand = 0; hand < 16; hand++) {
    const late = Math.abs(rand() + rand() - 1) * 0.026
    burst(x, rand, 900 + rand() * 1500, 1.5, 0.5 + rand() * 0.5, 0.03 + rand() * 0.03, Math.round(late * RATE), 0.0004)
  }
  burst(x, rand, 1500, 0.6, 0.12, 0.34, Math.round(0.012 * RATE), 0.01)
  return finish(x, 0.04)
}

function stomp(rand: () => number): Float32Array {
  const x = seconds(0.6)
  for (let foot = 0; foot < 7; foot++) {
    const from = Math.round(Math.abs(rand() + rand() - 1) * 0.02 * RATE)
    partial(x, 56 + rand() * 26, 0.7, 0.34, 0, from)
    partial(x, 120 + rand() * 50, 0.3, 0.14, 0, from)
    burst(x, rand, 380, 0.8, 0.5, 0.05, from)
  }
  return finish(x, 0.08)
}

function udu(low: boolean, rand: () => number): Float32Array {
  const x = seconds(low ? 0.7 : 0.3)
  if (low) {
    const base = 76 * (0.98 + rand() * 0.04)
    let phase = 0
    for (let i = 0; i < x.length; i++) {
      const t = i / RATE
      // The hand opening the pot's mouth lets the air rise in pitch.
      phase += (TAU * base * (1 + 0.55 * (1 - Math.exp(-t / 0.07)))) / RATE
      x[i] = Math.sin(phase) * Math.min(1, t / 0.006) * Math.exp(-t / 0.13)
    }
    burst(x, rand, 420, 1, 0.12, 0.03)
  } else {
    const base = 415 * (0.97 + rand() * 0.06)
    partial(x, base, 1, 0.13)
    partial(x, base * 2.31, 0.5, 0.09)
    partial(x, base * 3.9, 0.25, 0.05)
    burst(x, rand, 2200, 1, 0.5, 0.014)
  }
  return finish(x, 0.05)
}

/** Four seconds of gathering air that peaks at its very end. */
function rise(rand: () => number): Float32Array {
  const x = seconds(4)
  let a = 0
  let b = 0
  for (let i = 0; i < x.length; i++) {
    const u = i / x.length
    const open = 0.02 + 0.55 * u ** 2.6
    a += (rand() * 2 - 1 - a) * open
    b += (a - b) * open
    x[i] = b * Math.exp(4.4 * (u - 1)) * (1 / Math.sqrt(open)) * Math.min(1, u * 30)
  }
  return finish(x, 0.03)
}

function boom(rand: () => number): Float32Array {
  const x = seconds(2.6)
  let phase = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE
    phase += (TAU * (41 + 46 * Math.exp(-t / 0.05))) / RATE
    x[i] = Math.tanh(1.9 * Math.sin(phase) * Math.min(1, t / 0.003) * Math.exp(-t / 0.62))
  }
  burst(x, rand, 160, 0.7, 0.6, 0.5)
  burst(x, rand, 2400, 0.5, 0.07, 1.1)
  return finish(x, 0.4)
}

export function renderSignature(voice: SignatureVoice, pitch: number): Float32Array {
  const rand = random(pitch * 31 + voice.length * 977 + voice.charCodeAt(0))
  for (let i = 0; i < 8; i++) rand()
  switch (voice) {
    case 'kora': return kora(pitch, rand)
    case 'kalimba': return kalimba(pitch, rand)
    case 'balafon': return balafon(pitch, rand)
    case 'logDrum': return logDrum(pitch, rand)
    case 'choirAh': return choir(pitch, AH, 9, rand)
    case 'choirOoh': return choir(pitch, OOH, 7, rand)
    case 'glass': return glass(pitch, rand)
    case 'clap': return clap(rand)
    case 'stomp': return stomp(rand)
    case 'uduLow': return udu(true, rand)
    case 'uduTap': return udu(false, rand)
    case 'rise': return rise(rand)
    case 'boom': return boom(rand)
  }
}
