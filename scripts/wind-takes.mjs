/**
 * What the wind instruments' packing scripts share: reading a held note,
 * evening out its pitch and strength, and joining it to itself, so it can last
 * as long as the player has breath.
 */
import { execFile, spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const RATE = 48000
const STEP = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
export const midiOf = (n) => { const m = /^([a-g])([#b]?)(\d)$/i.exec(n); return STEP[m[1].toLowerCase()] + ({ '#': 1, b: -1 }[m[2]] ?? 0) + (Number(m[3]) + 1) * 12 }
const hz = (m) => 440 * 2 ** ((m - 69) / 12)

async function read(file) {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', file, '-ar', String(RATE), '-ac', '1', '-af', 'highpass=f=60', '-f', 'f32le', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1 << 28 })
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
}
const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)) }
/** How alike the sound is to itself some samples later. */
function like(x, at, lag, n) {
  let s = 0, a = 0, b = 0
  for (let i = 0; i < n; i++) { const u = x[at + i], v = x[at + i + lag]; s += u * v; a += u * u; b += v * v }
  return s / Math.sqrt(a * b + 1e-12)
}
/** Cents away from a note, over a few periods from `at`. */
function cents(x, midi, at, wide = 0.035) {
  const period = RATE / hz(midi), many = Math.max(2, Math.round((0.012 * RATE) / period)), n = Math.round(Math.max(0.03 * RATE, period * 4))
  let best = -1, lag = 0
  for (let l = Math.floor(period * many * (1 - wide)); l <= Math.ceil(period * many * (1 + wide)); l++) { const c = like(x, at, l, n); if (c > best) { best = c; lag = l } }
  const a = like(x, at, lag - 1, n), c = like(x, at, lag + 1, n)
  return { off: 1200 * Math.log2((period * many) / (lag + (a - c) / (2 * (a - 2 * best + c) || 1))), sure: best }
}
const smooth = (v, r) => v.map((_, i) => { const w = v.slice(Math.max(0, i - r), i + r + 1); return w.reduce((s, y) => s + y, 0) / w.length })
const at = (v, i) => { const k = Math.min(v.length - 1.001, Math.max(0, i)), f = Math.floor(k); return v[f] + (v[f + 1] - v[f]) * (k - f) }

/** One take: attack kept as played, the held part level and in tune, joined to itself. */
function held(x, label, { dip = 0.6, sure = 0.9, from = 0.25, by = 0.35 } = {}) {
  const HOP = Math.round(0.02 * RATE)
  const loud = Array.from({ length: Math.floor(x.length / HOP) }, (_, i) => rms(x, i * HOP, (i + 1) * HOP))
  const body = [...loud].sort((a, b) => b - a)[Math.floor(loud.length * 0.3)]
  const begin = loud.findIndex((v) => v > body * 0.5)
  // Back to where the tongue lets go.
  let on = begin * HOP
  while (on > 0 && rms(x, Math.max(0, on - 240), on) > body * 0.06) on -= 240
  let stop = begin
  while (stop + 1 < loud.length && loud[stop + 1] > body * dip) stop++
  const mid = Math.round(((begin + stop) / 2) * HOP)
  // Libraries count octaves differently: listen, and choose the one that is there.
  const whole = (m) => { let c = -1; const p = RATE / hz(m); for (let l = Math.floor(p * 0.96); l <= Math.ceil(p * 1.04); l++) c = Math.max(c, like(x, mid, l, Math.round(0.06 * RATE))); return c }
  const seen = [0, 12, 24].map((up) => ({ m: label + up, sure: whole(label + up) }))
  const midi = seen.filter((o) => o.sure > Math.max(...seen.map((s) => s.sure)) - 0.04).at(-1)
  if (midi.sure < 0.7) return { why: 'pitch not found' }
  const m = midi.m
  const last = stop * HOP - Math.round(0.12 * RATE)
  const drift = []
  for (let i = on; i < last; i += HOP) { const c = cents(x, m, i); drift.push(c.sure > sure ? c.off : NaN) }
  const first = drift.findIndex((v) => !Number.isNaN(v))
  if (first < 0) return { why: 'no steady pitch' }
  for (let i = 0; i < drift.length; i++) if (Number.isNaN(drift[i])) drift[i] = drift[i < first ? first : i - 1]
  const middle = [...drift].sort((a, b) => a - b)[drift.length >> 1]
  const line = smooth(drift.map((v, i) => (i * HOP < 0.12 * RATE ? middle : v)), 3)
  // Reading faster or slower by the drift puts every moment on the note.
  const y = []
  let p = on
  while (p < last - 4) {
    const i = Math.floor(p), f = p - i, a = x[i - 1] ?? 0, b = x[i], c = x[i + 1], d = x[i + 2]
    y.push(b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))))
    p += 2 ** (-at(line, (p - on) / HOP) / 1200)
  }
  const env = smooth(Array.from({ length: Math.floor(y.length / HOP) }, (_, i) => rms(y, i * HOP, (i + 1) * HOP)), 5)
  const level = [...env].sort((a, b) => a - b)[env.length >> 1]
  for (let i = 0; i < y.length; i++) {
    const t = i / RATE, w = Math.min(1, Math.max(0, (t - from) / by))
    y[i] *= (level / Math.max(level * 0.2, at(env, i / HOP - 0.5))) ** w
  }
  // The loop: long, from after the attack, and joined where both ends move together.
  const cross = Math.round(0.24 * RATE), end = Math.min(y.length - 200, Math.round(3.4 * RATE))
  if (end < 1.3 * RATE) return { why: 'too short' }
  let best = -1, tail = 0
  const lo = Math.round(Math.max(0.6 * RATE, end - 2.4 * RATE)), hi = Math.round(end - 0.55 * RATE), period = RATE / hz(m), n = Math.round(0.05 * RATE)
  const Y = Float32Array.from(y)
  const try_ = (t) => { const c = like(Y, t - cross, end - t, n) + like(Y, t - (n + 50), end - t, n); if (c > best) { best = c; tail = t } }
  for (let t = lo; t < hi; t += Math.max(1, Math.round(period / 14))) try_(t)
  for (let t = tail - 6, z = tail + 6; t <= z; t++) try_(t)
  const alike = best / 2, zed = Y.slice(0, end + Math.round(0.03 * RATE))
  for (let i = 0; i < cross; i++) {
    const q = i / cross, a = y[end - cross + i], b = y[tail - cross + i]
    // Alike parts add up plainly; unlike ones by power.
    const g = 1 / Math.sqrt(q * q + (1 - q) * (1 - q) + 2 * q * (1 - q) * Math.max(0, alike))
    zed[end - cross + i] = (a * (1 - q) + b * q) * g
  }
  for (let i = end; i < zed.length; i++) zed[i] = y[tail + i - end]
  return { y: zed, midi: m, tail, end, level, alike, middle, up: m - label, spread: Math.max(...drift) - Math.min(...drift) }
}

