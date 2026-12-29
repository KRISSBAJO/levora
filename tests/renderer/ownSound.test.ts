import { describe, expect, it } from 'vitest'
import { LONGEST, cut, edges, findNote } from '../../src/renderer/src/audio/ownSound'

const RATE = 44100
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)
/** A plucked string with quiet before and after. */
function pluck(midi: number, seconds = 2, quiet = 0.4): Float32Array {
  const x = new Float32Array(Math.round(RATE * (seconds + quiet * 2)))
  for (let i = 0; i < seconds * RATE; i++) for (let h = 1; h < 8; h++) x[i + Math.round(quiet * RATE)] += (Math.sin((2 * Math.PI * hz(midi) * h * i) / RATE) / h) * Math.exp((-i / RATE) * (0.5 + h * 0.3)) * 0.3
  return x
}

describe('A sound of your own', () => {
  it('hears the note, low, high and out of tune', () => {
    for (const midi of [33, 45, 60, 67.3, 84]) expect(findNote(pluck(midi).subarray(Math.round(0.4 * RATE)), RATE)).toBeCloseTo(midi, 1)
  })
  it('does not make up a note for noise', () => {
    let seed = 1
    const noise = Float32Array.from({ length: RATE }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5)
    expect(findNote(noise, RATE)).toBeNull()
  })
  it('trims the quiet around it and never keeps too much', () => {
    const [from, to] = edges(pluck(60), RATE)
    expect(from).toBeCloseTo(0.4, 1)
    expect(to).toBeCloseTo(2.4, 1)
    const long = new Float32Array(RATE * 20).fill(0.3)
    const [a, b] = edges(long, RATE)
    expect(b - a).toBeLessThanOrEqual(LONGEST)
  })
  it('cuts every channel to the same length', () => {
    const x = pluck(60)
    const out = cut([x, x.map((v) => v * 0.5)], RATE, 0.5, 1.5)
    expect(out).toHaveLength(2)
    for (const c of out) expect(c.length / RATE).toBeCloseTo(1, 1)
    // Two channels with the same in them are kept as one.
    expect(cut([x, x], RATE, 0.5, 1.5)).toHaveLength(1)
  })
})
