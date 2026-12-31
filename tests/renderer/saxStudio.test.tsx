import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { AudioEngine } from '../../src/renderer/src/audio/engine'
import { SaxHand } from '../../src/renderer/src/audio/saxHand'
import type { SaxNote } from '../../src/renderer/src/audio/saxRig'
import { noteX, saxView, toPixels, zoneAt } from '../../src/renderer/src/sax/saxView'
import { zones, type SaxStep } from '../../src/shared/band/sax'

type FakeInput = { id: string; name: string; state: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }
let input: FakeInput
let played: SaxNote[]
let rested: number
let shaped: { breath?: number; bend?: number; vibrato?: number }[]
let level: { setup?: { sax: string; players: number; effects: Record<string, { on: boolean }> } }

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/sax-studio'
  input = { id: 'k', name: 'Stage Keyboard', state: 'connected', onmidimessage: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: vi.fn(async () => ({ inputs: new Map([[input.id, input]]), outputs: new Map(), onstatechange: null })) })
  played = []
  shaped = []
  rested = 0
  level = {}
  vi.spyOn(AudioEngine.prototype, 'prepareSax').mockResolvedValue(true)
  vi.spyOn(AudioEngine.prototype, 'playSax').mockImplementation((n) => { played.push(n) })
  vi.spyOn(AudioEngine.prototype, 'restSax').mockImplementation(() => { rested++ })
  vi.spyOn(AudioEngine.prototype, 'shapeSax').mockImplementation((s) => { shaped.push(s) })
  vi.spyOn(AudioEngine.prototype, 'setSax').mockImplementation((p) => { Object.assign(level, p) })
})
afterEach(() => {
  vi.restoreAllMocks()
  delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess
})
async function open(saved?: object) {
  if (saved) window.localStorage.setItem('levora.saxStudio', JSON.stringify(saved))
  render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider><App /></PerformanceProvider>
    </SettingsProvider>
  )
  return screen.findByRole('group', { name: /^Saxophone\. / })
}

describe('Sax Studio', () => {
  it('plays the note that is touched, joins the next, and follows the breath', async () => {
    const horn = await open({ tonic: 7 })
    const list = zones('alto', 7, true)
    // jsdom has no layout, so the horn is its starting size.
    const v = saxView(1000, 420)
    const over = (i: number, up = 0) => { const p = toPixels(v, noteX(v, i, list.length), v.axis); return { clientX: p.x, clientY: p.y - up, pointerId: 1, button: 0 } }
    fireEvent.pointerDown(horn, over(3))
    fireEvent.pointerMove(horn, over(4))
    fireEvent.pointerMove(horn, over(4, 80))
    expect(played.map((n) => [n.midi, !!n.slur])).toEqual([[list[3].midi, false], [list[4].midi, true]])
    expect(shaped.at(-1)!.breath).toBeGreaterThan(0.8)
    const before = rested
    fireEvent.pointerUp(horn, over(4))
    expect(rested).toBe(before + 1)
  })
  it('has one voice on the keyboard: the last key sounds, and the one before returns', async () => {
    await open({ tonic: 0 })
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    fireEvent.keyDown(window, { key: 'd', code: 'KeyD' })
    fireEvent.keyUp(window, { key: 'd', code: 'KeyD' })
    expect(played).toHaveLength(3)
    expect(played[2].midi).toBe(played[0].midi)
    const before = rested
    fireEvent.keyDown(window, { key: ' ', code: 'Space' })
    expect(rested).toBeGreaterThan(before)
  })
  it('changes the saxophone, its players and its pedals, and keeps them', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: 'Tenor' }))
    expect(level.setup!.sax).toBe('tenor')
    fireEvent.click(screen.getByRole('radio', { name: '3 saxophones in harmony' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Growl' }))
    const growl = level.setup!.effects.growl.on
    fireEvent.keyDown(window, { key: 'g', code: 'KeyG' })
    expect(played.at(-1)!.under!.length).toBe(2)
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('levora.saxStudio')!).setup).toMatchObject({ sax: 'tenor', players: 3, effects: { growl: { on: growl } } }))
  })
  it('plays from a MIDI keyboard, and Panic ends a solo', async () => {
    await open({ tonic: 7 })
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a keyboard' }))
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    act(() => input.onmidimessage?.({ data: new Uint8Array([0x90, 60, 90]) }))
    await waitFor(() => expect(played.at(-1)?.midi).toBe(60))
    act(() => input.onmidimessage?.({ data: new Uint8Array([0x90, 24, 90]) }))
    await waitFor(() => expect(played.at(-1)?.midi).toBe(60))
    const solo = screen.getByRole('button', { name: 'Solo' })
    fireEvent.click(solo)
    expect(solo.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /^Panic/ }))
    await waitFor(() => expect(solo.getAttribute('aria-pressed')).toBe('false'))
  })
})

describe('Levora\'s turn', () => {
  const make = () => {
    let now = 10
    const heard: { at: number; step: SaxStep }[] = []
    const ticks = { start: () => {}, stop: () => {} }
    const states: [string | null, boolean][] = []
    const hand = new SaxHand(() => now, (step, delay) => heard.push({ at: now + delay, step }), () => ({ sax: 'alto', tonic: 0, feel: 'worship' }), () => ({ length: 0.5, perBar: 4, compound: false }), (id, solo) => states.push([id, solo]), ticks as never)
    const run = (seconds: number) => { for (let t = 0; t < seconds; t += 0.02) { now += 0.02; hand.tick() } }
    return { hand, heard, run, states }
  }
  it('plays one phrase in time and then stops by itself', () => {
    const { hand, heard, run, states } = make()
    hand.ask('rise')
    run(8)
    expect(heard.length).toBeGreaterThan(2)
    for (const h of heard) expect((h.at - heard[0].at) / 0.5).toBeCloseTo(h.step.at - heard[0].step.at, 1)
    expect(states.at(-1)).toEqual([null, false])
    const n = heard.length
    run(4)
    expect(heard).toHaveLength(n)
  })
  it('starts on the band\'s beat, not between', () => {
    const { hand, heard, run } = make()
    const beat = (n: number) => ({ time: 10.1 + n * 0.6, length: 0.6, bar: 1, beat: n + 1, perBar: 4, compound: false })
    hand.bandBeat(beat(0))
    run(0.3)
    hand.ask('shout')
    hand.bandBeat(beat(1))
    run(0.6)
    expect(heard[0].at - heard[0].step.at * 0.6).toBeCloseTo(10.7, 2)
  })
  it('goes on with a solo until it is stopped, at once', () => {
    const { hand, heard, run } = make()
    hand.improvise(true)
    run(30)
    expect(heard.length).toBeGreaterThan(12)
    expect(heard.some((h) => h.at > 30)).toBe(true)
    hand.stop()
    const n = heard.length
    run(4)
    expect(heard).toHaveLength(n)
  })
})
describe('where the notes are', () => {
  it('finds each note again from its place on the screen, at every size', () => {
    for (const [w, h] of [[1000, 420], [390, 360], [1600, 500]]) for (const safe of [true, false]) {
      const v = saxView(w, h), list = zones('soprano', 2, safe)
      list.forEach((z, i) => { const p = toPixels(v, noteX(v, i, list.length), v.axis); expect(zoneAt(v, list, p.x, p.y)).toEqual(z) })
    }
  })
})
