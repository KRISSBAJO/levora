import { describe, expect, it } from 'vitest'
import {
  INSTRUMENT_IDS,
  builtInKit,
  createKit,
  evenLayerCeilings,
  kitSampleIds,
  pickLayer,
  sanitizeKit,
  semitonesToRate,
  type VelocityLayer
} from '@shared/kit'
import { parseWav } from '@shared/wav'
import { makeWav } from '../wavFixture'

const A = 'a'.repeat(64)
const B = 'b'.repeat(64)
const C = 'c'.repeat(64)

describe('kit model', () => {
  it('has every instrument from the roadmap', () => {
    for (const id of ['kick', 'snare', 'hatClosed', 'hatOpen', 'hatPedal', 'tomHigh', 'tomMid', 'tomFloor', 'crash', 'crash2', 'ride', 'splash', 'cowbell', 'tambourine', 'shaker']) {
      expect(INSTRUMENT_IDS).toContain(id)
    }
    expect(Object.keys(builtInKit().instruments)).toHaveLength(INSTRUMENT_IDS.length)
  })

  it('picks the velocity layer for a hit', () => {
    const layers: VelocityLayer[] = [
      { maxVelocity: 1, samples: [{ sampleId: C, name: 'hard' }] },
      { maxVelocity: 0.4, samples: [{ sampleId: A, name: 'soft' }] },
      { maxVelocity: 0.7, samples: [{ sampleId: B, name: 'mid' }] }
    ]
    expect(pickLayer(layers, 0.2)?.samples[0].name).toBe('soft')
    expect(pickLayer(layers, 0.4)?.samples[0].name).toBe('soft')
    expect(pickLayer(layers, 0.41)?.samples[0].name).toBe('mid')
    expect(pickLayer(layers, 1)?.samples[0].name).toBe('hard')
    expect(pickLayer([], 0.5)).toBeNull()
    // An empty layer is skipped rather than producing silence.
    expect(pickLayer([{ maxVelocity: 0.5, samples: [] }, layers[0]], 0.3)?.samples[0].name).toBe('hard')
  })

  it('spreads layer ceilings evenly', () => {
    expect(evenLayerCeilings(1)).toEqual([1])
    expect(evenLayerCeilings(3)).toEqual([0.33, 0.67, 1])
  })

  it('converts tuning to playback rate', () => {
    expect(semitonesToRate(0)).toBe(1)
    expect(semitonesToRate(12)).toBeCloseTo(2)
    expect(semitonesToRate(-12)).toBeCloseTo(0.5)
  })

  it('sanitizes untrusted kits', () => {
    const kit = sanitizeKit({
      id: 'k1',
      name: '  Sunday kit  ',
      evil: '<script>',
      instruments: {
        snare: { tune: 40, volume: 3, pan: -9, decay: 0, layers: [{ maxVelocity: 2, samples: [{ sampleId: A, name: 'x' }, { sampleId: '../../etc/passwd' }] }] },
        notADrum: { tune: 1 }
      }
    })
    expect(kit.name).toBe('Sunday kit')
    expect(kit).not.toHaveProperty('evil')
    expect(kit.instruments.snare).toMatchObject({ tune: 12, volume: 1, pan: -1, decay: 0.1 })
    expect(kit.instruments.snare.layers[0].samples).toEqual([{ sampleId: A, name: 'x' }])
    expect(kit.instruments.snare.layers[0].maxVelocity).toBe(1)
    expect(kit.instruments).not.toHaveProperty('notADrum')
    expect(() => sanitizeKit({ name: 'no id' })).toThrow()
  })

  it('lists every sample a kit uses once', () => {
    const kit = createKit('k', 'k')
    kit.instruments.kick.layers = [{ maxVelocity: 1, samples: [{ sampleId: A, name: 'a' }, { sampleId: B, name: 'b' }] }]
    kit.instruments.snare.layers = [{ maxVelocity: 1, samples: [{ sampleId: A, name: 'a' }] }]
    expect(kitSampleIds(kit).sort()).toEqual([A, B])
  })
})

describe('parseWav', () => {
  it('reads format and duration', () => {
    const info = parseWav(makeWav({ frames: 48000, rate: 48000, channels: 2 }))
    expect(info).toMatchObject({ format: 'pcm', channels: 2, sampleRate: 48000, bitsPerSample: 16 })
    expect(info.durationSeconds).toBeCloseTo(1)
  })

  it('rejects files that are not usable WAV', () => {
    expect(() => parseWav(new TextEncoder().encode('ID3 this is an mp3 file pretending, padded to length....'))).toThrow(/Not a WAV/)
    expect(() => parseWav(makeWav({ format: 2 }))).toThrow(/Compressed/)
    expect(() => parseWav(new Uint8Array(10))).toThrow(/too small/)
  })
})
