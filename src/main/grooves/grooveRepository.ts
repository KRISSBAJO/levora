import { randomUUID } from 'node:crypto'
import { builtInGrooves } from '@shared/builtinGrooves'
import { isBuiltInGroove, sanitizeGroove, type Groove } from '@shared/groove'
import type { LevoraDatabase } from '../db/database'

export class GrooveRepository {
  constructor(private readonly db: LevoraDatabase) {}

  /** Built-in grooves first, then saved grooves by name. */
  list(): Groove[] {
    const rows = this.db.all<{ data: string; updated_at: string }>('SELECT data, updated_at FROM grooves ORDER BY name')
    const saved: Groove[] = []
    for (const row of rows) {
      try {
        saved.push({ ...sanitizeGroove(JSON.parse(row.data)), updatedAt: row.updated_at })
      } catch {
        /* skip an unreadable row rather than hide every groove */
      }
    }
    return [...builtInGrooves(), ...saved]
  }

  get(id: string): Groove | null {
    return this.list().find((g) => g.id === id) ?? null
  }

  /** Saves a groove. One without an id, or a built-in one, is saved as a new groove. */
  save(input: unknown): Groove {
    const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
    const needsId = typeof raw.id !== 'string' || !raw.id || isBuiltInGroove(raw.id as string)
    const groove = sanitizeGroove({ ...raw, id: needsId ? randomUUID() : raw.id })
    const data = JSON.stringify({ ...groove, updatedAt: undefined })
    this.db.run(
      `INSERT INTO grooves (id, name, data, updated_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at`,
      [groove.id, groove.name, data]
    )
    return this.get(groove.id)!
  }

  delete(id: string): void {
    if (isBuiltInGroove(id)) throw new Error('Built-in grooves cannot be deleted.')
    this.db.run('DELETE FROM grooves WHERE id = ?', [id])
  }
}
