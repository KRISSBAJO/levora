/**
 * Packs three real guitars for the Guitar Studio. Run once, by hand:
 *   node scripts/build-guitar.mjs <folder with electric/, nylon/ and martin/>
 *
 * electric  FreePats "Electric Guitar FSBS (direct)", CC0: two strengths, three takes of each note
 * nylon     FreePats "Spanish classical guitar", CC0
 * martin    Martin HD-28 by Jeff Learman (Discord GM bank, sfzinstruments), CC0, with its own loops
 *
 * Every take is trimmed to its pluck, tuned against its own sound and brought to
 * one loudness, so the player decides how loud a string is and never the file.
 */
import { execFile, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const from = process.argv[2]
if (!from) throw Error('Give the folder with electric, nylon and martin')
const out = 'src/renderer/src/audio/guitar/'
mkdirSync(out, { recursive: true })
const run = promisify(execFile)
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const midiOf = (n) => { const m = /^([A-G]#?)(\d)/.exec(n); return NAMES.indexOf(m[1]) + (Number(m[2]) + 1) * 12 }
const files = (d, end) => readdirSync(join(from, d), { recursive: true }).map(String).filter((f) => f.endsWith(end)).map((f) => join(from, d, f))
const base = (f) => f.split(/[\\/]/).pop()

/** These settle above where they were measured; found by listening back through the finished guitar. */
const EXTRA = { electric45hard: 10, steel52soft: 5 }

async function read(file, rate) {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-t', '9', '-i', file, '-ar', String(rate), '-ac', '1', '-f', 'f32le', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1 << 28 })
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
}
const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)) }
const peakOf = (x) => x.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
function onset(x, rate) {
  const p = peakOf(x)
  let i = 0
  while (Math.abs(x[i]) < p * 0.06) i++
  return Math.max(0, i - Math.round(0.0025 * rate))
}
/** Cents away from where the note should be, by matching the sound with itself some periods later. */
function cents(x, rate, midi, at) {
  const period = rate / (440 * 2 ** ((midi - 69) / 12)), many = Math.max(4, Math.round((0.03 * rate) / period)), n = Math.min(Math.round(rate * 0.2), x.length - at - Math.ceil(period * many * 1.05))
  const like = (lag) => { let s = 0, a = 0, b = 0; for (let i = 0; i < n; i++) { const u = x[at + i], v = x[at + i + lag]; s += u * v; a += u * u; b += v * v } return s / Math.sqrt(a * b + 1e-12) }
  let best = -1, lag = 0
  for (let l = Math.floor(period * many * 0.97); l <= Math.ceil(period * many * 1.03); l++) { const c = like(l); if (c > best) { best = c; lag = l } }
  const [a, b, c] = [like(lag - 1), best, like(lag + 1)]
  const fine = lag + (a - c) / (2 * (a - 2 * b + c) || 1)
  return { off: 1200 * Math.log2((period * many) / fine), sure: best }
}
/** A take cut to length, with its end evened out and joined to itself so a held string can go round there. */
function ringing(x, rate, on, seconds) {
  const n = Math.min(Math.round(seconds * rate), x.length - on - 200)
  const a = x.subarray(on, on + n)
  const loop = Math.round(Math.min(1.2, (n / rate) * 0.34) * rate), cross = Math.round(loop * 0.4), tail = n - loop, half = Math.round(loop * 0.4)
  const local = Math.log(rms(a, tail - half, tail) / (rms(a, n - half, n) + 1e-9)) / (loop / rate)
  const y = new Float32Array(n + Math.round(0.02 * rate))
  const even = (i) => a[i] * Math.exp((local * (i - tail)) / rate)
  for (let i = 0; i < n; i++) {
    const into = i - (n - cross)
    y[i] = i < tail ? a[i] : into < 0 ? even(i) : even(i) * Math.cos((into / cross) * Math.PI / 2) + even(tail - cross + into) * Math.sin((into / cross) * Math.PI / 2)
  }
  for (let i = n; i < y.length; i++) y[i] = even(tail + i - n)
  return { y, tail, end: n, fade: Math.max(0.35, Math.min(6, local || 1)) }
}
/** The loop written inside a WAV file. */
function wavLoop(file) {
  const b = readFileSync(file)
  for (let p = 12; p + 8 <= b.length; p += 8 + b.readUInt32LE(p + 4) + (b.readUInt32LE(p + 4) & 1)) {
    if (b.toString('latin1', p, p + 4) === 'smpl' && b.readUInt32LE(p + 36)) return [b.readUInt32LE(p + 52), b.readUInt32LE(p + 56) + 1]
  }
  return null
}

