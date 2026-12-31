import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Doze, Joint } from '../../src/renderer/src/audio/doze'

const node = () => { const to = new Set<unknown>(); return { to, connect: (d: unknown) => void to.add(d), disconnect: (d: unknown) => { if (!to.delete(d)) throw Error('not joined') } } }
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('costs nothing until it is played, and nothing again once it has rung out', () => {
  const out = node(), dest = {}
  let sounding = true
  const doze = new Doze(out as never, dest as never, () => (sounding ? null : 4))
  expect(out.to.size).toBe(0)
  doze.stir()
  expect(out.to.has(dest)).toBe(true)
  vi.advanceTimersByTime(60000)
  expect(out.to.has(dest)).toBe(true) // a note is still held
  sounding = false
  vi.advanceTimersByTime(4000)
  expect(out.to.has(dest)).toBe(true) // its echo is still heard
  vi.advanceTimersByTime(3000)
  expect(out.to.size).toBe(0)
  doze.stir()
  expect(out.to.has(dest)).toBe(true)
  doze.end()
  doze.end()
  expect(out.to.size).toBe(0)
})
it('keeps a part joined until it has faded, or is wanted again', () => {
  const from = node(), to = {}
  const joint = new Joint(from as never, to as never)
  joint.set(true)
  joint.set(false)
  joint.set(true)
  vi.advanceTimersByTime(2000)
  expect(from.to.has(to)).toBe(true)
  joint.set(false)
  expect(from.to.has(to)).toBe(true)
  vi.advanceTimersByTime(600)
  expect(from.to.size).toBe(0)
})
