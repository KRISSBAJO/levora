import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HARDWARE,
  MidiMatcher,
  actionFor,
  applyCurve,
  describeTrigger,
  givePad,
  isPadNote,
  padsLikeKeys,
  setPads,
  noteName,
  padFor,
  parseMidi,
  sanitizeHardware,
  type Mapping
} from '@shared/hardware'

const fill: Mapping = { id: 'a', action: 'fill', trigger: { source: 'midi', type: 'cc', channel: null, number: 64 } }
const stopNote: Mapping = { id: 'b', action: 'stop', trigger: { source: 'midi', type: 'note', channel: 10, number: 38 } }

describe('MIDI messages', () => {
  it('reads notes, controllers and program changes', () => {
    expect(parseMidi([0x99, 38, 100])).toEqual({ type: 'noteon', channel: 10, number: 38, value: 100 })
    expect(parseMidi([0x90, 60, 0])).toMatchObject({ type: 'noteoff' }) // running-status release
    expect(parseMidi([0x80, 60, 40])).toMatchObject({ type: 'noteoff', channel: 1 })
    expect(parseMidi([0xb0, 64, 127])).toEqual({ type: 'cc', channel: 1, number: 64, value: 127 })
    expect(parseMidi([0xc3, 5])).toEqual({ type: 'program', channel: 4, number: 5, value: 0 })
    expect(parseMidi([0xf8])).toBeNull() // clock
    expect(parseMidi([0xa0, 0, 64])).toBeNull() // key pressure
  })

  it('a pedal fires once per press, not while held or on release', () => {
    const m = new MidiMatcher()
    const cc = (v: number) => m.fire({ type: 'cc', channel: 1, number: 64, value: v })
    expect(cc(127)).toMatchObject({ type: 'cc', number: 64 })
    expect(cc(127)).toBeNull()
    expect(cc(100)).toBeNull()
    expect(cc(0)).toBeNull()
    expect(cc(127)).not.toBeNull()
    // Each device has its own pedal state.
    expect(m.fire({ type: 'cc', channel: 1, number: 64, value: 127 }, 'other')).not.toBeNull()
  })
})

describe('mappings', () => {
  it('finds the action for a control; "any channel" matches every channel', () => {
    expect(actionFor([fill, stopNote], { source: 'midi', type: 'cc', channel: 7, number: 64 })).toBe('fill')
    expect(actionFor([fill, stopNote], { source: 'midi', type: 'note', channel: 10, number: 38 })).toBe('stop')
    expect(actionFor([fill, stopNote], { source: 'midi', type: 'note', channel: 1, number: 38 })).toBeNull()
    expect(actionFor([{ id: 'k', action: 'next-song', trigger: { source: 'key', key: 'PageDown' } }], { source: 'key', key: 'PageDown' })).toBe('next-song')
  })

  it('pads play drums, except notes mapped to an action', () => {
    const h = { ...DEFAULT_HARDWARE, mappings: [stopNote] }
    const hit = (channel: number, number: number) => padFor(h, { type: 'noteon', channel, number, value: 90 })
    expect(hit(10, 36)).toBe('kick')
    expect(hit(10, 38)).toBeNull() // stop, not a snare
    expect(hit(1, 38)).toBe('snare')
    expect(hit(1, 20)).toBeNull() // not in the map
    expect(padFor({ ...h, padChannel: 10 }, { type: 'noteon', channel: 1, number: 36, value: 90 })).toBeNull()
    expect(padFor({ ...h, padsEnabled: false }, { type: 'noteon', channel: 10, number: 36, value: 90 })).toBeNull()
  })

  it('velocity curves', () => {
    expect(applyCurve(127, 'linear')).toBe(1)
    expect(applyCurve(32, 'soft')).toBeGreaterThan(applyCurve(32, 'linear'))
    expect(applyCurve(32, 'hard')).toBeLessThan(applyCurve(32, 'linear'))
  })

  it('names controls for people', () => {
    expect(noteName(60)).toBe('C4')
    expect(describeTrigger(fill.trigger)).toBe('Sustain pedal CC 64')
    expect(describeTrigger(stopNote.trigger)).toBe('Note D2 (38) · ch 10')
    expect(describeTrigger({ source: 'key', key: 'ArrowDown' })).toBe('Key ↓')
    expect(describeTrigger({ source: 'midi', type: 'program', channel: null, number: 0 })).toBe('Program 1')
  })

  it('repairs untrusted settings: one action per control, known drums only', () => {
    const h = sanitizeHardware({
      midiEnabled: true,
      padChannel: 17,
      padMap: { 36: 'kick', 38: 'banjo', 200: 'snare' },
      mappings: [fill, { ...fill, id: 'dup', action: 'stop' }, { id: 'x', action: 'explode', trigger: fill.trigger }, { id: 'y', action: 'play', trigger: { source: 'key' } }]
    })
    expect(h.midiEnabled).toBe(true)
    expect(h.padChannel).toBeNull()
    expect(h.padMap).toEqual({ 36: 'kick' })
    expect(h.mappings).toEqual([fill])
  })
})

describe('pads beside piano keys', () => {
  const at = (channel: number, number: number) => parseMidi([0x90 + channel - 1, number, 100])!
  // An Akai MPK mini Mk II: program 2 has its pads on channel 10, its first program on the keys' own.
  const drums = [37, 36, 42, 82, 40, 38, 46, 44].map((number) => ({ channel: 10, number }))
  const mixed = [44, 45, 46, 47, 48, 49, 50, 51].map((number) => ({ channel: 1, number }))

  it('keeps pads as drums and keys as keys', () => {
    const h = setPads(DEFAULT_HARDWARE, 0, drums, 1)
    expect(padFor(h, at(10, 37))).toBe('kick')
    expect(padFor(h, at(10, 36))).toBe('snare')
    expect(isPadNote(h, at(10, 37))).toBe(true)
    expect(isPadNote(h, at(1, 37))).toBe(false)
    expect(padsLikeKeys(h)).toBe(false)
  })

  it('never takes a piano key for a pad when both send on one channel', () => {
    const h = setPads(DEFAULT_HARDWARE, 0, mixed, 1)
    expect(padsLikeKeys(h)).toBe(true)
    expect(isPadNote(h, at(1, 48))).toBe(false)
    expect(padFor(h, at(1, 44))).toBe('kick')
  })

  it('sets the banks one at a time, and frees a pad from its old job', () => {
    const both = setPads(setPads(DEFAULT_HARDWARE, 0, drums, 1), 1, [{ channel: 10, number: 48 }], 1)
    expect(both.pads[0]).toEqual(drums[0])
    expect(both.pads[8]).toEqual({ channel: 10, number: 48 })
    expect(padFor(both, at(10, 48))).toBe('rim')
    const given = givePad({ ...both, mappings: [{ id: 's', action: 'stop', trigger: { source: 'midi', type: 'note', channel: 10, number: 37 } }] }, drums[0], 'cowbell')
    expect(padFor(given, at(10, 37))).toBe('cowbell')
    expect(sanitizeHardware(JSON.parse(JSON.stringify(given)))).toEqual(given)
    expect(sanitizeHardware({ pads: [{ channel: 99, number: 1 }, 'x', { channel: 10, number: 36 }] }).pads).toEqual([null, null, { channel: 10, number: 36 }])
  })
})
