/**
 * Makes the recordings the website's playable instruments load: small copies
 * of the app's own, with a map of where each note is. Run after changing them.
 */
import { build } from 'vite'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const AUDIO = 'src/renderer/src/audio/', OUT = 'website/assets/', RATE = 32000
const table = (file) => JSON.parse(readFileSync(AUDIO + file, 'utf8').split(/=(?=\{)/)[1])
const decode = (file, channels, extra = []) => {
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', ...extra, '-i', AUDIO + file, '-ac', String(channels), '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 })
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
}
const concert = readFileSync(AUDIO + 'concert/index.ts', 'utf8')
const KEYS = JSON.parse(`[${concert.split('KEYS: ConcertKey[] = [')[1].split('\n]')[0].trim().replace(/,$/, '')}]`)
const map = {}

/** A click opens each file: players find it, so an encoder's added silence cannot shift the notes. */
function write(name, channels, clips, quality) {
  const lead = RATE * 0.2, gap = RATE * 0.03
  const total = lead + clips.reduce((n, c) => n + c.data.length / channels + gap, 0)
  const all = new Float32Array(total * channels)
  for (let c = 0; c < channels; c++) all[RATE * 0.05 * channels + c] = 0.95
  let at = lead
  map[name] = {}
  for (const c of clips) {
    const frames = c.data.length / channels, fade = Math.min(c.fade ?? 0, frames)
    for (let i = 0; i < c.data.length; i++) {
      const left = frames - Math.floor(i / channels)
      all[at * channels + i] = c.data[i] * (left < fade ? left / fade : 1)
    }
    ;(map[name][c.sound] ??= []).push([c.midi, (at - RATE * 0.05) / RATE, frames / RATE])
    at += frames + gap
  }
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', String(channels), '-i', '-', '-c:a', 'libmp3lame', '-b:a', quality, `${OUT}play-${name}.mp3`], { input: Buffer.from(all.buffer) })
}
const cut = (samples, rows, sound, pick = () => true) => rows.filter(pick).map(([midi, at, n]) => ({ sound, midi, data: samples.slice(at, at + n), fade: 400 }))

const studio = decode('studio.flac', 1), studioRows = table('studioIndex.ts')
write('bass', 1, ['finger', 'slap', 'pick'].flatMap((s) => cut(studio, studioRows[s], s)), '96k')
const ensemble = decode('ensemble.flac', 1), ensembleRows = table('ensembleIndex.ts')
write('soft', 1, [...cut(studio, studioRows.epiano, 'epiano'), ...cut(ensemble, ensembleRows.bowed, 'strings').map((c) => ({ ...c, fade: 0 }))], '96k')
const extra = decode('articulations.flac', 1), extraRows = table('articulations.ts')
write('drums', 1, ['kick', 'snare', 'hatClosed'].flatMap((s) => cut(extra, extraRows[s], s, ([i]) => i >= 4 && i < 8)), '96k')
// Every other recorded key of the concert grand, at a soft and a strong touch.
write('piano', 2, KEYS.filter((k) => k.midi >= 33 && k.midi <= 99 && (k.midi - 33) % 6 === 0).flatMap((k) => {
  const all = decode(`concert/${k.midi}.ogg`, 2)
  return [['soft', 1], ['strong', 3]].map(([sound, level]) => {
    const from = Math.round(k.levels[level][0] * RATE), n = Math.round(Math.min(k.midi < 60 ? 5.6 : 4.4, k.levels[level][2]) * RATE)
    return { sound, midi: k.midi - k.tune / 100, data: all.slice(from * 2, (from + n) * 2), fade: RATE * 1.4 }
  })
}), '144k')
writeFileSync(OUT + 'instrument-map.js', `/** Made by scripts/build-instruments.mjs: note, seconds from the click, seconds long. */\nexport default ${JSON.stringify(map, (_, v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v))}\n`)

await build({
  configFile: false,
  resolve: { alias: { '@shared': resolve('src/shared') } },
  build: { outDir: OUT, emptyOutDir: false, copyPublicDir: false, assetsInlineLimit: 0,
    lib: { entry: resolve('scripts/instruments-demo.ts'), formats: ['es'], fileName: () => 'instruments.js' } }
})
