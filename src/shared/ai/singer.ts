/**
 * Hears one singer: the notes, the key, the beat and, when it is a tune
 * Levora knows, the tune and the place in it. Pure, so it can be tested with
 * made-up voices. Times are seconds on one steady clock.
 *
 * Singing has no sharp attacks like a drum or a piano, so the beat is found
 * from where notes change and which of them are held, not from loudness.
 */
import { keyName, type KeyEstimate } from '../band/coordination'
import type { Chord } from '../band/harmony'

export const EAR_RATE = 16000

/* ---------- from sound to notes ---------- */

export interface SungNote {
  start: number
  /** Grows while the note is held. */
  end: number
  /** MIDI number with cents: 69.2 is a sharp A. */
  midi: number
  /** Loudness, 0–1. */
  level: number
}

const HOP = 160
const WINDOW = 512
const LONGEST = Math.floor(EAR_RATE / 75)
const SHORTEST = Math.floor(EAR_RATE / 1000)
const NEED = WINDOW + LONGEST
/** How repetitive the sound must be to count as a sung note. */
const CLEAR = 0.2
const STEADY = 9

/** The pitch at one moment (YIN), as a MIDI number, or null when nobody sings. */
export function pitchAt(sound: Float32Array, from: number): number | null {
  const d = new Float32Array(LONGEST + 1)
  let sum = 0
  for (let lag = 1; lag <= LONGEST; lag++) {
    let e = 0
    for (let i = from; i < from + WINDOW; i++) {
      const x = sound[i] - sound[i + lag]
      e += x * x
    }
    sum += e
    d[lag] = sum > 0 ? (e * lag) / sum : 1
  }
  for (let lag = SHORTEST; lag < LONGEST; lag++) {
    if (d[lag] >= CLEAR) continue
    while (lag + 1 < LONGEST && d[lag + 1] < d[lag]) lag++
    const [a, b, c] = [d[lag - 1], d[lag], d[lag + 1]]
    const bend = a + c - 2 * b
    return 69 + 12 * Math.log2(EAR_RATE / (lag + (bend > 0 ? (a - c) / (2 * bend) : 0)) / 440)
  }
  return null
}

export class Ear {
  /** The latest notes, the last of them perhaps still sounding. */
  notes: SungNote[] = []
  /** The pitch now, or null. */
  pitch: number | null = null
  level = 0
  /** Loudness between the quietest and loudest singing heard, 0–1; null until both are known. */
  effort: number | null = null
  private room = new Float32Array(NEED * 2)
  private filled = 0
  private floor = 0.004
  private recent: { t: number; midi: number }[] = []
  private open: { note: SungNote; pitches: number[]; peak: number; dip: number } | null = null
  private silence = 0
  private strain = -40
  private low = 0
  private high = -90

  /** Takes a block of sound that ended at `end`. */
  hear(block: Float32Array, end: number): void {
    const all = new Float32Array(this.filled + block.length)
    all.set(this.room.subarray(0, this.filled))
    all.set(block, this.filled)
    let at = 0
    for (; at + NEED <= all.length; at += HOP) {
      this.frame(all, at, end - (all.length - at - NEED / 2) / EAR_RATE)
    }
    const rest = all.subarray(at)
    if (this.room.length < rest.length) this.room = new Float32Array(rest.length)
    this.room.set(rest)
    this.filled = rest.length
  }

