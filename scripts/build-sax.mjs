/**
 * Packs three real saxophones for the Sax Studio. Run once, by hand:
 *   node scripts/build-sax.mjs <folder with alto/, tenor/ and saxello/>
 *
 * alto     Weresax by Karoryfer Samples, CC0: soft and strong, every semitone
 * tenor    Versilian Community Sample Library, CC0: soft and strong
 * soprano  The saxello of the same library, CC0
 *
 * A held note on a recording drifts in pitch and strength. Both are evened out
 * after the first moment, so it can go round for as long as the player has
 * breath, and the player's own breath and vibrato shape it instead.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { files as list, midiOf, pack as put, table } from './wind-takes.mjs'

const from = process.argv[2]
if (!from) throw Error('Give the folder with alto, tenor and saxello')
const out = 'src/renderer/src/audio/sax/'
mkdirSync(out, { recursive: true })
const index = {}
const files = (d, re) => list(from, d, re)
const pack = async (name, takes) => { index[name] = (await put(out, name, takes)).rows }
await Promise.all([
  // Two takes were made of each note; soft and strong take turns, so neighbours never sound the same.
  pack('alto', files('alto', /^([a-g]b?\d)_([fp])_rr(\d)_cnd\.wav$/).filter(({ m }) => m[3] === (midiOf(m[1]) % 2 ? '1' : '2')).map(({ file, m }) => ({ file, label: midiOf(m[1]), hard: m[2] === 'f' ? 1 : 0 }))),
  pack('tenor', files('tenor', /_NV_Main_([A-G]#?\d)_vl([23])_rr1\.wav$/).map(({ file, m }) => ({ file, label: midiOf(m[1]), hard: m[2] === '3' ? 1 : 0 }))),
  pack('soprano', files('saxello', /_SusNV_MainSpirit_([A-G]#?\d)_vl([23])_rr\d\.wav$/).map(({ file, m }) => ({ file, label: midiOf(m[1]), hard: m[2] === '3' ? 1 : 0 })))
])
writeFileSync(out + 'index.ts', `/** Made by scripts/build-sax.mjs. */
/** [midi, 1 for a strong breath, where it starts, where its loop begins and ends (seconds from there)] */
export type SaxTake = [number, number, number, number, number]
export const TAKES: Record<'alto' | 'tenor' | 'soprano', SaxTake[]> = {
${['alto', 'tenor', 'soprano'].map((k) => `  ${k}: ${table(index[k])}`).join(',\n')}
}
`)
