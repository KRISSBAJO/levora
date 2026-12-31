import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { AudioEngine } from '../../src/renderer/src/audio/engine'
import { GuitarHand } from '../../src/renderer/src/audio/guitarHand'
import { crossed, fingerX, guitarView, spotAt, stringY, toPixels } from '../../src/renderer/src/guitar/guitarView'
import { shapeFor, type Pluck } from '../../src/shared/band/guitar'
import { parseChord } from '../../src/shared/band/harmony'

type FakeInput = { id: string; name: string; state: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }
let input: FakeInput
let plucked: number[]
let hushed: number
let level: { setup?: { guitar: string; pedals: Record<string, { on: boolean }> } }

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/guitar-studio'
  input = { id: 'k', name: 'Stage Keyboard', state: 'connected', onmidimessage: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: vi.fn(async () => ({ inputs: new Map([[input.id, input]]), outputs: new Map(), onstatechange: null })) })
  plucked = []
  hushed = 0
  level = {}
  vi.spyOn(AudioEngine.prototype, 'prepareGuitar').mockResolvedValue(true)
  vi.spyOn(AudioEngine.prototype, 'pluckGuitar').mockImplementation((n) => { plucked.push(n.midi) })
  vi.spyOn(AudioEngine.prototype, 'hushGuitar').mockImplementation((s) => { if (s === undefined) hushed++ })
  vi.spyOn(AudioEngine.prototype, 'setGuitar').mockImplementation((p) => { Object.assign(level, p) })
})
afterEach(() => {
  vi.restoreAllMocks()
  delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess
})
async function open(saved?: object) {
  if (saved) window.localStorage.setItem('levora.guitarStudio', JSON.stringify(saved))
  render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider><App /></PerformanceProvider>
    </SettingsProvider>
  )
  return screen.findByRole('group', { name: /^Guitar\. / })
}
const tap = (el: HTMLElement) => { fireEvent.pointerDown(el, { button: 0, pointerId: 1 }); fireEvent.pointerUp(el, { pointerId: 1 }) }

describe('Guitar Studio', () => {
  it('holds and strums a chord, then strums it again by hand and by keys', async () => {
    const guitar = await open({ tonic: 7 })
    tap(await screen.findByRole('button', { name: 'G chord' }))
    expect(plucked).toEqual([43, 47, 50, 55, 59, 67])
    expect(screen.getByRole('heading', { name: 'G' })).toBeTruthy()
    plucked.length = 0
    // jsdom has no layout, so the guitar is its starting size.
    const v = guitarView(1000, 420)
    const over = (s: number) => { const p = toPixels(v, v.join + 5, stringY(s)); return { clientX: p.x, clientY: p.y, pointerId: 1, button: 0 } }
    fireEvent.pointerDown(guitar, over(5.8))
    fireEvent.pointerMove(guitar, over(-0.8))
    fireEvent.pointerUp(guitar, over(-0.8))
    expect(plucked).toEqual([67, 59, 55, 50, 47, 43])
    plucked.length = 0
    fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp' })
    expect(plucked).toEqual([67, 59, 55, 50])
    fireEvent.keyDown(window, { key: ' ', code: 'Space' })
    expect(hushed).toBeGreaterThan(0)
  })
  it('leaves out the strings a chord does not use', async () => {
    const guitar = await open({ tonic: 7 })
    tap(await screen.findByRole('button', { name: 'D chord' }))
    expect(plucked).toEqual([50, 57, 62, 66])
    plucked.length = 0
    const p = toPixels(guitarView(1000, 420), guitarView(1000, 420).join + 5, stringY(0))
    fireEvent.pointerDown(guitar, { clientX: p.x, clientY: p.y, pointerId: 1, button: 0 })
    expect(plucked).toEqual([])
  })
  it('plays the fret that is touched, never below the capo', async () => {
    const guitar = await open({ tonic: 0, capo: 2 })
    const v = guitarView(1000, 420)
    const at = (fret: number, s: number) => { const p = toPixels(v, fingerX(v, fret), stringY(s)); return { clientX: p.x, clientY: p.y, pointerId: 1, button: 0 } }
    fireEvent.pointerDown(guitar, at(5, 4))
    fireEvent.pointerUp(guitar, at(5, 4))
    fireEvent.pointerDown(guitar, at(1, 0))
    expect(plucked).toEqual([64, 42])
  })
  it('changes the guitar, its sound and its pedals, and keeps them', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: 'Nylon' }))
    expect(level.setup!.guitar).toBe('nylon')
    expect(screen.queryByRole('switch', { name: 'Drive' })).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Echo' }))
    expect(level.setup!.pedals.echo.on).toBe(true)
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('levora.guitarStudio')!).setup.pedals.echo.on).toBe(true))
  })
  it('moves the capo to where the chords are easy, and sounds the same chord', async () => {
    await open({ tonic: 8 })
    fireEvent.click(await screen.findByRole('button', { name: 'Easy: 1' }))
    expect(screen.getByText('Capo 1')).toBeTruthy()
    tap(within(screen.getByRole('group', { name: 'Chords' })).getAllByRole('button')[0])
    expect(plucked).toEqual([44, 48, 51, 56, 60, 68])
  })
  it('plays from a MIDI keyboard and stops holding when everything is silenced', async () => {
    await open({ tonic: 7 })
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a keyboard' }))
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    act(() => input.onmidimessage?.({ data: new Uint8Array([0x90, 60, 90]) }))
    await waitFor(() => expect(plucked).toEqual([60]))
    const g = screen.getByRole('button', { name: 'G chord' })
    tap(g)
    expect(g.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /^Panic/ }))
    await waitFor(() => expect(g.getAttribute('aria-pressed')).toBe('false'))
  })
})

