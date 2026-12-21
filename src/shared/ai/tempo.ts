/**
 * Tempo from audio: onsets (note starts) are found from rises in energy,
 * then the beat period that best explains them wins. Used on a recording
 * (song tempo estimation) and on the live input (tempo tracking).
 */

export interface Onset {
  /** Seconds. */
  time: number
  /** Relative strength, > 0. */
  strength: number
}

export interface TempoEstimate {
  bpm: number
  /** 0–1: how clearly one tempo stands out. */
  confidence: number
}

export const MIN_DETECT_BPM = 50
export const MAX_DETECT_BPM = 200

/**
 * Onsets of a mono recording. Frames of `frame` samples; the first
 * difference of the signal stresses attacks (piano, drums, guitar) over
 * held low notes.
 */
export function onsetsFromSamples(samples: Float32Array, sampleRate: number, frame = 512): Onset[] {
  const n = Math.floor(samples.length / frame)
  const env = new Float32Array(n)
  let prevSample = 0
  for (let f = 0; f < n; f++) {
    let e = 0
    for (let i = f * frame; i < (f + 1) * frame; i++) {
      const d = samples[i] - prevSample
      prevSample = samples[i]
      e += d * d
    }
    env[f] = Math.log1p(1000 * Math.sqrt(e / frame))
  }
  const flux = new Float32Array(n)
  for (let f = 1; f < n; f++) flux[f] = Math.max(0, env[f] - env[f - 1])
  return peakPick(flux, frame / sampleRate)
}

/** Peaks of an onset-strength curve above a moving threshold, at least 90 ms apart. */
export function peakPick(flux: Float32Array, hop: number): Onset[] {
  const out: Onset[] = []
  const win = Math.max(3, Math.round(0.5 / hop))
  const gap = Math.max(1, Math.round(0.09 / hop))
  let last = -gap
  for (let f = 1; f < flux.length - 1; f++) {
    const v = flux[f]
    if (v <= flux[f - 1] || v < flux[f + 1]) continue
    let sum = 0
    let count = 0
    for (let k = Math.max(0, f - win); k < Math.min(flux.length, f + win); k++) {
      sum += flux[k]
      count++
    }
    const mean = sum / count
    if (v > mean * 1.5 + 0.02 && f - last >= gap) {
      out.push({ time: f * hop, strength: v })
      last = f
    }
  }
  return out
}

/** Brings a detected tempo into the octave nearest `near` (half, double, two-thirds or 1.5×). */
export function foldTempo(bpm: number, near: number): number {
  const options = [bpm, bpm * 2, bpm / 2, (bpm * 2) / 3, (bpm * 3) / 2]
  return options.reduce((best, x) => (Math.abs(Math.log(x / near)) < Math.abs(Math.log(best / near)) ? x : best), bpm)
}

/**
 * The tempo that best fits the onsets. With `prior` (the stage tempo) a
 * nearby answer is preferred, so following the band does not jump octaves.
 */
export function estimateTempo(onsets: Onset[], opts: { prior?: number; min?: number; max?: number } = {}): TempoEstimate | null {
  if (onsets.length < 6) return null
  const min = opts.min ?? MIN_DETECT_BPM
  const max = opts.max ?? MAX_DETECT_BPM
  const span = onsets[onsets.length - 1].time - onsets[0].time
  if (span < 2) return null
  // Onset curve on a 10 ms grid, each onset smoothed (±25 ms) so a human feel still lines up.
  const res = 0.01
  const len = Math.ceil(span / res) + 12
  const curve = new Float32Array(len)
  const top = Math.max(...onsets.map((o) => o.strength))
  for (const o of onsets) {
    const c = Math.round((o.time - onsets[0].time) / res) + 6
    const w = (o.strength / top) ** 1.5
    for (let k = -5; k <= 5; k++) if (c + k >= 0 && c + k < len) curve[c + k] += w * Math.exp(-0.5 * (k / 2.5) ** 2)
  }
  // Score each candidate tempo by how much the curve lines up with itself one,
  // two and four beats later (comb filter on the autocorrelation).
  const ac = (lag: number): number => {
    let s = 0
    for (let i = 0; i + lag < len; i++) s += curve[i] * curve[i + lag]
    return s / (len - lag)
  }
  const cache = new Map<number, number>()
  const acAt = (lag: number): number => {
    const l = Math.round(lag)
    if (l <= 0 || l >= len) return 0
    let v = cache.get(l)
    if (v === undefined) {
      v = ac(l)
      cache.set(l, v)
    }
    return v
  }
  let best = { bpm: 0, score: 0 }
  const scores: number[] = []
  for (let bpm = min; bpm <= max; bpm += 0.5) {
    const lag = 60 / bpm / res
    let score = acAt(lag) + 0.5 * acAt(lag * 2) + 0.25 * acAt(lag * 4)
    // Gentle preference for tempos people count in (around 100), stronger near the prior.
    score *= Math.exp(-0.5 * Math.pow(Math.log2(bpm / 100) / 1.2, 2))
    if (opts.prior) score *= 0.6 + 0.4 * Math.exp(-0.5 * Math.pow(Math.log2(bpm / opts.prior) / 0.15, 2))
    scores.push(score)
    if (score > best.score) best = { bpm, score }
  }
  if (best.score <= 0) return null
  // Refine to 0.1 BPM around the winner, interpolating between grid lags.
  const exact = (l: number): number => {
    const a = Math.floor(l)
    return acAt(a) * (1 - (l - a)) + acAt(a + 1) * (l - a)
  }
  const fine = (bpm: number): number => {
    const lag = 60 / bpm / res
    return exact(lag) + 0.5 * exact(lag * 2) + 0.25 * exact(lag * 4)
  }
  let refined = best.bpm
  let top2 = fine(best.bpm)
  for (let bpm = best.bpm - 0.5; bpm <= best.bpm + 0.5001; bpm += 0.1) {
    const v = fine(bpm)
    if (v > top2) {
      top2 = v
      refined = bpm
    }
  }
  const sorted = [...scores].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)] || 1e-9
  const confidence = Math.max(0, Math.min(1, (best.score / median - 1.4) / 2.6))
  return { bpm: Math.round(refined * 10) / 10, confidence: Math.round(confidence * 100) / 100 }
}