  private frame(sound: Float32Array, at: number, t: number): void {
    let e = 0
    for (let i = at; i < at + WINDOW; i++) e += sound[i] * sound[i]
    const level = Math.sqrt(e / WINDOW)
    this.level = level
    // The room's own noise: found at once when it is quiet, forgotten slowly.
    this.floor = level < this.floor ? this.floor * 0.95 + level * 0.05 : Math.min(0.02, this.floor * 1.0002)
    const midi = level > Math.max(0.002, this.floor * 2.5) ? pitchAt(sound, at) : null
    this.pitch = midi
    if (midi === null) {
      this.silence++
      this.recent = []
      if (this.silence >= 3) this.close()
      return
    }
    this.effortOf(20 * Math.log10(level))
    const gap = this.silence
    this.silence = 0
    this.recent.push({ t, midi })
    if (this.recent.length > STEADY) this.recent.shift()
    const o = this.open
    if (o && gap < 3) {
      // The same note sung again: the voice drops for a consonant and comes back.
      if (level < o.dip) o.dip = level
      const again = o.dip < o.peak * 0.45 && level > o.dip * 1.9 && t - o.note.start > 0.12
      o.peak = Math.max(o.peak * 0.995, level)
      if (!again && !this.moved(o.note.midi)) {
        o.note.end = t
        o.note.level = Math.max(o.note.level, level)
        // A slide into the note is not the note.
        if (Math.abs(midi - o.note.midi) < 1.2) o.pitches.push(midi)
        o.note.midi = middle(o.pitches)
        return
      }
      this.close()
      if (again) this.recent = [{ t, midi }]
    }
    if (this.recent.length < (this.open ? STEADY : 5)) return
    const spread = Math.max(...this.recent.map((r) => r.midi)) - Math.min(...this.recent.map((r) => r.midi))
    if (spread > 2.2) return
    const centre = middle(this.recent.map((r) => r.midi))
    // It began where the voice came near it, not where it had settled.
    const start = (this.recent.find((r) => Math.abs(r.midi - centre) < 0.7) ?? this.recent[0]).t
    const note: SungNote = { start, end: t, midi: centre, level }
    this.notes.push(note)
    if (this.notes.length > 80) this.notes.shift()
    this.open = { note, pitches: this.recent.map((r) => r.midi), peak: level, dip: level }
  }

  /** Whether the voice has settled on another note. Vibrato and slides have not. */
  private moved(from: number): boolean {
    if (this.recent.length < STEADY) return false
    const mean = this.recent.reduce((s, r) => s + r.midi, 0) / this.recent.length
    const half = this.recent.slice(STEADY >> 1)
    return Math.abs(mean - from) > 0.7 && half.every((r) => Math.abs(r.midi - from) > 0.45)
  }
  private close(): void {
    const n = this.open?.note
    // A click or a cough is no note.
    if (n && n.end - n.start < 0.07) this.notes.pop()
    this.open = null
  }
  private effortOf(db: number): void {
    this.strain += (db - this.strain) * 0.006
    this.low = this.low ? Math.min(this.strain, this.low + 0.0003) : db
    this.high = Math.max(this.strain, this.high - 0.0003)
    if (this.high < -89 || !this.low) this.high = this.low = this.strain = db
    this.effort = this.high - this.low > 8 ? (this.strain - this.low) / (this.high - this.low) : null
  }
}

const middle = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  return s[s.length >> 1]
}
const wrap = (x: number, by: number): number => x - by * Math.round(x / by)
const lengthOf = (n: SungNote): number => n.end - n.start

/** How far the singer is from a piano's tuning, in semitones, −0.5 to 0.5. */
export function tuningOf(notes: readonly SungNote[]): number {
  let x = 0
  let y = 0
  for (const n of notes) {
    const w = Math.min(1.5, lengthOf(n))
    x += w * Math.cos(2 * Math.PI * n.midi)
    y += w * Math.sin(2 * Math.PI * n.midi)
  }
  return Math.atan2(y, x) / (2 * Math.PI)
}

/* ---------- the key ---------- */

/** How often each step of the scale is heard in tunes (Aarden, 2003). Chords need another table: see coordination.ts. */
const MAJOR = [17.77, 0.15, 14.93, 0.16, 19.8, 11.36, 0.29, 22.06, 0.15, 8.15, 0.23, 4.95]
const MINOR = [18.26, 0.74, 14.05, 16.86, 0.7, 14.44, 0.7, 18.62, 4.57, 1.93, 7.38, 1.76]

const likeness = (a: readonly number[], b: readonly number[]): number => {
  const ma = a.reduce((s, x) => s + x, 0) / 12
  const mb = b.reduce((s, x) => s + x, 0) / 12
  let [ab, aa, bb] = [0, 0, 0]
  a.forEach((x, i) => { ab += (x - ma) * (b[i] - mb); aa += (x - ma) ** 2; bb += (b[i] - mb) ** 2 })
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0
}

