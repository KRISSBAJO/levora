import { describe, expect, it } from 'vitest'
import { HAND_SECONDS, Pace, fresh, turnTo, type Turned } from '../../src/renderer/src/words/follower'

const pages = [{ text: 'a', start: true }, { text: 'b', start: false }, { text: 'c', start: true }]
const free = fresh()
const heard = (page: number, more = {}): Parameters<typeof turnTo>[0] => ({ page, sure: 0.97, left: 6, at: 0, singing: true, ...more })

describe('when the slide turns by itself', () => {
  it('goes where the singers are, when it is sure', () => {
    expect(turnTo(heard(2), 0, pages, free, 100)).toEqual({ page: 2, early: false })
    expect(turnTo(heard(0), -1, pages, free, 100)).toEqual({ page: 0, early: false })
    expect(turnTo(heard(2, { sure: 0.6 }), 0, pages, free, 100)).toBeNull()
    expect(turnTo(heard(2, { singing: false }), 0, pages, free, 100)).toBeNull()
  })
  it('turns on the last words of a slide, but not at the end of a part', () => {
    expect(turnTo(heard(0, { left: 0 }), 0, pages, free, 100)).toEqual({ page: 1, early: true })
    expect(turnTo(heard(0, { left: 1 }), 0, pages, free, 100)).toBeNull()
    expect(turnTo(heard(1, { left: 0 }), 1, pages, free, 100)).toBeNull()
    expect(turnTo(heard(0, { left: 0 }), 0, pages, { ...free, shown: 98 }, 100)).toBeNull()
    expect(turnTo(heard(2, { left: 0 }), 2, pages, free, 100)).toBeNull()
  })
  it('does not flick back to a slide it left early, unless the singers stay on it', () => {
    const t: Turned = { ...free, early: { from: 0, at: 100 } }
    expect(turnTo(heard(0, { left: 0 }), 1, pages, t, 103)).toBeNull()
    expect(turnTo(heard(0), 1, pages, t, 110)).toEqual({ page: 0, early: false })
  })
  it('goes back to the chorus on its last word, once it was sung again', () => {
    const t: Turned = { ...free, after: new Map([[1, 0]]) }
    expect(turnTo(heard(1, { left: 0 }), 1, pages, t, 100)).toEqual({ page: 0, early: true })
    expect(turnTo(heard(1, { left: 0 }), 1, pages, { ...free, after: new Map([[1, 1]]) }, 100)).toBeNull()
  })
  it('never turns against a hand', () => {
    expect(turnTo(heard(2), 0, pages, { ...free, hand: 100 }, 100 + HAND_SECONDS - 0.1)).toBeNull()
    expect(turnTo(heard(2), 0, pages, { ...free, hand: 100 }, 101 + HAND_SECONDS)).not.toBeNull()
  })
  it('learns the pace, so the last word is known before it is heard', () => {
    const p = new Pace()
    for (let i = 0; i <= 18; i++) p.hear(heard(0, { left: 20 - i }), 95 + i * 0.5)
    expect(p.left(104)).toBeCloseTo(2, 1)
    expect(p.left(104.5)).toBeLessThan(1.15)
    // A held word is still the same word, and a prayer does not count.
    p.hear(heard(0, { left: 2 }), 104.4)
    p.hear(heard(1, { singing: false }), 104.5)
    expect(p.left(104.5)).toBeLessThan(1.15)
  })
})
