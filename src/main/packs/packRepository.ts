import { sanitizeRecord, type PackRecord } from '@shared/packs/pack'
import type { LevoraDatabase } from '../db/database'

/** Packs added to or made on this computer. Their kits and grooves are saved with all the others. */
export class PackRepository {
  constructor(private readonly db: LevoraDatabase) {}

  list(): PackRecord[] {
    const out: PackRecord[] = []
    for (const row of this.db.all<{ data: string }>('SELECT data FROM packs ORDER BY at DESC')) {
      try {
        out.push(sanitizeRecord(JSON.parse(row.data)))
      } catch {
        /* skip an unreadable row rather than hide every pack */
      }
    }
    return out
  }

  save(input: unknown): PackRecord {
    const record = sanitizeRecord(input)
    this.db.run('INSERT OR REPLACE INTO packs (id, at, data) VALUES (?, ?, ?)', [record.id, record.at, JSON.stringify(record)])
    return record
  }

  delete(id: string): void {
    this.db.run('DELETE FROM packs WHERE id = ?', [String(id)])
  }
}
