import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { MomentStore } from '../../src/main/library/momentStore'
import { ago, isFresh, sanitizeMoment, type Moment } from '../../src/shared/moment'

const moment = (over: Partial<Moment> = {}): Moment => ({
  at: Date.now(), setlistId: 's', slot: 1, title: 'Song', sections: [{ name: 'Verse', bars: 8, intensity: 2 }, { name: 'Chorus', bars: 8, intensity: 4 }],
  section: 1, bar: 3, bpm: 72, feel: 'worship', intensity: 4, repeat: false, shift: 0, rehearsal: null, pad: null, screen: '', stageMode: false, ...over
})
let dir: string
let path: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'levora-place-')); path = join(dir, 'place.json') })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('keeps the newest place when saves pile up, and leaves no half-written file', async () => {
  const store = new MomentStore(path)
  await Promise.all(Array.from({ length: 30 }, (_, i) => store.save(moment({ bar: i + 1 }))))
  expect(new MomentStore(path).read()?.bar).toBe(30)
  expect(existsSync(path + '.tmp')).toBe(false)
})
it('forgets it when the music stops, or when Levora is closed on purpose', async () => {
  const store = new MomentStore(path)
  await store.save(moment())
  await store.save(null)
  expect(store.read()).toBeNull()
  void store.save(moment())
  store.close()
  await store.save(moment())
  await new Promise((r) => setTimeout(r, 60))
  expect(new MomentStore(path).read()).toBeNull()
})
it('never trusts a damaged file', () => {
  for (const text of ['', '{"at":1', 'null', '[]', '{"at":5,"sections":[]}']) {
    writeFileSync(path, text)
    expect(new MomentStore(path).read()).toBeNull()
  }
  expect(sanitizeMoment({ at: 1, sections: [{}], section: 99, bpm: 9999, pad: { tonic: 40 }, screen: 'x' }))
    .toMatchObject({ section: 0, bpm: 260, pad: { tonic: 11, minor: false }, screen: '', title: '' })
  writeFileSync(path, JSON.stringify(moment()))
  expect(new MomentStore(path).read()).toEqual(JSON.parse(readFileSync(path, 'utf8')))
})
it('is only for this service', () => {
  const now = Date.now()
  expect([isFresh(moment({ at: now - 60_000 }), now), isFresh(moment({ at: now - 4 * 3600_000 }), now)]).toEqual([true, false])
  expect([ago(now, now), ago(now - 60_000, now), ago(now - 7 * 60_000, now), ago(now - 7200_000, now)]).toEqual(['just now', '1 minute ago', '7 minutes ago', '2 hours ago'])
})
