import { randomUUID } from 'node:crypto'
import { builtInKit, isBuiltIn, kitSampleIds, sanitizeKit, type Kit } from '@shared/kit'
import type { LevoraDatabase } from '../db/database'

export class KitRepository {
  constructor(private readonly db: LevoraDatabase) {}

  /** The built-in kit first, then saved kits by name. */
  list(): Kit[] {
    const rows = this.db.all<{ data: string; updated_at: string }>('SELECT data, updated_at FROM kits ORDER BY name')
    const kits: Kit[] = []
    for (const row of rows) {
      try {
        kits.push({ ...sanitizeKit(JSON.parse(row.data)), updatedAt: row.updated_at })
      } catch {
        /* skip an unreadable row rather than hide every kit */
      }
    }
    return [builtInKit(), ...kits]
  }

  get(id: string): Kit | null {
    if (isBuiltIn({ id })) return builtInKit()
    return this.list().find((k) => k.id === id) ?? null
  }

  /** Saves a kit. A kit without an id, or a built-in one, is saved as a new kit. */
  save(input: unknown): Kit {
    const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
    const needsId = typeof raw.id !== 'string' || !raw.id || isBuiltIn({ id: raw.id as string })
    const kit = sanitizeKit({ ...raw, id: needsId ? randomUUID() : raw.id })
    const data = JSON.stringify({ ...kit, updatedAt: undefined })
    this.db.run(
      `INSERT INTO kits (id, name, data, updated_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at`,
      [kit.id, kit.name, data]
    )
    return this.get(kit.id)!
  }

  delete(id: string): void {
    if (isBuiltIn({ id })) throw new Error('The built-in kit cannot be deleted.')
    this.db.run('DELETE FROM kits WHERE id = ?', [id])
  }

  /** Names of kits that use a sample, to stop it being deleted while in use. */
  kitsUsingSample(sampleId: string): string[] {
    return this.list()
      .filter((k) => kitSampleIds(k).includes(sampleId))
      .map((k) => k.name)
  }
}
