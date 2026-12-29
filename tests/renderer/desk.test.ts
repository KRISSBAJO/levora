import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OwnSound } from '@shared/band/ownSounds'

const shelves = vi.hoisted(() => new Map<string, Map<string, { id: string }>>())
vi.mock('../../src/renderer/src/drum/libraryStore', () => ({
  libraryStore: (name: string) => {
    const m = shelves.get(name) ?? shelves.set(name, new Map()).get(name)!
    return { all: async () => [...m.values()], get: async (id: string) => m.get(id), set: async (id: string, v: { id: string }) => { m.set(id, v) }, delete: async (id: string) => { m.delete(id) } }
  }
}))
import { applyDesk, gatherDesk, openDesk } from '../../src/renderer/src/desk'

const tone = (id: string): OwnSound => ({ id, name: 'Our choir', made: '2026-12-28', takes: [{ midi: 57.2, rate: 48000, data: [Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i / 17) * 0.4)] }] })
const put = (shelf: string, x: { id: string }) => shelves.get(shelf)!.set(x.id, x)

beforeEach(() => {
  localStorage.clear()
  for (const m of shelves.values()) m.clear()
})

describe('What the window keeps, in a backup', () => {
  it('comes back whole on another computer, in place of what was there', async () => {
    localStorage.setItem('levora.keysStudio', '{"mine":[1]}')
    localStorage.setItem('levora.words.v1.Way Maker', 'edited')
    localStorage.setItem('levora.operator.a@b.c', 'password hash')
    localStorage.setItem('somebody-else', 'x')
    put('sounds', tone('own:h-1'))
    put('parts', { id: 'part-1' })
    const saved = await gatherDesk()
    expect(saved).not.toContain('password hash')
    expect(saved).not.toContain('somebody-else')

    localStorage.clear()
    for (const m of shelves.values()) m.clear()
    localStorage.setItem('levora.operator.me', 'mine')
    localStorage.setItem('levora.words.v1.Holy', 'old')
    put('sounds', tone('own:h-2'))
    put('parts', { id: 'part-2' })
    await applyDesk(saved)
    expect(localStorage.getItem('levora.words.v1.Way Maker')).toBe('edited')
    expect(localStorage.getItem('levora.words.v1.Holy')).toBeNull()
    expect(localStorage.getItem('levora.operator.me')).toBe('mine')
    expect([...shelves.get('parts')!.keys()]).toEqual(['part-1'])
    expect([...shelves.get('sounds')!.keys()]).toEqual(['own:h-1'])
    const back = shelves.get('sounds')!.get('own:h-1') as OwnSound
    const was = tone('own:h-1').takes[0].data[0]
    expect(Math.max(...back.takes[0].data[0].map((v, i) => Math.abs(v - was[i])))).toBeLessThan(2e-5)
    // Backed up again, it is the same to the last byte: nothing wears away.
    expect(JSON.parse(await gatherDesk()).sounds).toEqual(JSON.parse(saved).sounds)
  })

  it('changes nothing when a sound in it is damaged, and says so', async () => {
    put('sounds', tone('own:h-1'))
    const saved = JSON.parse(await gatherDesk())
    saved.sounds[0].takes[0].data[0].pcm = '!!'
    put('parts', { id: 'part-9' })
    const done = vi.fn(async () => undefined)
    await openDesk({ takeRestoredDesk: async () => JSON.stringify(saved), restoredDeskDone: done } as never)
    expect(done).toHaveBeenCalledWith('A sound in this backup is damaged.')
    expect([...shelves.get('parts')!.keys()]).toEqual(['part-9'])
  })
})
