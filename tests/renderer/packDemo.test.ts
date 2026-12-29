import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORE } from '@shared/packs/store'
import { builtInKit, type Kit } from '@shared/kit'
import { PackDemo, demoSteps } from '../../src/renderer/src/market/packDemo'
import type { TickSource } from '../../src/renderer/src/audio/timer'

/** A clock moved by hand, and an engine that only writes down what it is asked for. */
function rig() {
  let now = 0
  const pumps = new Set<() => void>()
  const ticks = (): TickSource => {
    let mine: (() => void) | null = null
    return {
      start: (cb: () => void) => { mine = cb; pumps.add(cb) },
      stop: () => { if (mine) pumps.delete(mine) },
      dispose: () => { if (mine) pumps.delete(mine) }
    } as unknown as TickSource
  }
  const church = { ...builtInKit(), id: 'ours', name: 'Ours' }
  let kit: Kit = church
  let silenced: ((n: null) => void) | undefined
  const log = { drums: [] as { sound: string; at: number }[], bass: 0, keys: 0, kits: [] as string[] }
  const out = {
    now: () => now, ensureRunning: vi.fn(async () => undefined), idle: vi.fn(), stopAll: vi.fn(() => silenced?.(null)),
    trigger: (sound: string, at: number) => log.drums.push({ sound, at }),
    playBass: () => { log.bass++ },
    playHand: () => { log.keys++; return { release: () => undefined } },
    moveHand: vi.fn(), restHand: vi.fn(), getKit: () => kit,
    setKit: async (k: Kit) => { kit = k; log.kits.push(k.name) },
    prepareHand: vi.fn(async () => undefined), prepareConcert: vi.fn(async () => undefined),
    setHandLayers: vi.fn(), setHandKnob: vi.fn(), setHandEcho: vi.fn(), setHandLevel: vi.fn(),
    onKeyNote: (l: (n: null) => void) => { silenced = l; return () => { silenced = undefined } }
  }
  const demo = new PackDemo(out as never, ticks)
  const run = (seconds: number): void => {
    for (let i = 0; i < seconds * 40; i++) { now += 0.025; for (const p of [...pumps]) p() }
  }
  return { demo, out, log, run, kit: () => kit, panic: () => silenced?.(null) }
}
const fetch = async (): Promise<ArrayBuffer> => new ArrayBuffer(0)
beforeEach(() => { vi.spyOn(Math, 'random').mockReturnValue(0.4) })
afterEach(() => { vi.restoreAllMocks() })

describe('Hearing a pack', () => {
  it('plays every kit, groove and sound of every pack', () => {
    for (const pack of STORE) {
      const heard = new Set(demoSteps(pack, null).flatMap((s) => [s.kit?.id, s.groove?.id, s.sound?.id]))
      for (const part of [...pack.kits, ...pack.grooves, ...pack.sounds]) expect(heard.has(part.id), part.name).toBe(true)
    }
  })
  it('plays every pack from start to finish with nothing missing', async () => {
    for (const pack of STORE) {
      const r = rig()
      await r.demo.play(pack, null, fetch)
      const seen = new Set<string>()
      r.demo.subscribe(() => r.demo.getSnapshot()?.now.forEach((id) => seen.add(id)))
      r.run(130)
      for (const part of [...pack.kits, ...pack.grooves, ...pack.sounds]) expect(seen.has(part.id), `${pack.name}: ${part.name}`).toBe(true)
      if (pack.kits.length || pack.grooves.length) expect(r.log.drums.length, pack.name).toBeGreaterThan(50)
      else expect(r.log.drums, pack.name).toEqual([])
      if (pack.sounds.length) expect(r.log.keys, pack.name).toBeGreaterThan(20)
      r.demo.dispose()
    }
  }, 60_000)
  it('plays one part by itself', async () => {
    const r = rig()
    await r.demo.play(STORE[0], STORE[0].sounds[1].id, fetch)
    r.run(12)
    expect(r.log.drums).toEqual([])
    expect(r.log.keys).toBeGreaterThan(5)
    expect(r.demo.getSnapshot()?.now).toEqual([STORE[0].sounds[1].id])
    r.demo.dispose()
  })
  it('gives the church its own kit back when it stops', async () => {
    const r = rig()
    await r.demo.play(STORE[0], null, fetch)
    r.run(4)
    expect(r.kit().name).toBe('Lagos Bright')
    r.demo.stop()
    expect(r.kit().name).toBe('Ours')
    expect(r.demo.getSnapshot()).toBeNull()
    const n = r.log.drums.length + r.log.keys
    r.run(4)
    expect(r.log.drums.length + r.log.keys).toBe(n)
  })
  it('ends at once on Panic', async () => {
    const r = rig()
    await r.demo.play(STORE[0], null, fetch)
    r.run(3)
    r.panic()
    expect(r.demo.getSnapshot()).toBeNull()
    expect(r.kit().name).toBe('Ours')
  })
  it('keeps the church’s kit when one pack is switched for another, even while loading', async () => {
    const r = rig()
    await r.demo.play(STORE[0], null, fetch)
    r.run(2)
    const a = r.demo.play(STORE[1], null, fetch)
    const b = r.demo.play(STORE[2], null, fetch)
    await Promise.all([a, b])
    r.run(2)
    expect(r.demo.getSnapshot()?.pack).toBe(STORE[2].id)
    expect(r.kit().name).toBe('Gospel Room')
    r.demo.stop()
    expect(r.kit().name).toBe('Ours')
  })
})
