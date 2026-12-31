import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { AudioEngine, type WindName } from '../../src/renderer/src/audio/engine'
import type { SaxNote } from '../../src/renderer/src/audio/saxRig'
import { noteX, saxView, toPixels } from '../../src/renderer/src/sax/saxView'
import { zones } from '../../src/shared/band/sax'

type FakeInput = { id: string; name: string; state: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }
let input: FakeInput
let played: SaxNote[]
let rested: number
let players: Set<WindName | undefined>
let shaped: { breath?: number; bend?: number; vibrato?: number }[]
let level: { setup?: { sax: string; players: number; effects: Record<string, { on: boolean }> } }

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/trumpet-studio'
  input = { id: 'k', name: 'Stage Keyboard', state: 'connected', onmidimessage: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: vi.fn(async () => ({ inputs: new Map([[input.id, input]]), outputs: new Map(), onstatechange: null })) })
  played = []
  shaped = []
  rested = 0
  players = new Set()
  level = {}
  vi.spyOn(AudioEngine.prototype, 'prepareSax').mockResolvedValue(true)
  vi.spyOn(AudioEngine.prototype, 'playSax').mockImplementation((n, who) => { played.push(n); players.add(who) })
  vi.spyOn(AudioEngine.prototype, 'restSax').mockImplementation(() => { rested++ })
  vi.spyOn(AudioEngine.prototype, 'shapeSax').mockImplementation((s) => { shaped.push(s) })
  vi.spyOn(AudioEngine.prototype, 'setSax').mockImplementation((p) => { Object.assign(level, p) })
})
afterEach(() => {
  vi.restoreAllMocks()
  delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess
})
async function open(saved?: object) {
  if (saved) window.localStorage.setItem('levora.trumpetStudio', JSON.stringify(saved))
  render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider><App /></PerformanceProvider>
    </SettingsProvider>
  )
  return screen.findByRole('group', { name: /^Trumpet\. / })
}

describe('Trumpet Studio', () => {
  it('plays the note that is touched, on the trumpet, and follows the breath', async () => {
    const horn = await open({ tonic: 7 })
    const list = zones('open', 7, true)
    const v = saxView(1000, 420)
    const over = (i: number, up = 0) => { const p = toPixels(v, noteX(v, i, list.length), v.axis); return { clientX: p.x, clientY: p.y - up, pointerId: 1, button: 0 } }
    fireEvent.pointerDown(horn, over(5))
    fireEvent.pointerMove(horn, over(6))
    fireEvent.pointerMove(horn, over(6, 80))
    expect(played.map((n) => [n.midi, !!n.slur])).toEqual([[list[5].midi, false], [list[6].midi, true]])
    expect(shaped.at(-1)!.breath).toBeGreaterThan(0.8)
    expect([...players]).toEqual(['trumpet'])
    const before = rested
    fireEvent.pointerUp(horn, over(6))
    expect(rested).toBe(before + 1)
  })
  it('changes what is in the bell when the bell is tapped', async () => {
    const horn = await open()
    const v = saxView(1000, 420)
    const bell = toPixels(v, v.left + 0.7 * v.scale, v.axis + 2.5 * v.scale)
    for (const mute of ['straight', 'harmon', 'open']) {
      fireEvent.pointerDown(horn, { clientX: bell.x, clientY: bell.y, pointerId: 1, button: 0 })
      expect(level.setup!.sax).toBe(mute)
    }
    expect(played).toHaveLength(0)
  })
  it('keeps its own choices, apart from the saxophone', async () => {
    await open()
    fireEvent.click(await screen.findByRole('radio', { name: 'Harmon mute' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Wah' }))
    fireEvent.click(screen.getByRole('radio', { name: '3 trumpets in harmony' }))
    fireEvent.keyDown(window, { key: 'g', code: 'KeyG' })
    expect(played.at(-1)!.under!.length).toBe(2)
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('levora.trumpetStudio')!).setup).toMatchObject({ sax: 'harmon', players: 3, effects: { wah: { on: true } } }))
    expect(window.localStorage.getItem('levora.saxStudio')).toBeNull()
  })
  it('plays from a MIDI keyboard, and Panic ends a solo', async () => {
    await open({ tonic: 7 })
    expect(screen.getByRole('button', { name: /Fanfare/ })).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect a keyboard' }))
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    act(() => input.onmidimessage?.({ data: new Uint8Array([0x90, 60, 90]) }))
    await waitFor(() => expect(played.at(-1)?.midi).toBe(60))
    const solo = screen.getByRole('button', { name: 'Solo' })
    fireEvent.click(solo)
    expect(solo.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /^Panic/ }))
    await waitFor(() => expect(solo.getAttribute('aria-pressed')).toBe('false'))
  })
})
