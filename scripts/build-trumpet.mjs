/**
 * Packs a real trumpet for the Trumpet Studio. Run once, by hand:
 *   node scripts/build-trumpet.mjs <folder with sus/, straightM-sus/, harmonM-sus/ and stac/>
 *
 * All of it is one player, from Versilian Studios' VSCO 2 Community Edition,
 * CC0: open, with a straight mute, with a harmon mute, and short open notes.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { files, midiOf, pack, table } from './wind-takes.mjs'

const from = process.argv[2]
if (!from) throw Error('Give the folder with sus, straightM-sus, harmonM-sus and stac')
const out = 'src/renderer/src/audio/trumpet/'
mkdirSync(out, { recursive: true })
const held = (d) => files(from, d, /_([A-G]#?\d)_v([13])_rr1\.wav$/).map(({ file, m }) => ({ file, label: midiOf(m[1]), hard: m[2] === '3' ? 1 : 0 }))
// The library writes its notes an octave below where they sound.
const quick = files(from, 'stac', /_([A-G]#?\d)_v([23])_rr[12]\.wav$/).map(({ file, m }) => ({ file, label: midiOf(m[1]) + 12, hard: m[2] === '3' ? 1 : 0 }))
// A trumpet swells and buzzes more than a saxophone does.
const how = { dip: 0.22, sure: 0.7, level: 0.115, even: true, from: 0.05, by: 0.18 }
const [open, straight, harmon] = await Promise.all([pack(out, 'open', held('sus'), { shorts: quick, ...how }), pack(out, 'straight', held('straightM-sus'), how), pack(out, 'harmon', held('harmonM-sus'), how)])
writeFileSync(out + 'index.ts', `/** Made by scripts/build-trumpet.mjs. */
import type { SaxTake } from '../sax/index'
export const TAKES: Record<'open' | 'straight' | 'harmon', SaxTake[]> = {
  open: ${table(open.rows)},
  straight: ${table(straight.rows)},
  harmon: ${table(harmon.rows)}
}
/** Short notes, whole: [midi, 1 for a strong one, where it starts, how long it is (seconds)] */
export const SHORTS: [number, number, number, number][] = ${table(open.quick)}
`)
