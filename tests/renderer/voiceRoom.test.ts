import { describe, expect, it } from 'vitest'
import { MOST_COST, VoiceRoom, besideBand } from '../../src/renderer/src/audio/voiceRoom'

describe('Room for notes', () => {
  it('ends notes already let go first, oldest first, then the oldest held', () => {
    const room = new VoiceRoom(4)
    const cut: string[] = []
    const add = (name: string) => room.add(1, () => cut.push(name))
    const [, b, c] = ['a', 'b', 'c', 'd'].map(add)
    c.free()
    b.free()
    add('e')
    add('f')
    expect(cut).toEqual(['b', 'c'])
    add('g')
    expect(cut).toEqual(['b', 'c', 'a'])
    expect(room.load).toBe(4)
  })
  it('leaves everything alone while there is room, and forgets notes that ended', () => {
    const room = new VoiceRoom(2)
    let cut = 0
    for (let i = 0; i < 9; i++) room.add(1, () => cut++).gone()
    expect([cut, room.load]).toEqual([0, 0])
  })
  it('leaves the band its share: the fuller it plays, the fewer keys ring on', () => {
    expect([besideBand(0), besideBand(20)]).toEqual([MOST_COST, MOST_COST])
    expect(besideBand(50)).toBeCloseTo(22)
    expect(besideBand(500)).toBe(12)
    const room = new VoiceRoom(20)
    let cut = 0
    for (let i = 0; i < 18; i++) room.add(1, () => cut++)
    room.share(12)
    expect(cut).toBe(0)
    room.add(1, () => cut++)
    expect(room.load).toBe(12)
  })
  it('makes room at once when the sound breaks up, and gives it back slowly', () => {
    const room = new VoiceRoom(20)
    let cut = 0
    const add = () => room.add(1, () => cut++)
    room.tighten()
    for (let i = 0; i < 20; i++) add()
    expect(cut).toBe(0)
    room.tighten()
    expect([cut, room.load]).toEqual([6, 14])
    add()
    expect(room.load).toBe(14)
    for (let i = 0; i < 9; i++) room.tighten()
    expect(room.load).toBe(5)
    for (let i = 0; i < 240; i++) room.ease()
    for (let i = 0; i < 30; i++) add()
    expect(room.load).toBe(20)
  })
})
