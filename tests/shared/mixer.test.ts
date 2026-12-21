import { describe, expect, it } from 'vitest'
import { INSTRUMENT_IDS } from '@shared/kit'
import {
  CHANNELS,
  DEFAULT_ROUTING,
  builtInMixerPresets,
  channelGates,
  channelOf,
  dbToFader,
  defaultMixer,
  delaySeconds,
  faderToDb,
  formatDb,
  formatPan,
  outputPlan,
  sanitizeMixer,
  sanitizePresets,
  sanitizeRouting
} from '@shared/mixer'
import { sanitizeSettings } from '@shared/settings'

describe('mixer channels', () => {
  it('every kit piece plays through exactly one channel', () => {
    const covered = CHANNELS.flatMap((c) => c.instruments)
    expect([...covered].sort()).toEqual([...INSTRUMENT_IDS].sort())
    expect(channelOf('rim')).toBe('snare')
    expect(channelOf('hatPedal')).toBe('hihat')
    expect(channelOf('ride')).toBe('cymbals')
  })

  it('mute always silences; solo silences everything else', () => {
    const m = defaultMixer()
    expect(Object.values(channelGates(m)).every((g) => g === 1)).toBe(true)
    m.channels.kick.mute = true
    m.channels.snare.solo = true
    m.channels.kick.solo = true
    const g = channelGates(m)
    expect(g.kick).toBe(0) // muted beats soloed
    expect(g.snare).toBe(1)
    expect(g.hihat).toBe(0)
  })
})

describe('faders', () => {
  it('unity sits at 75 % of the travel and the bottom is closed', () => {
    expect(faderToDb(0.75)).toBe(0)
    expect(faderToDb(1)).toBe(6)
    expect(faderToDb(0)).toBe(-60)
    expect(faderToDb(1, 0)).toBe(0)
    for (const db of [-40, -12, -3, 0, 2.5, 6]) expect(faderToDb(dbToFader(db))).toBeCloseTo(db, 6)
    for (const db of [-30, -6, 0]) expect(faderToDb(dbToFader(db, 0), 0)).toBeCloseTo(db, 6)
  })

  it('formats levels and pan like a console', () => {
    expect(formatDb(-60)).toBe('−∞')
    expect(formatDb(-4)).toBe('−4.0')
    expect(formatDb(2.25)).toBe('+2.3')
    expect(formatDb(0)).toBe('0.0')
    expect(formatPan(0)).toBe('C')
    expect(formatPan(-0.25)).toBe('L25')
    expect(formatPan(1)).toBe('R100')
  })
})

describe('outputs', () => {
  it('stereo: the house on 1–2, click where chosen', () => {
    expect(outputPlan(DEFAULT_ROUTING, 2)).toEqual({ channels: 2, foh: [0, 1], monitor: [], clickInMain: true, warning: null })
    expect(outputPlan({ ...DEFAULT_ROUTING, fohMono: true, clickInMain: false }, 2)).toMatchObject({ foh: [0], clickInMain: false })
  })

  it('split: the house on the left, the click on the right, never in the house', () => {
    expect(outputPlan({ ...DEFAULT_ROUTING, mode: 'split', clickInMain: true }, 2)).toEqual({
      channels: 2,
      foh: [0],
      monitor: [1],
      clickInMain: false,
      warning: null
    })
  })

  it('multichannel: chosen pairs, and safe fallbacks with a reason', () => {
    const multi = { ...DEFAULT_ROUTING, mode: 'multi' as const, fohPair: 4, monitorPair: 0 }
    expect(outputPlan(multi, 8)).toEqual({ channels: 8, foh: [4, 5], monitor: [0, 1], clickInMain: false, warning: null })
    const two = outputPlan(multi, 2)
    expect(two).toMatchObject({ channels: 2, foh: [0, 1], monitor: [] })
    expect(two.warning).toMatch(/4 or more/)
    const short = outputPlan({ ...multi, fohPair: 6 }, 4)
    expect(short).toMatchObject({ channels: 4, foh: [0, 1], monitor: [2, 3] })
    expect(short.warning).toMatch(/4 outputs/)
    expect(outputPlan({ ...multi, fohPair: 2, monitorPair: 2 }, 4).warning).toMatch(/cannot share/)
  })
})

describe('effects', () => {
  it('the delay follows the tempo unless set in milliseconds', () => {
    const d = defaultMixer().delay
    expect(delaySeconds({ ...d, division: '1/4' }, 120)).toBeCloseTo(0.5)
    expect(delaySeconds({ ...d, division: '1/8.' }, 120)).toBeCloseTo(0.375)
    expect(delaySeconds({ ...d, division: '1/16' }, 60)).toBeCloseTo(0.25)
    expect(delaySeconds({ ...d, division: 'ms', ms: 300 }, 200)).toBeCloseTo(0.3)
    expect(delaySeconds({ ...d, division: '1/4' }, 20)).toBe(2) // never longer than the delay line
  })
})

describe('validation', () => {
  it('repairs untrusted mixer, routing and presets', () => {
    const m = sanitizeMixer({ channels: { kick: { volume: 99, pan: -5, eq: { low: 40, midFreq: 10 }, comp: { ratio: 0 } } }, ceiling: 3, delay: { division: '1/3' } })
    expect(m.channels.kick).toMatchObject({ volume: 6, pan: -1, eq: { low: 12, midFreq: 200 }, comp: { ratio: 1 } })
    expect(m.ceiling).toBe(0)
    expect(m.delay.division).toBe(defaultMixer().delay.division)
    expect(sanitizeRouting({ mode: 'surround', fohPair: 3, monitorPair: 4, monitorDrums: 2 })).toMatchObject({
      mode: 'stereo',
      fohPair: 0,
      monitorPair: 4,
      monitorDrums: 1
    })
    expect(sanitizePresets([{ id: 'builtin:natural', name: 'x' }, { id: 'a', name: '  ' }, 'junk'])).toEqual([
      { id: 'a', name: 'My mix', mixer: defaultMixer() }
    ])
  })

  it('settings keep a saved mix and fall back for a broken one', () => {
    const mixer = { ...defaultMixer(), ceiling: -6 }
    expect(sanitizeSettings({ mixer }).mixer.ceiling).toBe(-6)
    expect(sanitizeSettings({ mixer: 'broken' }).mixer).toEqual(defaultMixer())
    expect(sanitizeSettings({}).routing).toEqual(DEFAULT_ROUTING)
  })

  it('built-in presets are valid and different from each other', () => {
    const presets = builtInMixerPresets()
    expect(presets.length).toBeGreaterThanOrEqual(4)
    for (const p of presets) expect(sanitizeMixer(p.mixer)).toEqual(p.mixer)
    expect(new Set(presets.map((p) => JSON.stringify(p.mixer))).size).toBe(presets.length)
  })
})
