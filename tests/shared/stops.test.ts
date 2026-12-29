import { describe, expect, it } from 'vitest'
import { STOPS, barsOf, flipStop, hasStop, madeStops, ranksOf } from '../../src/shared/band/stops'
import { newLayer, readScene } from '../../src/shared/band/handPanel'

describe('organ stops', () => {
  it('leaves the organs sounding as they did until a tab is pressed', () => {
    expect(barsOf(madeStops('organ'))).toEqual([8, 6, 8, 6, 0, 3, 0, 0, 2])
    expect(ranksOf(madeStops('pipes'))).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0])
  })
  it('adds and takes away one rank at a time, and all of them can be off', () => {
    let on = madeStops('pipes')
    on = flipStop(on, 3)
    expect(hasStop(on, 3)).toBe(true)
    expect(ranksOf(on).filter(Boolean)).toHaveLength(2)
    for (let i = 0; i < STOPS.length; i++) if (hasStop(on, i)) on = flipStop(on, i)
    expect(on).toBe(0)
    expect(ranksOf(0).every((r) => r === 0)).toBe(true)
  })
  it('is kept with a layer, and mended when it cannot be read', () => {
    const scene = { knob: 0.5, layers: [newLayer('pipes', { stops: 12 }), { ...newLayer('organ'), stops: 5000 }, { sound: 'organ' }] }
    expect(readScene(JSON.parse(JSON.stringify(scene)))!.layers.slice(0, 3).map((l) => l!.stops)).toEqual([12, madeStops('organ'), madeStops('organ')])
  })
})
