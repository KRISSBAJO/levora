import { randomUUID } from 'node:crypto'
import {
  SANITIZE,
  builtInTemplates,
  isBuiltInTemplate,
  itemName,
  sanitizePerformance,
  type LibraryItem,
  type LibraryKind,
  type PerformanceRecord
} from '@shared/setlist'
import type { LevoraDatabase } from '../db/database'

const KINDS: readonly LibraryKind[] = ['song', 'setlist', 'template']
/** History kept: about a year of services. */
const MAX_PERFORMANCES = 5000

/** Songs, setlists and service templates: one table, validated on the way in and out. */
export class LibraryRepository {
  constructor(private readonly db: LevoraDatabase) {}

  private kind(k: unknown): LibraryKind {
    if (!KINDS.includes(k as LibraryKind)) throw new Error('Unknown library item kind.')
    return k as LibraryKind
  }

  list<K extends LibraryKind>(k: K): LibraryItem<K>[] {
    const kind = this.kind(k)
    const rows = this.db.all<{ data: string; updated_at: string }>(
      'SELECT data, updated_at FROM library WHERE kind = ? ORDER BY name COLLATE NOCASE',
      [kind]
    )
    const saved: LibraryItem<K>[] = []
    for (const row of rows) {
      try {
        saved.push({ ...(SANITIZE[kind](JSON.parse(row.data)) as LibraryItem<K>), updatedAt: row.updated_at })
      } catch {
        /* skip an unreadable row rather than hide everything */
      }
    }
    return kind === 'template' ? ([...builtInTemplates(), ...saved] as LibraryItem<K>[]) : saved
  }

  get<K extends LibraryKind>(k: K, id: string): LibraryItem<K> | null {
    return this.list(k).find((x) => x.id === id) ?? null
  }

  /** Saves an item. One without an id (or a built-in template) is saved as new. */
  save<K extends LibraryKind>(k: K, input: unknown): LibraryItem<K> {
    const kind = this.kind(k)
    const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
    const needsId = typeof raw.id !== 'string' || !raw.id || (kind === 'template' && isBuiltInTemplate(raw.id as string))
    const item = SANITIZE[kind]({ ...raw, id: needsId ? randomUUID() : raw.id })
    const data = JSON.stringify({ ...item, updatedAt: undefined })
    this.db.run(
      `INSERT INTO library (kind, id, name, data, updated_at) VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(kind, id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at`,
      [kind, item.id, itemName(kind, item), data]
    )
    return this.get(k, item.id)!
  }

  delete(k: LibraryKind, id: string): void {
    const kind = this.kind(k)
    if (kind === 'template' && isBuiltInTemplate(id)) throw new Error('Built-in templates cannot be deleted.')
    this.db.run('DELETE FROM library WHERE kind = ? AND id = ?', [kind, id])
  }

  listPerformances(): PerformanceRecord[] {
    return this.db
      .all<{ data: string }>('SELECT data FROM performances ORDER BY started_at DESC LIMIT ?', [MAX_PERFORMANCES])
      .map((r) => {
        try {
          return sanitizePerformance(JSON.parse(r.data))
        } catch {
          return null
        }
      })
      .filter((r): r is PerformanceRecord => r !== null)
  }

  addPerformance(input: unknown): void {
    const rec = sanitizePerformance(input)
    this.db.run('INSERT OR REPLACE INTO performances (id, started_at, data) VALUES (?, ?, ?)', [rec.id, rec.startedAt, JSON.stringify(rec)])
    this.db.run(
      `DELETE FROM performances WHERE id NOT IN (SELECT id FROM performances ORDER BY started_at DESC LIMIT ?)`,
      [MAX_PERFORMANCES]
    )
  }

  clearPerformances(): void {
    this.db.run('DELETE FROM performances')
  }
}