/** The key of a melody. `one`, a moment known to be a beat 1, helps: tunes land on the home chord. */
export function melodyKey(notes: readonly SungNote[], one?: Pulse | null): KeyEstimate | null {
  if (notes.length < 5) return null
  const off = tuningOf(notes)
  const step = (n: SungNote): number => ((Math.round(n.midi - off) % 12) + 12) % 12
  const profile = new Array<number>(12).fill(0)
  for (const n of notes) profile[step(n)] += Math.min(1.5, lengthOf(n))
  const early = notes.slice(0, 5)
  const landing = (one && early.find((n) => Math.abs(wrap(n.start - one.one, one.beat * one.perBar)) < one.beat * 0.25)) || early.reduce((a, b) => (lengthOf(b) > lengthOf(a) * 1.3 ? b : a))
  const all = [false, true].flatMap((minor) => profile.map((_, tonic) => {
    const degree = (step(landing) - tonic + 12) % 12
    const home = degree === 0 ? 0.14 : degree === 7 || degree === (minor ? 3 : 4) ? 0.1 : 0
    return { tonic, minor, fits: likeness(profile, profile.map((_, i) => (minor ? MINOR : MAJOR)[(i - tonic + 12) % 12])) + home }
  })).sort((a, b) => b.fits - a.fits)
  const [best] = all
  // A minor key and its major share their chords: the band is right in either.
  const chords = (k: { tonic: number; minor: boolean }): number => (k.tonic + (k.minor ? 3 : 0)) % 12
  const other = all.find((k) => chords(k) !== chords(best))!
  return { tonic: best.tonic, minor: best.minor, name: keyName(best.tonic, best.minor), confidence: Math.max(0, Math.min(1, (best.fits - other.fits) / 0.25)) }
}

/* ---------- the beat ---------- */

export interface Pulse {
  /** Seconds a beat. */
  beat: number
  /** A moment that is beat 1. */
  one: number
  perBar: number
  /** 0–1. */
  sure: number
}

/**
 * Finds the beat, and beat 1, in sung notes. `prior` is the song's own speed,
 * when it is known; `split` is 3 in 6/8, where a beat falls into three.
 */
export function findPulse(notes: readonly SungNote[], perBar: number, prior: number | null, split: 2 | 3 = 2): Pulse | null {
  const last = notes.slice(-28)
  if (last.length < 7) return null
  const now = last[last.length - 1].start
  // To the next note, so a breath in a held note does not shorten it.
  const marks = last.map((n, i) => {
    const hold = Math.min(2.5, (last[i + 1]?.start ?? n.end) - n.start)
    const before = last[i - 1]
    return { t: n.start, first: !before || n.start - before.end > 0.35, w: (0.5 + Math.min(1.5, hold)) * Math.exp((n.start - now) / 14), hold }
  })
  const whole = marks.reduce((s, m) => s + m.w, 0)
  const [slow, fast] = prior ? [prior / 1.3, prior * 1.3] : [52, 150]
  let best = { score: -1, beat: 0, off: 0 }
  for (let bpm = slow; bpm <= fast; bpm *= 1.006) {
    const beat = 60 / bpm
    const loose = Math.min(0.075, beat * 0.13)
    const like = prior ? Math.exp(-0.5 * (Math.log(bpm / prior) / 0.16) ** 2) : Math.exp(-0.5 * (Math.log(bpm / 84) / 0.5) ** 2)
    for (let k = 0; k < 24; k++) {
      const off = (k / 24) * beat
      let sum = 0
      for (const m of marks) {
        const x = m.t - now - off
        const on = wrap(x, beat)
        const half = wrap(x, beat / split)
        sum += m.w * Math.max(Math.exp(-0.5 * (on / loose) ** 2), 0.55 * Math.exp(-0.5 * (half / loose) ** 2))
      }
      // A quick beat is easy to hit by luck.
      const luck = Math.min(0.8, (loose * 2.5 * (1 + 0.55 * (split - 1))) / beat)
      const score = ((sum / whole - luck) / (1 - luck)) * (0.7 + 0.3 * like)
      if (score > best.score) best = { score, beat, off }
    }
  }
  if (best.score <= 0) return null
  const { beat } = best
  // Nearer than the search's own steps.
  const line = fit(marks.map((m) => {
    const n = Math.round((m.t - now - best.off) / (beat / split)) / split
    return { x: n, y: m.t, w: Math.abs(m.t - now - best.off - n * beat) < beat * 0.2 ? m.w : 0 }
  }))
  const exact = line && Math.abs(line.step / beat - 1) < 0.04 ? line : { step: beat, at: now + best.off, miss: 0 }
  // Beat 1 is where notes are held. A line starts on it, or on the beat before.
  const weight = new Array<number>(perBar).fill(0)
  for (const m of marks) {
    const n = (m.t - exact.at) / exact.step
    const near = Math.round(n)
    if (Math.abs(n - near) > 0.25) continue
    const at = ((near % perBar) + perBar) % perBar
    weight[at] += m.w * m.hold
    if (!m.first) continue
    weight[at] += m.w * 0.9
    weight[(at + 1) % perBar] += m.w * 0.6
  }
  const one = weight.indexOf(Math.max(...weight))
  return { beat: exact.step, one: exact.at + one * exact.step, perBar, sure: Math.max(0, Math.min(1, best.score * 1.25)) }
}