/** Holds back a hard attack for its own moment only, so the rest of the note keeps its strength. */
function tame(y, most = 0.92) {
  const HOP = 96, need = []
  for (let i = 0; i < y.length; i += HOP) { let p = 0; for (let k = i; k < Math.min(y.length, i + HOP); k++) p = Math.max(p, Math.abs(y[k])); need.push(Math.min(1, most / (p || 1))) }
  const low = need.map((_, i) => Math.min(...need.slice(Math.max(0, i - 5), i + 6))), g = smooth(low, 4)
  for (let i = 0; i < y.length; i++) y[i] *= at(g, i / HOP - 0.5)
}

/** Writes one instrument's notes into one file, and gives back where each of them is. */
export async function pack(out, name, takes, { shorts = [], level = 0.13, even = false, ...how } = {}) {
  const parts = [], rows = []
  let pos = 0
  const all = []
  for (let i = 0; i < takes.length; i += 6) all.push(...(await Promise.all(takes.slice(i, i + 6).map(async (t) => ({ ...t, ...held(await read(t.file), t.label, how) })))))
  all.sort((a, b) => a.midi - b.midi || a.hard - b.hard)
  for (const t of all) {
    // A soft note loses its top on the way out: judge the strength with and without it.
    if (t.y && even) { let z = 0, a = 0, b = 0; for (let i = RATE >> 1; i < t.end; i++) { z += (t.y[i] - z) * 0.17; a += z * z; b += t.y[i] ** 2 } t.level *= (a / b) ** 0.25 / 0.8 }
    if (!t.y || t.alike < 0.55) { console.log('left out', name, t.file.split(/[\\/]/).pop(), t.why ?? `loop ${t.alike.toFixed(2)}`); continue }
    for (let i = 0; i < t.y.length; i++) t.y[i] *= (level / t.level) * Math.min(1, i / (0.002 * RATE))
    tame(t.y)
    rows.push([t.midi, t.hard, +(pos / RATE).toFixed(6), +(t.tail / RATE).toFixed(6), +(t.end / RATE).toFixed(6)])
    const gap = new Float32Array(Math.round(0.03 * RATE))
    parts.push(Buffer.from(t.y.buffer, t.y.byteOffset, t.y.byteLength), Buffer.from(gap.buffer))
    pos += t.y.length + gap.length
  }
  // Short notes are kept whole, with their own ending.
  const quick = []
  for (const t of (await Promise.all(shorts.map(async (t) => ({ ...t, x: await read(t.file) })))).sort((a, b) => a.label - b.label || a.hard - b.hard)) {
    const s = short(t.x, t.label)
    if (!s) { console.log('left out', name, t.file.split(/[\\/]/).pop()); continue }
    quick.push([t.label, t.hard, +(pos / RATE).toFixed(6), +(s.length / RATE).toFixed(3)])
    const gap = new Float32Array(Math.round(0.03 * RATE))
    parts.push(Buffer.from(s.buffer, s.byteOffset, s.byteLength), Buffer.from(gap.buffer))
    pos += s.length + gap.length
  }
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0', '-c:a', 'libopus', '-b:a', '88k', '-map_metadata', '-1', `${out}${name}.ogg`], { stdio: ['pipe', 'inherit', 'inherit'] })
  ff.stdin.end(Buffer.concat(parts))
  await new Promise((ok, no) => ff.on('close', (c) => (c ? no(Error('ffmpeg ' + c)) : ok())))
  console.log(name, rows.length, 'takes', (pos / RATE).toFixed(0) + ' s', 'notes', rows[0][0], '–', rows.at(-1)[0], 'loops', Math.min(...all.filter((t) => t.y).map((t) => t.alike)).toFixed(2), 'drift removed up to', Math.max(...all.filter((t) => t.y).map((t) => t.spread)).toFixed(0), 'cents', 'octaves up', all.filter((t) => t.y).map((t) => t.up / 12).join(''))
  return { rows, quick }
}
/** A short note as played: from the tongue to silence, in tune, at the level of the held ones. */
function short(x, m) {
  const HOP = 240, loud = Array.from({ length: Math.floor(x.length / HOP) }, (_, i) => rms(x, i * HOP, (i + 1) * HOP)), top = Math.max(...loud)
  const a = Math.max(0, loud.findIndex((v) => v > top * 0.08) * HOP - 120), peak = loud.indexOf(top)
  let b = peak
  while (b < loud.length && loud[b] > top * 0.015) b++
  const end = Math.min(x.length, b * HOP), heard = []
  // Its pitch, from every moment of it that has one: the middle of what was heard.
  for (let i = Math.max(1, peak - 4); i < loud.length && loud[i] > top * 0.2; i++) { if ((i + 9) * HOP + RATE * 0.03 < x.length) { const c = cents(x, m, i * HOP, 0.05); if (c.sure > 0.7) heard.push(c.off) } }
  if (end - a < 0.06 * RATE || heard.length < 4) return null
  const off = heard.sort((p, q) => p - q)[heard.length >> 1]
  // One that slides all the way through is no use in a tune.
  if (heard[Math.floor(heard.length * 0.75)] - heard[heard.length >> 2] > 22) return null
  const rate = 2 ** (-off / 1200), n = Math.floor((end - a) / rate), y = new Float32Array(n)
  const body = rms(x, Math.max(a, (peak - 4) * HOP), (peak + 5) * HOP)
  for (let i = 0; i < n; i++) { const p = a + i * rate, k = Math.floor(p), f = p - k; y[i] = ((x[k] ?? 0) * (1 - f) + (x[k + 1] ?? 0) * f) * (0.15 / body) * Math.min(1, i / 96, (n - i) / 960) }
  const most = y.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
  if (most > 0.95) for (let i = 0; i < n; i++) y[i] *= 0.95 / most
  return y
}
export const files = (from, d, re) => readdirSync(join(from, d)).flatMap((f) => { const m = re.exec(f); return m ? [{ file: join(from, d, f), m }] : [] })
/** The table a rig reads. */
export const table = (rows) => `[\n${rows.map((r) => '    ' + JSON.stringify(r)).join(',\n')}\n  ]`
