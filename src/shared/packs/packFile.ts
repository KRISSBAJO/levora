/**
 * The .levorapack file: one JSON document with the pack and every recording
 * its kits and keys sounds use, so it can be carried to another church and needs no internet.
 */
import { fromBase64, packSound, toBase64, unpackSound, type OwnSound, type PackedSound } from '../band/ownSounds'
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

const soundHash = (s: PackedSound): Promise<string> => hash(new TextEncoder().encode(JSON.stringify(s)).buffer as ArrayBuffer)
export interface PackFile {
  pack: Pack
  samples: PackSample[]
  /** The maker's own keys sounds. */
  voices: OwnSound[]
}

export async function writePackFile(pack: Pack, read: (id: string) => Promise<{ name: string; bytes: ArrayBuffer }>, own: readonly OwnSound[] = []): Promise<string> {
  const samples: { id: string; name: string; data: string }[] = []
  let size = 0
  for (const id of new Set(pack.kits.flatMap(kitSampleIds))) {
    const { name, bytes } = await read(id)
    size += bytes.byteLength
    if (size > MAX_RECORDINGS) throw new Error('This pack has more than 150 MB of recordings. Leave one out and try again.')
    samples.push({ id, name, data: toBase64(bytes) })
  }
  const voices: { sha256: string; sound: PackedSound }[] = []
  for (const v of pack.voices ?? []) {
    const s = own.find((o) => o.id === v.id)
    if (!s) throw new Error(`Your sound “${v.name}” is no longer on this computer. Change the pack and try again.`)
    const { pack: _, ...sound } = packSound(s)
    size += s.takes.reduce((n, t) => n + t.data.reduce((m, d) => m + d.length * 2, 0), 0)
    if (size > MAX_RECORDINGS) throw new Error('This pack has more than 150 MB of recordings. Leave one out and try again.')
    voices.push({ sha256: await soundHash(sound), sound })
  }
  return JSON.stringify({ format: 'levora-pack', version: 1, pack: sanitizePack(pack), samples, ...(voices.length ? { voices } : {}) })
}

/** Reads and checks a pack file completely. Nothing is added. */
export async function readPackFile(file: string): Promise<PackFile> {
  let raw: { format?: unknown; version?: unknown; pack?: unknown; samples?: unknown; voices?: unknown }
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
  const voices: OwnSound[] = []
  for (const v of Array.isArray(raw.voices) ? (raw.voices as { sha256?: unknown; sound?: PackedSound }[]) : []) {
    const sound = unpackSound(v?.sound)
    if (!sound || (await soundHash(v.sound!)) !== v.sha256) throw new Error('A recording in this pack is damaged.')
    voices.push({ ...sound, pack: pack.id })
  }
  if (pack.voices?.some((v) => !voices.some((x) => x.id === v.id))) throw new Error('This pack is missing some of its recordings.')
  return { pack, samples, voices: voices.filter((v) => pack.voices?.some((x) => x.id === v.id)) }
}
