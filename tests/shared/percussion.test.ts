import { describe, expect, it } from 'vitest'
import { percussionBar, type PercBarInput } from '../../src/shared/band/percussion'
import { DEFAULT_BAND, drumsFor, sanitizeBand } from '../../src/shared/band/settings'

const base = (patch: Partial<PercBarInput> = {}): PercBarInput => ({
  barIndex: 0,
  beatsPerBar: 4,
  compound: false,
  swing: 0,
  ensemble: 'full',
  drums: drumsFor('full'),
  intensity: 3,
  part: 'mainA',
  seed: 5,
  ...patch
})
const of = (hits: ReturnType<typeof percussionBar>, prefix: string) => hits.filter((h) => h.sound.startsWith(prefix))

describe('virtual percussionist', () => {
  it('chooses the drums for each ensemble', () => {
    expect(drumsFor('worship')).toEqual({ talking: false, congas: true, bongos: false, shekere: true, djembe: false, dundun:false,bata:false,agogo:false,ogene:false })
    expect(Object.values(drumsFor('full')).every(Boolean)).toBe(true)
    expect(DEFAULT_BAND.percussion.on).toBe(false)
    expect(sanitizeBand({ percussion: { on: true, ensemble: 'afrobeat' } }).percussion).toEqual({ on: true, ensemble: 'afrobeat', drums: drumsFor('afrobeat') })
    expect(sanitizeBand({ percussion: { ensemble: 'polka', drums: { congas: true, kazoo: true } } }).percussion).toEqual({
      on: false,
      ensemble: 'gospel',
      drums: { talking: false, congas: true, bongos: false, shekere: false, djembe: false, dundun:false,bata:false,agogo:false,ogene:false }
    })
  })

  it('answers Gángan with a lower drum and respects saved mix levels', () => {
    const input = base({ensemble:'nigerian', drums:drumsFor('nigerian'), intensity:2})
    expect(of(percussionBar(input),'talking').length).toBeGreaterThan(0)
    expect(of(percussionBar({...input,barIndex:1}),'talking')).toHaveLength(0)
    expect(of(percussionBar({...input,barIndex:1}),'dundun').some(h=>h.bend)).toBe(true)
    expect(sanitizeBand({percussion:{levels:{ogene:2,bata:-1,invalid:1}}}).percussion.levels).toEqual({ogene:1,bata:0})
    for(const drum of ['bata','agogo','ogene','dundun'] as const){
      for(const beatsPerBar of [3,4,6,12]){
        const solo=base({drums:{[drum]:true},beatsPerBar,compound:beatsPerBar>=6})
        const hits=percussionBar(solo)
        expect(hits.length).toBeGreaterThan(0)
        expect(hits.every(h=>h.sound.startsWith(drum)&&h.at>=0&&h.at<beatsPerBar)).toBe(true)
        expect(percussionBar({...solo,levels:{[drum]:0}})).toEqual([])
      }
    }
  })

  it('only plays the drums that are selected, and stays inside the bar', () => {
    const hits = percussionBar(base({ ensemble: 'worship', drums: drumsFor('worship') }))
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((h) => h.sound.startsWith('conga') || h.sound === 'tumba' || h.sound === 'shekere')).toBe(true)
    expect(hits.every((h) => h.at >= 0 && h.at < 4)).toBe(true)
    expect(percussionBar(base({ drums: { talking: false, congas: false, bongos: false, shekere: false, djembe: false } }))).toEqual([])
  })

  it('gets busier with intensity, and the talking drum joins from 3', () => {
    const count = (intensity: number) => percussionBar(base({ intensity })).length
    expect(count(2)).toBeGreaterThan(count(1))
    expect(count(5)).toBeGreaterThan(count(3))
    expect(of(percussionBar(base({ intensity: 2 })), 'talking')).toHaveLength(0)
    expect(of(percussionBar(base({ intensity: 4 })), 'talking').length).toBeGreaterThan(0)
    // Shekere in eighths at intensity 2, sixteenths at 4.
    expect(of(percussionBar(base({ intensity: 2 })), 'shekere')).toHaveLength(8)
    expect(of(percussionBar(base({ intensity: 4 })), 'shekere')).toHaveLength(16)
  })

  it('plays the conga tumbao for gospel, with the open tones on the "and" of 4 and beat 4', () => {
    const congas = of(percussionBar(base({ ensemble: 'gospel', drums: drumsFor('gospel'), intensity: 2 })), 'conga')
    expect(congas.filter((h) => h.sound === 'congaOpen').map((h) => h.at)).toEqual([3, 3.5])
    expect(congas.find((h) => h.sound === 'congaSlap')!.at).toBe(1)
  })

  it('uses the 12/8 bell pattern on the shekere, carried across 6/8 bars', () => {
    const bell = (barIndex: number, beatsPerBar: number) =>
      of(percussionBar(base({ compound: true, beatsPerBar, barIndex, intensity: 2, drums: { talking: false, congas: false, bongos: false, shekere: true, djembe: false } })), 'shekere').map((h) => h.at)
    expect(bell(0, 12)).toEqual([0, 2, 4, 5, 7, 9, 11])
    expect(bell(0, 6)).toEqual([0, 2, 4, 5])
    expect(bell(1, 6)).toEqual([1, 3, 5])
  })

  it('climbs on the talking drum in a fill, carries the groove in a break, and lands together at the ending', () => {
    const fill = percussionBar(base({ part: 'fill' }))
    const run = of(fill, 'talking').filter((h) => h.at >= 3)
    expect(run).toHaveLength(4)
    for (let k = 1; k < run.length; k++) expect(run[k].pitch!).toBeGreaterThan(run[k - 1].pitch!)
    const brk = percussionBar(base({ part: 'break', intensity: 5 }))
    expect(brk.length).toBeGreaterThan(0)
    expect(brk.every((h) => h.sound.startsWith('conga') || h.sound === 'tumba' || h.sound === 'shekere')).toBe(true)
    const end = percussionBar(base({ part: 'ending' }))
    expect(end.every((h) => h.at === 0)).toBe(true)
    expect(new Set(end.map((h) => h.sound)).size).toBeGreaterThanOrEqual(4)
  })

  it('swings the off-beat sixteenths with the groove', () => {
    const swung = of(percussionBar(base({ swing: 0.3, intensity: 4 })), 'shekere').map((h) => h.at)
    expect(swung[1]).toBeCloseTo(0.325)
  })
})
