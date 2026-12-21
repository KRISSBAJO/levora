import { createHash } from 'node:crypto'
import { isSampleId, kitSampleIds, sanitizeKit, type Kit } from '@shared/kit'

/**
 * The .levorakit file: one JSON document holding the kit and every WAV it
 * uses (base64), so a kit moves between churches as a single file.
 */
export interface KitPackageFile {
  format: 'levora-kit'
  version: 1
  kit: Kit
  samples: { id: string; name: string; data: string }[]
}

export const MAX_PACKAGE_BYTES = 512 * 1024 * 1024

export function buildKitPackage(kit: Kit, readSample: (id: string) => { name: string; bytes: Uint8Array }): string {
  const samples = kitSampleIds(kit).map((id) => {
    const { name, bytes } = readSample(id)
    return { id, name, data: Buffer.from(bytes).toString('base64') }
  })
  const file: KitPackageFile = { format: 'levora-kit', version: 1, kit: { ...kit, updatedAt: undefined }, samples }
  return JSON.stringify(file)
}

export interface ParsedKitPackage {
  kit: Kit
  samples: { id: string; name: string; bytes: Uint8Array }[]
}

/**
 * Reads a .levorakit file. Every sample is checked against its hash, and the
 * kit is validated, so a damaged or tampered file is rejected, not half-loaded.
 */
export function parseKitPackage(text: string): ParsedKitPackage {
  let raw: Partial<KitPackageFile>
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This is not a Levora kit file.')
  }
  if (raw.format !== 'levora-kit') throw new Error('This is not a Levora kit file.')
  if (raw.version !== 1) throw new Error('This kit was made by a newer version of Levora.')

  const kit = sanitizeKit(raw.kit)
  const samples = (Array.isArray(raw.samples) ? raw.samples : []).map((s) => {
    if (!s || !isSampleId(s.id) || typeof s.data !== 'string') throw new Error('The kit file is damaged.')
    const bytes = new Uint8Array(Buffer.from(s.data, 'base64'))
    if (createHash('sha256').update(bytes).digest('hex') !== s.id) {
      throw new Error('A sample in the kit file is damaged.')
    }
    return { id: s.id, name: typeof s.name === 'string' ? s.name : 'Sample', bytes }
  })

  const have = new Set(samples.map((s) => s.id))
  const missing = kitSampleIds(kit).filter((id) => !have.has(id))
  if (missing.length) throw new Error(`The kit file is missing ${missing.length} sample(s).`)
  return { kit, samples }
}