/** The straight line through weighted points: y = at + step × x. */
function fit(points: readonly { x: number; y: number; w: number }[]): { step: number; at: number; miss: number } | null {
  const w = points.reduce((s, p) => s + p.w, 0)
  if (points.filter((p) => p.w > 0).length < 4) return null
  const mx = points.reduce((s, p) => s + p.w * p.x, 0) / w
  const my = points.reduce((s, p) => s + p.w * p.y, 0) / w
  const xx = points.reduce((s, p) => s + p.w * (p.x - mx) ** 2, 0)
  if (xx <= 0) return null
  const step = points.reduce((s, p) => s + p.w * (p.x - mx) * (p.y - my), 0) / xx
  const at = my - step * mx
  return { step, at, miss: Math.sqrt(points.reduce((s, p) => s + p.w * (p.y - at - step * p.x) ** 2, 0) / w) }
}

/* ---------- the tune ---------- */

export interface TuneNote {
  midi: number
  /** Beats from the top of the tune's first bar. */
  beat: number
  beats: number
}
export interface KnownTune {
  id: string
  title: string
  perBar: number
  bpm: number
  key: { tonic: number; minor: boolean }
  notes: TuneNote[]
}
export interface FoundTune {
  tune: KnownTune
  /** Semitones from the tune as written to the singer, −5 to 6. */
  shift: number
  /** How far it is ahead of the next best tune, and how much of it was heard. */
  score: number
  lead: number
  /** The sung notes and the notes of the tune they are. */
  pairs: { note: SungNote; at: number }[]
  /** Seconds a beat, and when beat 0 of the tune was, or would have been. */
  beat: number
  zero: number
  /** How far the notes stray from a steady beat, in beats. */
  stray: number
}

const HIT = 2.2
const NEAR = -0.6
const WRONG = -2.4
const SKIP = -1.7
const AGAIN = -0.9
/** Sung notes looked at. */
const SPAN = 26

interface Walk { score: number; path: Int16Array | null }

