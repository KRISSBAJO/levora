import { existsSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { KEYS, VELOCITIES } from '../../src/renderer/src/audio/concert/index'
import { levelFor, loudnessAt } from '../../src/renderer/src/audio/concertGrand'
import { mountCredits } from '../../website/credits.js'

describe('concert grand', () => {
  it('has every third key of the whole keyboard, at five loudness levels', () => {
    expect(KEYS.map((k) => k.midi)).toEqual(Array.from({ length: 30 }, (_, i) => 21 + i * 3))
    let size = 0
    for (const k of KEYS) {
      const file = `src/renderer/src/audio/concert/${k.midi}.ogg`
      expect(existsSync(file), file).toBe(true)
      size += statSync(file).size
      expect(k.levels).toHaveLength(VELOCITIES.length)
      expect(Math.abs(k.tune)).toBeLessThan(50)
      for (const [at, tail, end, fade] of k.levels) expect(at >= 0 && tail > 0.5 && end > tail && fade > 0).toBe(true)
    }
    expect(size).toBeLessThan(20e6)
  })
  it('a softer touch uses a softer recording, and loudness never jumps', () => {
    expect([0.1, 0.4, 0.6, 0.8, 1].map(levelFor)).toEqual([0, 1, 2, 3, 4])
    for (const k of KEYS) {
      let was = loudnessAt(k, 0.05)
      for (let v = 0.06; v <= 1; v += 0.01) {
        const is = loudnessAt(k, v)
        expect(is).toBeGreaterThanOrEqual(was - 0.35)
        expect(is - was).toBeLessThan(2.5)
        was = is
      }
    }
  })
  it('credits the recording as its licence asks', () => {
    const root = document.createElement('div')
    mountCredits(root)
    expect(root.textContent).toMatch(/Alexander Holm/)
    expect(root.innerHTML).toContain('https://archive.org/details/SalamanderGrandPianoV3')
    expect(root.textContent).toMatch(/Changed for Levora/)
  })
})
