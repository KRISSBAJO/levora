/**
 * The .levorapack file: one JSON document with the pack and every recording
 * its kits use, so it can be carried to another church and needs no internet.
 */
import { isSampleId, kitSampleIds } from '../kit'
import { STORE_PREFIX, sanitizePack, type Pack } from './pack'

export const PACK_EXTENSION = 'levorapack'
export const MAX_RECORDINGS = 150 * 1024 * 1024

export interface PackSample {
  id: string
  name: string
  bytes: ArrayBuffer
}

const hash = async (bytes: ArrayBuffer): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))), (b) => b.toString(16).padStart(2, '0')).join('')

function toBase64(bytes: ArrayBuffer): string {
  const all = new Uint8Array(bytes)
  let out = ''
  // Whole groups of three, so the pieces join up.
  for (let i = 0; i < all.length; i += 24576) out += btoa(String.fromCharCode(...all.subarray(i, i + 24576)))
  return out
}
const fromBase64 = (s: string): ArrayBuffer => {
  const raw = atob(s)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out.buffer
}

export async function writePackFile(pack: Pack, read: (id: string) => Promise<{ name: string; bytes: ArrayBuffer }>): Promise<string> {
  const samples: { id: string; name: string; data: string }[] = []
  let size = 0
  for (const id of new Set(pack.kits.flatMap(kitSampleIds))) {
    const { name, bytes } = await read(id)
    size += bytes.byteLength
    if (size > MAX_RECORDINGS) throw new Error('These kits have more than 150 MB of recordings. Leave one out and try again.')
    samples.push({ id, name, data: toBase64(bytes) })
  }
  return JSON.stringify({ format: 'levora-pack', version: 1, pack: sanitizePack(pack), samples })
}

/** Reads and checks a pack file completely. Nothing is added. */
export async function readPackFile(file: string): Promise<{ pack: Pack; samples: PackSample[] }> {
  let raw: { format?: unknown; version?: unknown; pack?: unknown; samples?: unknown }
  try {
    raw = JSON.parse(file)
  } catch {
    throw new Error('This is not a Levora pack.')
  }
  if (!raw || raw.format !== 'levora-pack') throw new Error('This is not a Levora pack.')
  if (raw.version !== 1) throw new Error('This pack was made by a newer version of Levora.')
  const pack = sanitizePack(raw.pack)
  if (pack.id.startsWith(STORE_PREFIX)) throw new Error('This file uses the name of one of Levora’s own packs, so it was not opened.')
  if (!pack.kits.length && !pack.grooves.length && !pack.sounds.length) throw new Error('This pack is empty.')
  const samples: PackSample[] = []
  for (const s of Array.isArray(raw.samples) ? (raw.samples as Record<string, unknown>[]) : []) {
    if (!s || !isSampleId(s.id) || typeof s.data !== 'string') throw new Error('This pack is damaged.')
    let bytes: ArrayBuffer
    try {
      bytes = fromBase64(s.data)
    } catch {
      throw new Error('A recording in this pack is damaged.')
    }
    if ((await hash(bytes)) !== s.id) throw new Error('A recording in this pack is damaged.')
    samples.push({ id: s.id, name: typeof s.name === 'string' ? s.name.slice(0, 120) : 'Sample', bytes })
  }
  const have = new Set(samples.map((s) => s.id))
  if (pack.kits.flatMap(kitSampleIds).some((id) => !have.has(id))) throw new Error('This pack is missing some of its recordings.')
  return { pack, samples }
}