/** The best way through one tune, moved by `shift`. With `trace`, also which note was which. */
function walk(heard: readonly number[], tune: readonly TuneNote[], shift: number, fromTop: boolean, trace: boolean): Walk {
  const n = tune.length
  let prev = new Float32Array(n).fill(-1e9)
  let cur = new Float32Array(n)
  const back = trace ? heard.map(() => new Int16Array(n)) : null
  let best = -1e9
  for (let i = 0; i < heard.length; i++) {
    for (let j = 0; j < n; j++) {
      const off = Math.abs(wrap(heard[i] - tune[j].midi - shift, 12))
      const fits = off < 0.6 ? HIT : off < 1.3 ? NEAR : WRONG
      // Starting here; singers nearly always start at the beginning.
      let from = i === 0 && fromTop && j < 2 ? 3 : 0
      let how = -1
      const step = (k: number, cost: number): void => {
        if (k >= 0 && prev[k] + cost > from) { from = prev[k] + cost; how = k }
      }
      step(j - 1, 0)
      // One note sung as two.
      step(j, AGAIN)
      // Two notes of the same pitch sung as one, or a note missed.
      step(j - 2, j > 1 && tune[j - 1].midi === tune[j - 2].midi ? -0.4 : SKIP)
      step(j - 3, SKIP * 1.8)
      cur[j] = from + fits
      if (back) back[i][j] = how
      if (i === heard.length - 1 && cur[j] > best) best = cur[j]
    }
    ;[prev, cur] = [cur, prev]
  }
  if (!back) return { score: best, path: null }
  const path = new Int16Array(heard.length).fill(-1)
  let j = prev.indexOf(best)
  for (let i = heard.length - 1; i >= 0 && j >= 0; i--) {
    path[i] = j
    j = back[i][j]
  }
  return { score: best, path }
}

/** Which tune this is, and where in it. Null when no tune fits. */
export function findTune(notes: readonly SungNote[], tunes: readonly KnownTune[], fromTop = notes.length <= SPAN): FoundTune | null {
  const sung = notes.slice(-SPAN)
  if (sung.length < 6) return null
  const off = tuningOf(sung)
  const heard = sung.map((n) => n.midi - off)
  const tops: { tune: KnownTune; shift: number; score: number }[] = []
  for (const tune of tunes) {
    let top = { tune, shift: 0, score: -1e9 }
    for (let shift = -5; shift <= 6; shift++) {
      const { score } = walk(heard, tune.notes, shift, fromTop, false)
      if (score > top.score) top = { tune, shift, score }
    }
    tops.push(top)
  }
  tops.sort((a, b) => b.score - a.score)
  // Rhythm decides between tunes with the same notes.
  const timed = tops.slice(0, 4).flatMap((t): FoundTune[] => {
    const path = walk(heard, t.tune.notes, t.shift, fromTop, true).path!
    const pairs = sung.flatMap((note, i) => {
      const j = path[i]
      // Only the first of a note sung as two is on its beat.
      return j < 0 || (i > 0 && path[i - 1] === j) ? [] : [{ note, at: t.tune.notes[j].beat }]
    })
    const now = sung[sung.length - 1].start
    const line = fit(pairs.map((p) => ({ x: p.at, y: p.note.start, w: Math.exp((p.note.start - now) / 9) })))
    if (!line || line.step < 0.25 || line.step > 1.8) return []
    const stray = line.miss / line.step
    return [{ tune: t.tune, shift: t.shift, score: t.score - 22 * Math.max(0, stray - 0.12), lead: 0, pairs, beat: line.step, zero: line.at, stray }]
  })
  timed.sort((a, b) => b.score - a.score)
  if (!timed.length) return null
  const [first] = timed
  // Two hymns may share one tune: that is no reason to doubt it.
  const rival = timed.slice(1).find((t) => !sameTune(t.tune, first.tune))
  first.lead = first.score - (rival?.score ?? 0)
  return first
}
function sameTune(a: KnownTune, b: KnownTune): boolean {
  const steps = (t: KnownTune): string => t.notes.slice(1, 11).map((n, i) => n.midi - t.notes[i].midi).join()
  return steps(a) === steps(b)
}
/** Sure enough to put the song on the stage. */
export const isTune = (f: FoundTune | null): f is FoundTune => !!f && f.pairs.length >= 8 && f.score >= 15 && f.lead >= 6 && f.stray < 0.3

/* ---------- a chart without a tune ---------- */

/**
 * How far to move a song's chords to fit the singer. The chords say which
 * notes belong in each bar; the first bar sung is taken to be the first bar.
 */
