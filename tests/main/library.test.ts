import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LevoraDatabase } from '../../src/main/db/database'
import { LibraryRepository } from '../../src/main/library/libraryRepository'
import { builtInTemplates, createSetlist, createSong, songItem, type PerformanceRecord } from '@shared/setlist'

let dir: string
let db: LevoraDatabase
let repo: LibraryRepository

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'levora-library-'))
  db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
  repo = new LibraryRepository(db)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const record = (title: string, startedAt: string): PerformanceRecord => ({
  id: title + startedAt,
  songId: '',
  title,
  setlistId: '',
  setlistName: '',
  startedAt,
  seconds: 200,
  bars: 60,
  bpm: 72,
  endedBy: 'ending'
})

describe('LibraryRepository', () => {
  it('stores songs and setlists by kind, sorted by name, and survives a reopen', async () => {
    const b = repo.save('song', createSong('', 'Way Maker'))
    const a = repo.save('song', createSong('', 'Imela'))
    expect(a.id).toMatch(/[0-9a-f-]{36}/)
    const s = repo.save('setlist', { ...createSetlist('', 'Sunday'), items: [songItem(a.id), songItem(b.id)] })
    expect(repo.list('song').map((x) => x.title)).toEqual(['Imela', 'Way Maker'])
    expect(repo.list('setlist')).toHaveLength(1)

    repo.save('song', { ...a, bpm: 80 })
    expect(repo.get('song', a.id)!.bpm).toBe(80)
    expect(repo.list('song')).toHaveLength(2)

    db.close()
    db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
    repo = new LibraryRepository(db)
    expect(repo.get('setlist', s.id)!.items.map((i) => i.songId)).toEqual([a.id, b.id])
    repo.delete('song', b.id)
    expect(repo.list('song').map((x) => x.title)).toEqual(['Imela'])
  })

  it('lists the built-in templates first; they cannot be changed or deleted', () => {
    const builtIns = builtInTemplates()
    expect(repo.list('template').map((t) => t.id)).toEqual(builtIns.map((t) => t.id))
    expect(() => repo.delete('template', builtIns[0].id)).toThrow()
    const copy = repo.save('template', { ...builtIns[0], name: 'Our Sunday' })
    expect(copy.id).not.toBe(builtIns[0].id)
    expect(repo.list('template')).toHaveLength(builtIns.length + 1)
    expect(repo.list('template').find((t) => t.id === builtIns[0].id)!.name).toBe('Sunday service')
  })

  it('rejects unknown kinds and repairs bad data', () => {
    expect(() => repo.list('kit' as never)).toThrow()
    const song = repo.save('song', { id: '', title: 'x', bpm: 9999, sections: [{ name: 'V', bars: 500, repeats: -2 }] } as never)
    expect(song.bpm).toBe(260)
    expect(song.sections[0]).toMatchObject({ bars: 64, repeats: 1, transition: 'none', hold: false })
  })

  it('keeps the performance history newest first', () => {
    repo.addPerformance(record('Imela', '2026-12-20T10:00:00.000Z'))
    repo.addPerformance(record('Way Maker', '2026-12-21T10:00:00.000Z'))
    expect(repo.listPerformances().map((r) => r.title)).toEqual(['Way Maker', 'Imela'])
    repo.clearPerformances()
    expect(repo.listPerformances()).toEqual([])
  })
})
