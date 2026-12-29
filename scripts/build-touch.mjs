/**
 * Packs the small sounds around the concert grand: the key coming back up, the
 * strings as the damper meets them, and the pedal. From the Salamander Grand
 * Piano V3 (Alexander Holm, CC BY 3.0). Run once, by hand:
 *   node scripts/build-touch.mjs <unpacked 44.1 kHz 16 bit folder>
 */
import { execFile, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { promisify } from 'node:util'

const from = process.argv[2]
if (!from) throw Error('Give the folder with the README')
const out = 'src/renderer/src/audio/concert/'
const RATE = 48000
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const name = (m) => NAMES[m % 12] + (Math.floor(m / 12) - 1)
const run = promisify(execFile)
async function read(file) {
  const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', `${from}/44.1khz16bit/${file}.wav`, '-ar', String(RATE), '-ac', '2', '-f', 'f32le', 'pipe:1'], { encoding: 'buffer', maxBuffer: 1 << 28 })
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
}

const parts = []
let at = 0
/** Adds a recording and says where it is: start, length (seconds), and the gain that makes it as loud as it was recorded. */
async function add(file, seconds, fade) {
  const x = await read(file)
  let peak = 0
  for (const s of x) peak = Math.max(peak, Math.abs(s))
  // From where it begins to be heard.
  let on = 0
  while (Math.max(Math.abs(x[on * 2]), Math.abs(x[on * 2 + 1])) < peak * 0.04) on++
  const start = Math.max(0, on - Math.round(0.002 * RATE))
  const n = Math.min(Math.round(seconds * RATE), x.length / 2 - start), f = Math.round(fade * RATE)
  const y = new Float32Array((n + Math.round(0.04 * RATE)) * 2)
  for (let i = 0; i < n * 2; i++) {
    const t = i >> 1
    y[i] = (x[start * 2 + i] / peak) * 0.7 * Math.min(1, t / (0.001 * RATE), (n - t) / f)
  }
  parts.push(Buffer.from(y.buffer))
  const made = [at / RATE, n / RATE, peak / 0.7]
  at += y.length / 2
  return made.map((v) => +v.toFixed(6))
}

const keys = []
for (let k = 1; k <= 88; k += 2) keys.push([20 + k, ...(await add('rel' + k, 0.3, 0.12))])
const strings = []
for (let m = 21; m <= 87; m += 3) strings.push([m, ...(await add('harmL' + name(m), 2, 0.7))])
const pedal = { down: [await add('pedalD1', 2.4, 1.2), await add('pedalD2', 2.4, 1.2)], up: [await add('pedalU1', 0.5, 0.15), await add('pedalU2', 0.45, 0.15)] }

const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', 'pipe:0', '-c:a', 'libopus', '-b:a', '96k', '-map_metadata', '-1', `${out}touch.ogg`], { stdio: ['pipe', 'inherit', 'inherit'] })
ff.stdin.end(Buffer.concat(parts))
await new Promise((ok, no) => ff.on('close', (c) => (c ? no(Error('ffmpeg ' + c)) : ok())))
const rows = (l) => l.map((k) => '  ' + JSON.stringify(k)).join(',\n')
writeFileSync(out + 'touch.ts', `/** Made by scripts/build-touch.mjs. Where each sound is in touch.ogg: start and length in seconds, and the gain it was recorded at. */
export type Clip = [at: number, length: number, gain: number]
/** The key coming back up, for every other key. */
export const KEY_UP: [midi: number, ...Clip][] = [
${rows(keys)}
]
/** The strings as the damper meets them, for every third key. */
export const STRING_UP: [midi: number, ...Clip][] = [
${rows(strings)}
]
export const PEDAL: Record<'down' | 'up', Clip[]> = ${JSON.stringify(pedal)}
export const SECONDS = ${(at / RATE).toFixed(3)}
`)
