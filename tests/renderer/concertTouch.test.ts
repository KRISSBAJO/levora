import { existsSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { KEY_UP, PEDAL, SECONDS, STRING_UP } from '../../src/renderer/src/audio/concert/touch'
import { amount, keyUp, pedalNoise, stringUp } from '../../src/renderer/src/audio/concertTouch'
import { pickupCurve } from '../../src/renderer/src/audio/handVoices'
import { halfFall } from '../../src/renderer/src/audio/liveVoice'
import { Strings } from '../../src/renderer/src/audio/strings.worklet.js'

const RATE = 48000
/** Plays a burst into the strings, and gives how loud they are over each tenth of a second. */
function ring(set: (s: Strings) => void, change: Record<number, (s: Strings) => void> = {}, seconds = 1.5, hz = 261.63): number[] {
  const s = new Strings(RATE)
  set(s)
  const loud: number[] = []
  let sum = 0
  for (let b = 0; b < (seconds * RATE) / 128; b++) {
    change[b]?.(s)
    const input = new Float32Array(128).map((_, i) => (b < 75 ? 0.3 * Math.sin((2 * Math.PI * hz * (b * 128 + i)) / RATE) : 0))
    const left = new Float32Array(128), right = new Float32Array(128)
    s.process(input, left, right)
    for (const v of left) sum += v * v
    if (b % 37 === 36) { loud.push(Math.sqrt(sum / (37 * 128))); sum = 0 }
  }
  return loud
}

describe('concert grand touch', () => {
  it('has every small sound inside its file', () => {
    const file = 'src/renderer/src/audio/concert/touch.ogg'
    expect(existsSync(file)).toBe(true)
    expect(statSync(file).size).toBeLessThan(1.5e6)
    const clips = [...KEY_UP.map(([, ...c]) => c), ...STRING_UP.map(([, ...c]) => c), ...PEDAL.down, ...PEDAL.up]
    for (const [at, length, gain] of clips) expect(at >= 0 && length > 0.2 && at + length <= SECONDS && gain > 0).toBe(true)
  })
  it('keeps them far under the notes, and quieter the longer a key was held', () => {
    for (let m = 21; m <= 108; m++) {
      expect(keyUp(m, 1, 0).gain).toBeLessThan(0.02)
      expect(keyUp(m, 0.7, 4).gain).toBeLessThan(keyUp(m, 0.7, 0).gain)
      const s = stringUp(m, 1, 0)
      if (m > 88) expect(s).toBeNull()
      else expect(s!.gain).toBeLessThan(0.05)
    }
    expect(stringUp(60, 0.7, 12)).toBeNull()
    expect(pedalNoise(true, 0).clip).not.toEqual(pedalNoise(true, 1).clip)
    expect([amount(0), amount(0.5), amount(1)]).toEqual([0, 1, 4])
  })
  it('strings answer while the pedal is down, and stop when it comes up', () => {
    const down = ring((s) => { s.lift = 1 })
    expect(down[2]).toBeGreaterThan(1e-5)
    // Heard under the note, never over it.
    expect(Math.max(...down)).toBeLessThan(0.05)
    const lifted = ring((s) => { s.lift = 1 }, { 150: (s) => { s.lift = 0 } })
    expect(lifted[3]).toBeGreaterThan(1e-5)
    expect(lifted.at(-1)!).toBeLessThan(down.at(-1)! / 100)
    const half = ring((s) => { s.lift = 0.5 })
    expect(half[6]).toBeLessThan(down[6] / 3)
    expect(half[3]).toBeGreaterThan(lifted.at(-1)!)
  })
  it('a held key rings in sympathy with its octave, and nothing rings with every damper down', () => {
    const none = ring(() => {})
    const octave = ring((s) => s.key(48, true))
    const stranger = ring((s) => s.key(49, true))
    expect(octave[4]).toBeGreaterThan(none[4] * 20)
    expect(octave[4]).toBeGreaterThan(stranger[4] * 5)
  })
  it('falls silent and rests by itself', () => {
    const s = new Strings(RATE)
    s.lift = 1
    const l = new Float32Array(128), r = new Float32Array(128)
    s.process(new Float32Array(128).fill(0.5), l, r)
    for (let i = 0; i < 20000 && !s.quiet; i++) s.process(undefined, l, r)
    expect(s.quiet).toBe(true)
    expect(s.re.every((v) => v === 0)).toBe(true)
  })
  it('a half pedal lets notes go slower the further down it is', () => {
    const falls = [0, 0.25, 0.5, 0.75, 1].map((l) => halfFall(l, 60))
    expect(falls).toEqual([...falls].sort((a, b) => a - b))
    expect(falls[0]).toBeLessThan(0.1)
    expect(falls[4]).toBeGreaterThan(4)
  })
  it('the vintage electric is round when soft and barks when hard', () => {
    const curve = pickupCurve()
    const second = (swing: number): number => {
      const h = [1, 2].map((n) => {
        let a = 0, b = 0
        for (let i = 0; i < 512; i++) {
          const t = (2 * Math.PI * i) / 512, y = curve[Math.round((swing * Math.sin(t) + 1) * 2048)]
          a += y * Math.cos(n * t)
          b += y * Math.sin(n * t)
        }
        return Math.hypot(a, b)
      })
      return h[1] / h[0]
    }
    expect(second(0.07)).toBeLessThan(0.05)
    expect(second(0.7)).toBeGreaterThan(0.4)
  })
})
