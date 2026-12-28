import { beforeEach, describe, expect, it } from 'vitest'
import type { HandBeat } from '../../src/renderer/src/audio/handRig'
import { HandPlayer } from '../../src/renderer/src/audio/handPlayer'

let now: number
let played: { midi: number; at: number; scene?: string }[]
let sounding: number
let beats: HandBeat[]
let ticking: boolean
let player: HandPlayer
let run: (until: number) => void

beforeEach(() => {
  now = 10
  played = []
  sounding = 0
  beats = []
  ticking = false
  let tick = (): void => {}
  player = new HandPlayer(
    {
      now: () => now,
      playHand: (_s, midi, _v, delay = 0, _l, scene) => {
        played.push({ midi, at: now + delay, scene })
        sounding++
        return { release: () => { sounding-- } }
      },
      moveHand: (b) => { beats.push(b) },
      restHand: () => {}
    },
    () => ({ length: 0.5, perBar: 4, compound: false }),
    { start: (cb) => { tick = cb; ticking = true }, stop: () => { ticking = false } }
  )
  run = (until) => { while (now < until) { if (ticking) tick(); now += 0.02 } }
})
const band = (time: number, beat: number): HandBeat => ({ time, length: 0.6, bar: 1, beat, perBar: 4, compound: false })
const press = (...midi: number[]) => midi.map((m) => player.add(0, 's', 'piano', 'ripple', m, 0.8))

describe('HandPlayer', () => {
  it('without the band, starts with the first key and keeps exact sixteenths', () => {
    player.need(true)
    run(11.013) // idling: its own time is running
    player.begin()
    press(60, 64)
    const start = now
    run(start + 2)
    expect(played[0].midi).toBe(60)
    expect(played[0].at - start).toBeLessThan(0.03)
    expect(played.length).toBeGreaterThanOrEqual(15)
    played.slice(1).forEach((n, i) => expect(n.at - played[i].at).toBeCloseTo(0.125, 6))
    expect(beats.at(-1)!.length).toBe(0.5)
  })

  it('plays on the band\'s beats, and only once each', () => {
    player.need(true)
    player.bandBeat(band(10.06, 1))
    press(60)
    let next = 10.66
    for (let b = 2; b < 9; b++) {
      run(next - 0.11)
      player.bandBeat(band(next, ((b - 1) % 4) + 1))
      next += 0.6
    }
    run(next - 0.1)
    expect(played).toHaveLength(32)
    played.forEach((n, i) => expect(n.at).toBeCloseTo(10.06 + i * 0.15, 6))
    expect(beats).toHaveLength(8)
  })

  it('joins the band when it starts, without playing over itself, and carries on after', () => {
    player.need(true)
    press(60)
    run(10.8)
    const at = 10.93
    player.bandBeat(band(at, 1))
    run(at + 0.45)
    const after = played.filter((n) => n.at >= at - 1e-6).map((n) => n.at)
    after.slice(0, 4).forEach((t, i) => expect(t).toBeCloseTo(at + i * 0.15, 6))
    played.slice(1).forEach((n, i) => expect(n.at - played[i].at).toBeGreaterThan(0.009))
    player.bandBeat(null)
    run(13)
    expect(played.at(-1)!.at).toBeGreaterThan(12.8)
  })

  it('a chord set for a beat takes over exactly there, and a late one catches its step', () => {
    player.need(true)
    const old = press(60)
    player.bandBeat(band(10.1, 1))
    run(10.58)
    player.bandBeat(band(10.7, 2))
    const wait = 10.7 - now
    old[0].release(wait)
    player.add(0, 's', 'piano', 'ripple', 62, 0.8, wait)
    run(10.95)
    for (const n of played) expect(n.midi).toBe(n.at < 10.69 ? 60 : 62)
    expect(played.some((n) => Math.abs(n.at - 10.7) < 1e-6)).toBe(true)
    // By hand, 30 ms behind the step at 11.0: heard at once, not a sixteenth later.
    run(11.03)
    played = []
    player.add(1, 's', 'piano', 'pulse', 40, 0.8)
    run(11.05)
    expect(played.filter((n) => n.midi === 40)).toHaveLength(1)
  })

  it('stops with the keys, letting every note go', () => {
    player.need(true)
    const keys = press(60, 64, 67)
    run(11)
    keys.forEach((k) => k.release())
    const n = played.length
    run(12)
    expect(played).toHaveLength(n)
    expect(sounding).toBe(0)
  })

  it('a pattern held through a change of scene plays on in its own sound, then the clock rests', () => {
    player.need(true)
    const keys = press(60)
    run(10.5)
    player.need(false)
    run(11)
    expect(played.at(-1)!.at).toBeGreaterThan(10.8)
    expect(played.at(-1)!.scene).toBe('s')
    keys[0].release()
    run(11.5)
    expect(ticking).toBe(false)
    expect(sounding).toBe(0)
  })

  it('keeps going when a new audio device starts its clock from zero', () => {
    player.need(true)
    press(60)
    run(11)
    now = 0.1
    played = []
    run(1.1)
    expect(played.length).toBeGreaterThan(5)
  })

  it('does not rush to catch up after a stall', () => {
    player.need(true)
    press(60)
    run(10.5)
    now = 14
    played = []
    run(14.3)
    expect(played.length).toBeLessThan(5)
    expect(played.every((n) => n.at >= 14)).toBe(true)
  })
})
