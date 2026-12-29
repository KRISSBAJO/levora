import { describe, expect, it } from 'vitest'
import { VoiceRoom } from '../../src/renderer/src/audio/voiceRoom'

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
})
