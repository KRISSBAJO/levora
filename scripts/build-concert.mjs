/**
 * Packs the concert grand for the Keys Studio from the Salamander Grand Piano V3
 * (Alexander Holm, CC BY 3.0). Run once, by hand:
 *   node scripts/build-concert.mjs <unpacked 44.1 kHz 16 bit folder>
 *
 * One file for each recorded key holds five of its sixteen loudness levels one
 * after another. The end of each is evened out and joined to itself, so a held
 * note can go round there while the player lets it die away.
 */
import { execFile, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'

const from = process.argv[2]
if (!from) throw Error('Give the folder with the README')
const out = 'src/renderer/src/audio/concert/'
mkdirSync(out, { recursive: true })
const RATE = 48000
/** The recorded level, and the key velocity (0–1) it belongs to. */
const LEVELS = [[3, 0.28], [6, 0.38], [10, 0.6], [13, 0.79], [16, 0.97]]
const seconds = (m) => (m < 42 ? 7 : m < 60 ? 5.5 : m < 78 ? 4.5 : m < 90 ? 3.5 : 2.3)
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
/** How far each recorded key is from equal temperament at A 440, measured on its fundamental, cents. */
const RAW = [-28, -28, -17, -11, -9, -11, -11, -5, -6, -14, -2, -5, 1, -1, 2, -3, 0, 5, 3, 5, 7, 8, 7, 11, 11, 23, 18, 24, 39, 60]
/** The band plays at A 440, so the middle is exact, with a piano's gentle stretch at both ends. */
const wanted = (m) => (m < 57 ? ((m - 57) / 36) * 20 : m > 72 ? ((m - 72) / 36) * 15 : 0)
const run = promisify(execFile)
const db = (x) => 20 * Math.log10(x + 1e-9)

async function read(name) {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', `${from}/44.1khz16bit/${name}.wav`, '-ar', String(RATE), '-ac', '2', '-f', 'f32le', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1 << 28 })
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
}
const rms = (x, a, b) => {
  let s = 0
  for (let i = a * 2; i < b * 2; i++) s += x[i] * x[i]
  return Math.sqrt(s / ((b - a) * 2))
}

/** How fast a string dies away between two points, per second: a straight line through its loudness, down to where the room takes over. */
function slope(x, a, b) {
  const w = Math.round(RATE / 4)
  let n = 0, st = 0, sl = 0, stt = 0, stl = 0
  for (let i = a; i + w <= b; i += w) {
    const loud = rms(x, i, i + w)
    if (n >= 6 && db(loud) < -74) break
    const t = (i - a) / RATE, l = Math.log(loud)
    n++; st += t; sl += l; stt += t * t; stl += t * l
  }
  return n < 4 ? 1.5 : Math.max(0.15, Math.min(5, -(n * stl - st * sl) / (n * stt - st * st)))
}

async function key(midi) {
  const name = NAMES[midi % 12] + (Math.floor(midi / 12) - 1)
  const tune = Math.round(wanted(midi) - RAW[(midi - 21) / 3])
  const parts = [], levels = []
  let at = 0
  for (const [v] of LEVELS) {
    const x = await read(`${name}v${v}`)
    let peak = 0
    for (const s of x) peak = Math.max(peak, Math.abs(s))
    let on = 0
    while (Math.max(Math.abs(x[on * 2]), Math.abs(x[on * 2 + 1])) < peak * 0.03) on++
    const start = Math.max(0, on - Math.round(0.002 * RATE))
    const n = Math.min(Math.round(seconds(midi) * RATE), Math.floor(x.length / 2) - start - RATE / 10)
    const a = x.subarray(start * 2, (start + n) * 2)
    const loop = Math.round(Math.min(1.25, seconds(midi) * 0.3) * RATE), join = Math.round(loop * 0.36), tail = n - loop, half = Math.round(loop * 0.4)
    // Two slopes: within the loop, so that its ends meet, and over the rest of the string's life, for the player to follow.
    const local = Math.log(rms(a, tail - half, tail) / rms(a, n - half, n)) / ((n - tail) / RATE)
    const fade = slope(x, start + tail, Math.min(x.length / 2 - RATE / 5, start + tail + 9 * RATE))
    const loud = rms(a, 0, Math.min(n, RATE / 2))
    const gain = Math.min(0.1 / loud, 0.85 / peak)
    const extra = Math.round(0.02 * RATE)
    const y = new Float32Array((n + extra + RATE / 20) * 2)
    for (let c = 0; c < 2; c++) {
      const even = (i) => a[i * 2 + c] * Math.exp((local * (i - tail)) / RATE)
      for (let i = 0; i < n; i++) {
        const into = i - (n - join)
        let s = i < tail ? a[i * 2 + c] : even(i)
        if (into >= 0) {
          const t = ((into / join) * Math.PI) / 2
          s = even(i) * Math.cos(t) + even(tail - join + into) * Math.sin(t)
        }
        y[i * 2 + c] = s * gain * Math.min(1, i / (0.001 * RATE))
      }
      // A little of the way round again, so a codec's small shift is never heard.
      for (let i = 0; i < extra; i++) y[(n + i) * 2 + c] = even(tail + i) * gain
    }
    levels.push([at / RATE, tail / RATE, n / RATE, fade, db(loud), db(loud * gain)].map((q) => +q.toFixed(4)))
    parts.push(Buffer.from(y.buffer))
    at += y.length / 2
  }
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', 'pipe:0', '-c:a', 'libopus', '-b:a', '160k', '-map_metadata', '-1', `${out}${midi}.ogg`], { stdio: ['pipe', 'inherit', 'inherit'] })
  ff.stdin.end(Buffer.concat(parts))
  await new Promise((ok, no) => ff.on('close', (c) => (c ? no(Error('ffmpeg ' + c)) : ok())))
  return { midi, tune, levels }
}

const keys = Array.from({ length: 30 }, (_, i) => 21 + i * 3)
const done = []
await Promise.all(Array.from({ length: 4 }, async () => { while (keys.length) done.push(await key(keys.shift())) }))
done.sort((a, b) => a.midi - b.midi)
writeFileSync(out + 'index.ts', `/** Made by scripts/build-concert.mjs. */
export interface ConcertKey {
  midi: number
  /** Cents. */
  tune: number
  /** For each loudness: where it starts, where its tail begins and ends (seconds from there), how fast it dies away, and its loudness as recorded and as stored, dB. */
  levels: number[][]
}
/** The key velocity each recorded loudness belongs to. */
export const VELOCITIES = ${JSON.stringify(LEVELS.map(([, v]) => v))}
export const KEYS: ConcertKey[] = [
${done.map((k) => '  ' + JSON.stringify(k)).join(',\n')}
]
`)
