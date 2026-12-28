import type { RemoteDevice, RemoteRole } from '@shared/remote'
import type { LevoraDatabase } from '../db/database'
import type { DeviceStore } from './remoteServer'

type Row = { id: string; name: string; role: RemoteRole; plays: number; paired_at: string; last_seen: string }
const toDevice = (r: Row): Omit<RemoteDevice, 'connected'> => ({
  id: r.id,
  name: r.name,
  role: r.role,
  plays: r.plays === 1,
  pairedAt: r.paired_at,
  lastSeen: r.last_seen
})

/** Paired phones. Only a hash of each phone's token is kept. */
export class DeviceRepository implements DeviceStore {
  /** lastSeen is written at most once a minute per phone, so a busy remote never floods storage. */
  private written = new Map<string, number>()

  constructor(private readonly db: LevoraDatabase) {}

  list(): Omit<RemoteDevice, 'connected'>[] {
    return this.db.all<Row>('SELECT id, name, role, plays, paired_at, last_seen FROM remote_devices ORDER BY paired_at').map(toDevice)
  }

  findByTokenHash(hash: string): Omit<RemoteDevice, 'connected'> | null {
    const row = this.db.all<Row>('SELECT id, name, role, plays, paired_at, last_seen FROM remote_devices WHERE token_hash = ?', [hash])[0]
    return row ? toDevice(row) : null
  }

  add(d: { id: string; name: string; role: RemoteRole; plays: boolean; tokenHash: string }): void {
    this.db.run('INSERT INTO remote_devices (id, name, role, plays, token_hash) VALUES (?, ?, ?, ?, ?)', [d.id, d.name, d.role, d.plays ? 1 : 0, d.tokenHash])
  }

  touch(id: string, at: string): void {
    const t = Date.parse(at)
    if (t - (this.written.get(id) ?? 0) < 60_000) return
    this.written.set(id, t)
    this.db.run('UPDATE remote_devices SET last_seen = ? WHERE id = ?', [at, id])
  }

  setRole(id: string, role: RemoteRole): void {
    if (role !== 'control' && role !== 'view') throw new Error('Unknown role.')
    this.db.run('UPDATE remote_devices SET role = ? WHERE id = ?', [role, id])
  }

  letPlay(id: string): void {
    this.db.run('UPDATE remote_devices SET plays = 1 WHERE id = ?', [id])
  }

  remove(id: string): void {
    this.db.run('DELETE FROM remote_devices WHERE id = ?', [id])
    this.written.delete(id)
  }
}