describe('the strumming hand', () => {
  const make = () => {
    let now = 10
    const heard: { at: number; string: number; fret: number | null }[] = []
    const ticks = { start: () => {}, stop: () => {} }
    const hand = new GuitarHand(() => now, (p: Pluck, delay, shape) => heard.push({ at: now + delay - p.after, string: p.string, fret: shape[p.string] }), () => ({ length: 0.5, perBar: 4, compound: false }), ticks as never)
    const run = (seconds: number) => { for (let t = 0; t < seconds; t += 0.02) { now += 0.02; hand.tick() } }
    const times = () => [...new Set(heard.map((h) => Math.round((h.at - 10) * 1000)))]
    return { hand, heard, run, times }
  }
  const g = shapeFor(parseChord('G')!)
  const d = shapeFor(parseChord('D')!)
  it('strums at the stage tempo by itself, starting with the first chord', () => {
    const { hand, run, times } = make()
    hand.hold(g, 'worship')
    run(1.9)
    expect(times()).toEqual([0, 500, 750, 1250, 1500, 1750])
    hand.hold(null, 'free')
    const n = times().length
    run(1)
    expect(times()).toHaveLength(n)
  })
  it('falls on the band\'s beats, with a new chord exactly from its own beat', () => {
    const { hand, heard, run } = make()
    const beat = (n: number) => ({ time: 10.1 + n * 0.6, length: 0.6, bar: 1, beat: n + 1, perBar: 4, compound: false })
    hand.bandBeat(beat(0))
    hand.hold(g, 'drive')
    run(0.55)
    hand.hold(d, 'drive', beat(1).time)
    hand.bandBeat(beat(1))
    run(0.5)
    const before = heard.filter((h) => h.at < 10.69)
    const after = heard.filter((h) => h.at > 10.69)
    expect(before.every((h) => h.fret === g[h.string])).toBe(true)
    expect(after.length).toBeGreaterThan(0)
    expect(after.every((h) => h.fret === d[h.string])).toBe(true)
    expect(Math.min(...after.map((h) => h.at))).toBeCloseTo(10.7, 2)
  })
})
describe('where the fingers are', () => {
  it('finds each fret and string again from its place on the screen, at every size', () => {
    for (const [w, h] of [[1000, 420], [390, 360], [1600, 500]]) {
      const v = guitarView(w, h)
      for (let s = 0; s < 6; s++) for (let f = 0; f <= v.frets; f++) {
        const p = toPixels(v, fingerX(v, f), stringY(s))
        expect(spotAt(v, p.x, p.y)).toMatchObject({ string: s, fret: f })
      }
    }
  })
  it('crosses strings in the order the pick meets them', () => {
    expect(crossed(-0.5, 5.5)).toEqual([0, 1, 2, 3, 4, 5])
    expect(crossed(3.2, 0.8)).toEqual([3, 2, 1])
    expect(crossed(2.1, 2.4)).toEqual([])
  })
})
