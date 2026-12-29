import { describe, expect, it } from 'vitest'
import { SYNTHS, SYNTH_ID, type Shape, type SynthId } from '../../src/shared/band/synthPatches'
import { Synth, type SynthEvent } from '../../src/renderer/src/audio/synth.worklet.js'

const RATE = 48000
type Timed = SynthEvent extends infer E ? (E extends SynthEvent ? Omit<E, 'at'> & { at: number } : never) : never
function play(id: SynthId, events: Timed[], seconds: number, shape: Partial<Shape> = {}, cents = 0) {
  const synth = new Synth(RATE, SYNTHS[id], { glide: SYNTHS[id].glide ?? 0, ...shape })
  synth.cents = cents
  for (const e of events) synth.push({ ...e, at: Math.round(e.at * RATE) } as SynthEvent)
  const left = new Float32Array(Math.ceil((seconds * RATE) / 128) * 128)
  const right = new Float32Array(left.length)
  const ended: number[] = []
  for (let i = 0; i < left.length; i += 128) {
    synth.process(left.subarray(i, i + 128), right.subarray(i, i + 128), i)
    ended.push(...synth.ended)
    synth.ended = []
  }
  return { left, right, ended, voices: synth.voices.length }
}
const on = (id: number, midi: number, at = 0.01, velocity = 0.8): Timed => ({ type: 'on', id, midi, velocity, at })
const off = (id: number, at: number): Timed => ({ type: 'off', id, at })
const level = (x: Float32Array, from: number, to: number): number => {
  let s = 0
  for (let i = Math.round(from * RATE); i < to * RATE; i++) s += x[i] ** 2
  return Math.sqrt(s / ((to - from) * RATE))
}
const peak = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
/** How strongly one pitch is in it. */
const tone = (x: Float32Array, hz: number, from: number, length = 0.2): number => {
  let re = 0
  let im = 0
  const n = Math.round(length * RATE)
  const o = Math.round(from * RATE)
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)
    re += x[o + i] * w * Math.cos((2 * Math.PI * hz * i) / RATE)
    im += x[o + i] * w * Math.sin((2 * Math.PI * hz * i) / RATE)
  }
  return Math.hypot(re, im) / n
}
/** How rough the wave is: more for a brighter sound. */
const edge = (x: Float32Array, from: number, to: number): number => {
  const d = x.slice(1).map((v, i) => v - x[i])
  return level(d, from, to) / level(x, from, to)
}

describe('the synth', () => {
  it.each(SYNTH_ID)('%s sounds, stays within bounds, and goes quiet once let go', (id) => {
    const keys = [36, 48, 60, 64, 67, 72, 84, 96]
    if (id === 'pulse') keys.reverse() // One note at a time, and a bass belongs low.
    for (const extreme of [0, 1]) {
      const shape = { bright: extreme, attack: 0, release: 0, glide: extreme }
      const { left, right, ended, voices } = play(id, keys.flatMap((k, i) => [on(i, k, 0.01, 1), off(i, 0.8)]), 6, shape)
      expect(level(left, 0.2, 0.7)).toBeGreaterThan(0.004)
      expect(peak(left)).toBeLessThan(1.6)
      expect(peak(right)).toBeLessThan(1.6)
      expect(level(left, 5.5, 5.9)).toBeLessThan(1e-5)
      expect([...ended].sort()).toEqual(keys.map((_, i) => i))
      expect(voices).toBe(0)
    }
  })

  it('is louder and brighter for a harder touch', () => {
    for (const id of ['ballad', 'bright', 'crystal', 'fanfare'] as const) {
      const soft = play(id, [on(1, 60, 0.01, 0.3)], 0.6).left
      const hard = play(id, [on(1, 60, 0.01, 1)], 0.6).left
      expect(level(hard, 0.02, 0.5)).toBeGreaterThan(level(soft, 0.02, 0.5) * 1.4)
      expect(edge(hard, 0.02, 0.3)).toBeGreaterThan(edge(soft, 0.02, 0.3) * 1.1)
    }
  })

  it('answers its dials: brightness, a soft start, and ringing on', () => {
    const notes = [on(1, 60), off(1, 1)]
    const dark = play('analog', notes, 2, { bright: 0.1 }).left
    const light = play('analog', notes, 2, { bright: 0.9 }).left
    expect(edge(light, 0.6, 0.9)).toBeGreaterThan(edge(dark, 0.6, 0.9) * 1.5)
    const quick = play('fanfare', notes, 2).left
    const slow = play('fanfare', notes, 2, { attack: 0.9 }).left
    expect(level(slow, 0.02, 0.12)).toBeLessThan(level(quick, 0.02, 0.12) / 3)
    const long = play('fanfare', notes, 2, { release: 0.9 }).left
    expect(level(long, 1.5, 1.7)).toBeGreaterThan(level(quick, 1.5, 1.7) * 20)
  })

  it('slides a lead from key to key, and back to the key still held', () => {
    const { left, ended, voices } = play('glide', [on(1, 60), on(2, 67, 0.8), off(2, 1.8), off(1, 2.8)], 4)
    const [c, g] = [261.63, 392]
    expect(tone(left, c, 0.4)).toBeGreaterThan(tone(left, g, 0.4) * 5)
    expect(tone(left, g, 1.4)).toBeGreaterThan(tone(left, c, 1.4) * 5)
    expect(tone(left, c, 2.5)).toBeGreaterThan(tone(left, g, 2.5) * 5)
    expect(ended).toEqual([2, 1])
    expect(voices).toBe(0)
  })

  it('bends with the wheel', () => {
    const { left } = play('ballad', [on(1, 60)], 1, {}, 200)
    expect(tone(left, 293.66, 0.3)).toBeGreaterThan(tone(left, 261.63, 0.3) * 5)
  })

  it('lets a half pedal shorten the notes that die away', () => {
    const open = play('ballad', [on(1, 60)], 1.5).left
    const half = play('ballad', [on(1, 60), { type: 'damp', id: 1, lift: 0.4, at: 0.3 }], 1.5).left
    expect(level(half, 1, 1.2)).toBeLessThan(level(open, 1, 1.2) / 2)
    expect(level(half, 0.4, 0.5)).toBeGreaterThan(level(open, 0.4, 0.5) / 4)
  })

  it('takes back a note, sounding or still to come', () => {
    const { left, ended, voices } = play('analog', [on(1, 60), { type: 'cut', id: 1, at: 0.5 }, on(2, 72, 0.9), { type: 'cut', id: 2, at: 0.6 }], 1.5)
    expect(level(left, 0.4, 0.49)).toBeGreaterThan(0.005)
    expect(level(left, 0.7, 1.4)).toBeLessThan(1e-4)
    expect([...ended].sort()).toEqual([1, 2])
    expect(voices).toBe(0)
  })

  it('never plays more notes at once than it can keep up with, and forgets none', () => {
    const events = Array.from({ length: 60 }, (_, i) => [on(i, 40 + (i % 40), 0.01 + i * 0.02), off(i, 2)]).flat()
    for (const id of ['analog', 'ballad'] as const) {
      const { ended, voices } = play(id, events, 6)
      expect(new Set(ended).size).toBe(60)
      expect(ended).toHaveLength(60)
      expect(voices).toBe(0)
    }
  })
})