const index = {}
async function pack(name, rate, codec, end, takes) {
  const parts = [], rows = []
  let at = 0
  for (const t of takes) {
    const x = await read(t.file, rate), on = onset(x, rate)
    const { off, sure } = cents(x, rate, t.midi, on + Math.round(0.12 * rate))
    // At the edge of the search the pitch was not found: another take, or the note beside it, does the work.
    if (sure < 0.8 || Math.abs(off) > 40) { console.log('left out', name, base(t.file), off.toFixed(1), sure.toFixed(2)); continue }
    let cut
    if (t.loop) {
      const [a, b] = t.loop
      cut = { y: x.slice(on, Math.min(x.length, b + 64)), tail: a - on, end: b - on, fade: t.fade }
    } else cut = ringing(x, rate, on, t.seconds)
    const { y } = cut
    const gain = Math.min(0.11 / rms(y, 0, Math.min(cut.end, Math.round(rate * 0.35))), 0.9 / peakOf(y))
    for (let i = 0; i < y.length; i++) y[i] *= gain * Math.min(1, i / (0.0008 * rate))
    const gap = new Float32Array(Math.round(0.03 * rate))
    rows.push([t.midi, t.hard, +(at / rate).toFixed(6), +(cut.tail / rate).toFixed(6), +(cut.end / rate).toFixed(6), +cut.fade.toFixed(3), +(off + (EXTRA[`${name}${t.midi}${t.hard ? 'hard' : 'soft'}`] ?? 0)).toFixed(1)])
    parts.push(Buffer.from(y.buffer, y.byteOffset, y.byteLength), Buffer.from(gap.buffer))
    at += y.length + gap.length
  }
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(rate), '-ac', '1', '-i', 'pipe:0', ...codec, '-map_metadata', '-1', `${out}${name}.${end}`], { stdio: ['pipe', 'inherit', 'inherit'] })
  ff.stdin.end(Buffer.concat(parts))
  await new Promise((ok, no) => ff.on('close', (c) => (c ? no(Error('ffmpeg ' + c)) : ok())))
  index[name] = rows
  console.log(name, rows.length, 'takes', (at / rate).toFixed(0) + ' s', 'cents', Math.min(...rows.map((r) => r[6])), '…', Math.max(...rows.map((r) => r[6])))
}

const electric = files('electric', '.flac').flatMap((file) => {
  const m = /^([A-G]#?\d)_s\d_(soft_)?0([123])\.flac$/.exec(base(file))
  if (!m || m[1] === 'C5') return []
  const midi = midiOf(m[1])
  return [{ file, midi, hard: m[2] ? 0 : 1, seconds: midi < 50 ? 5.2 : midi < 62 ? 4.4 : midi < 72 ? 3.4 : 2.4 }]
}).sort((a, b) => a.midi - b.midi || a.hard - b.hard)
const nylon = files('nylon', '.flac').map((file) => ({ file, midi: midiOf(base(file)), hard: 0, seconds: 4 })).filter((t) => t.midi >= 36).sort((a, b) => a.midi - b.midi)
const martin = files('martin', '.wav').map((file) => ({ file, midi: Number(base(file).slice(0, 3)), hard: 0, loop: wavLoop(file) })).sort((a, b) => a.midi - b.midi)
  // The bank's own fall: from 22 s at the bottom to 8 s at the top, over about 90 dB.
  .map((t, i) => ({ ...t, fade: 10.4 / (22 - i), seconds: 2 }))
const opus = (k) => ['-c:a', 'libopus', '-b:a', k]
await Promise.all([
  pack('electric', 24000, opus('72k'), 'ogg', electric),
  pack('nylon', 48000, opus('96k'), 'ogg', nylon),
  // Its loops are a few waves long, so every sample has to stay where it is.
  pack('steel', 44100, ['-c:a', 'flac', '-sample_fmt', 's16', '-compression_level', '12'], 'flac', martin)
])
writeFileSync(out + 'index.ts', `/** Made by scripts/build-guitar.mjs. */
/** [midi, 1 for a hard pluck, where it starts, where its loop begins and ends (seconds from there), how fast it dies away, cents it is off] */
export type Take = [number, number, number, number, number, number, number]
export const TAKES: Record<'electric' | 'nylon' | 'steel', Take[]> = {
${['electric', 'nylon', 'steel'].map((k) => `  ${k}: [\n${index[k].map((r) => '    ' + JSON.stringify(r)).join(',\n')}\n  ]`).join(',\n')}
}
`)
