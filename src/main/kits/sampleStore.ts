import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSampleId, type SampleInfo } from '@shared/kit'
import { parseWav } from '@shared/wav'
import type { LevoraDatabase } from '../db/database'

export const MAX_SAMPLE_BYTES = 64 * 1024 * 1024

interface SampleRow extends Record<string, unknown> {
  id: string
  name: string
  bytes: number
  duration: number
  sample_rate: number
  channels: number
}

const toInfo = (r: SampleRow): SampleInfo => ({
  id: r.id,
  name: r.name,
  bytes: r.bytes,
  durationSeconds: r.duration,
  sampleRate: r.sample_rate,
  channels: r.channels
})

/**
 * Imported WAV files. Each is stored once under its SHA-256, so importing the
 * same file twice, or the same file in two kits, costs no extra space, and an
 * exported kit can be checked byte for byte on import.
 */
export class SampleStore {
  constructor(
    private readonly db: LevoraDatabase,
    private readonly dir: string
  ) {
    mkdirSync(dir, { recursive: true })
  }

  static hash(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex')
  }

  private pathOf(id: string): string {
    if (!isSampleId(id)) throw new Error('Invalid sample id')
    return join(this.dir, `${id}.wav`)
  }

  /** Validates and stores a WAV file. Throws a readable error for bad files. */
  import(name: string, bytes: Uint8Array): SampleInfo {
    if (bytes.byteLength > MAX_SAMPLE_BYTES) {
      throw new Error(`"${name}" is larger than ${MAX_SAMPLE_BYTES / 1024 / 1024} MB.`)
    }
    const wav = parseWav(bytes)
    const id = SampleStore.hash(bytes)
    const existing = this.get(id)
    if (existing && existsSync(this.pathOf(id))) return existing

    const file = this.pathOf(id)
    const tmp = file + '.tmp'
    writeFileSync(tmp, bytes)
    renameSync(tmp, file)

    const cleanName = name.replace(/\.wav$/i, '').trim().slice(0, 120) || 'Sample'
    this.db.run(
      `INSERT INTO samples (id, name, bytes, duration, sample_rate, channels) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name`,
      [id, cleanName, bytes.byteLength, wav.durationSeconds, wav.sampleRate, wav.channels]
    )
    return this.get(id)!
  }

  get(id: string): SampleInfo | null {
    const row = this.db.all<SampleRow>('SELECT * FROM samples WHERE id = ?', [id])[0]
    return row ? toInfo(row) : null
  }

  list(): SampleInfo[] {
    return this.db.all<SampleRow>('SELECT * FROM samples ORDER BY created_at DESC, name').map(toInfo)
  }

  read(id: string): Uint8Array {
    const path = this.pathOf(id)
    if (!existsSync(path)) throw new Error('Sample file is missing from the library.')
    return readFileSync(path)
  }

  delete(id: string): void {
    const path = this.pathOf(id)
    this.db.run('DELETE FROM samples WHERE id = ?', [id])
    if (existsSync(path)) unlinkSync(path)
  }
}
