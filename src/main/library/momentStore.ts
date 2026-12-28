import { readFileSync, rmSync } from 'node:fs'
import { open, rename, rm } from 'node:fs/promises'
import { sanitizeMoment, type Moment } from '@shared/moment'

/**
 * Keeps the band's place in one small file. Each save is forced to the disk
 * and swapped in whole, so a power cut leaves the last place or the one
 * before it, never half of one.
 */
export class MomentStore {
  private waiting: { moment: Moment | null } | null = null
  private working: Promise<void> | null = null
  private closed = false

  constructor(private readonly path: string) {}

  read(): Moment | null {
    try {
      return sanitizeMoment(JSON.parse(readFileSync(this.path, 'utf8')))
    } catch {
      return null
    }
  }

  /** Saves the place, or forgets it (null). Only the newest matters if saves pile up. */
  save(moment: Moment | null): Promise<void> {
    if (this.closed) return Promise.resolve()
    this.waiting = { moment }
    this.working ??= this.work().finally(() => {
      this.working = null
    })
    return this.working
  }

  private async work(): Promise<void> {
    while (this.waiting && !this.closed) {
      const { moment } = this.waiting
      this.waiting = null
      if (!moment) {
        await rm(this.path, { force: true })
        continue
      }
      const tmp = this.path + '.tmp'
      const file = await open(tmp, 'w')
      try {
        await file.writeFile(JSON.stringify(moment))
        await file.sync()
      } finally {
        await file.close()
      }
      if (!this.closed) await rename(tmp, this.path)
    }
  }

  /** Levora was closed on purpose: there is nothing to come back to. */
  close(): void {
    this.closed = true
    try {
      rmSync(this.path, { force: true })
    } catch {
      /* Worst case, the next start offers to resume. */
    }
  }
}