export function chartShift(notes: readonly SungNote[], chords: readonly Chord[][], pulse: Pulse, perBar: number, first: number): { shift: number; lead: number } | null {
  if (!chords.length || notes.length < 6) return null
  const off = tuningOf(notes)
  const scores = Array.from({ length: 12 }, (_, i) => {
    const shift = i - 5
    let sum = 0
    let all = 0
    for (const n of notes) {
      const at = (n.start - first) / pulse.beat
      if (at < -perBar) continue
      const bar = chords[((Math.floor(at / perBar) % chords.length) + chords.length) % chords.length]
      const chord = bar[Math.min(bar.length - 1, Math.floor(((((at % perBar) + perBar) % perBar) / perBar) * bar.length))]
      const w = Math.min(1.5, lengthOf(n))
      const pc = (((Math.round(n.midi - off) - shift - chord.root) % 12) + 12) % 12
      sum += w * (chord.intervals.includes(pc) ? 1 : 0)
      all += w
    }
    return { shift, score: all ? sum / all : 0 }
  }).sort((a, b) => b.score - a.score)
  return { shift: scores[0].shift, lead: scores[0].score - scores[1].score }
}

/* ---------- staying together ---------- */

/** A sung note and the beat it belongs to, counted as the band counts since it came in. */
export interface Mark {
  n: number
  t: number
}
export interface Nudge {
  /** Seconds to add over the next bar; negative hurries. */
  lean: number
  /** New speed, or null to leave it. */
  bpm: number | null
  /** Seconds the singer is behind the band; ahead is negative. */
  behind: number
}
/** Singers sit a little behind the beat on purpose. Closer than this is together. */
const TOGETHER = 0.045
/** How many beats back it looks, fading. */
const MEMORY = 7

/**
 * What the drummer does about it, once a bar. The singer's own beats are
 * drawn as a line and followed on to the band's next beat, so it hears them
 * slow down instead of finding out a bar later. Too few notes (a held note,
 * a breath) says nothing, and the band keeps its own steady time.
 */
export function stayTogether(marks: readonly Mark[], band: { n: number; t: number; bpm: number; perBar: number; home: number }, most = 0.14): Nudge | null {
  const beat = 60 / band.bpm
  const recent = marks.filter((m) => band.n - m.n < MEMORY * 2.5)
  if (recent.length < 4 || band.n - recent[recent.length - 1].n > band.perBar + 1) return null
  const near = recent.map((m) => ({ ...m, w: Math.exp((m.n - band.n) / MEMORY) }))
  const line = (points: typeof near): { step: number; at: number } => {
    const w = points.reduce((s, p) => s + p.w, 0)
    const mx = points.reduce((s, p) => s + p.w * p.n, 0) / w
    const my = points.reduce((s, p) => s + p.w * p.t, 0) / w
    // Held to the speed they are at, so that three loose notes are not a new one.
    const hold = 6
    const step = (points.reduce((s, p) => s + p.w * (p.n - mx) * (p.t - my), 0) + hold * beat) / (points.reduce((s, p) => s + p.w * (p.n - mx) ** 2, 0) + hold)
    return { step, at: my - step * mx }
  }
  const first = line(near)
  // One note far off the line is a flourish.
  const kept = near.filter((p) => Math.abs(p.t - first.at - first.step * p.n) < 0.2 * beat)
  if (kept.length < 4 || kept.length < near.length * 0.6) return null
  const { step, at } = line(kept)
  const behind = at + step * band.n - band.t
  const past = Math.abs(behind) < TOGETHER ? 0 : behind - Math.sign(behind) * TOGETHER * 0.7
  const bar = beat * band.perBar
  const lean = Math.max(-0.08 * bar, Math.min(0.08 * bar, past * 0.8))
  const wants = Math.max(band.bpm * 0.96, Math.min(band.bpm * 1.04, 60 / step))
  const held = Math.round(Math.max(band.home * (1 - most), Math.min(band.home * (1 + most), wants)))
  // Off by a hair is off by nothing.
  return { lean, behind, bpm: Math.abs(wants - band.bpm) < 0.7 || held === band.bpm ? null : held }
}
