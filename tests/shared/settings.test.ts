import { describe, expect, it } from 'vitest'
import { sanitizeSettings } from '@shared/settings'
import { DEFAULT_SETTINGS, MAX_TEMPO, MIN_TEMPO } from '@shared/types'

describe('sanitizeSettings', () => {
  it('returns defaults for garbage input', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings('nope')).toEqual(DEFAULT_SETTINGS)
    expect(sanitizeSettings({ theme: 'purple', defaultTempo: 'fast' })).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps valid values and drops unknown keys', () => {
    const out = sanitizeSettings({ theme: 'light', defaultTimeSignature: '6/8', evil: true })
    expect(out.theme).toBe('light')
    expect(out.defaultTimeSignature).toBe('6/8')
    expect(out).not.toHaveProperty('evil')
  })

  it('clamps and rounds tempo', () => {
    expect(sanitizeSettings({ defaultTempo: 5 }).defaultTempo).toBe(MIN_TEMPO)
    expect(sanitizeSettings({ defaultTempo: 999 }).defaultTempo).toBe(MAX_TEMPO)
    expect(sanitizeSettings({ defaultTempo: 72.6 }).defaultTempo).toBe(73)
    expect(sanitizeSettings({ defaultTempo: Number.NaN }).defaultTempo).toBe(DEFAULT_SETTINGS.defaultTempo)
  })

  it('applies a patch over a base', () => {
    const base = { ...DEFAULT_SETTINGS, theme: 'light' as const }
    expect(sanitizeSettings({ defaultTempo: 120 }, base)).toEqual({ ...base, defaultTempo: 120 })
  })
})

describe('audio settings', () => {
  it('accepts valid audio values and rejects bad ones', () => {
    const ok = sanitizeSettings({ outputDeviceId: 'abc', latencyMode: 'playback', masterVolume: 0.5, clickVolume: 0, metronome: true })
    expect(ok).toMatchObject({ outputDeviceId: 'abc', latencyMode: 'playback', masterVolume: 0.5, clickVolume: 0, metronome: true })
    const bad = sanitizeSettings({ outputDeviceId: 7, latencyMode: 'ultra', masterVolume: 2, clickVolume: -1, metronome: 'yes' })
    expect(bad).toEqual(DEFAULT_SETTINGS)
  })
})
