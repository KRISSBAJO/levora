import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { bandDb } from '../../src/renderer/src/mixer/EqGraph'
import { AudioEngine } from '../../src/renderer/src/audio/engine'
import type { PerformanceController } from '../../src/renderer/src/audio/performance'

type FakeInput = { id: string; name: string; state: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }

let bridge: ReturnType<typeof createBrowserBridge>
let input: FakeInput

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.location.hash = '#/mixer'
  bridge = createBrowserBridge(window.localStorage)
  input = { id: 'pad-1', name: 'Practice Pad Kit', state: 'connected', onmidimessage: null }
  const access = { outputs: new Map(), inputs: new Map([[input.id, input]]), onstatechange: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: vi.fn(async () => access) })
})
afterEach(() => {
  vi.restoreAllMocks()
  delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess
})

function renderApp() {
  render(
    <SettingsProvider bridge={bridge}>
      <PerformanceProvider>
        <App />
      </PerformanceProvider>
    </SettingsProvider>
  )
}

const send = (...bytes: number[]) => act(() => input.onmidimessage?.({ data: new Uint8Array(bytes) }))
const controller = () => (window as unknown as { __levora: { controller: PerformanceController } }).__levora.controller

describe('Mixer', () => {
  it('mutes and solos channels and saves the mix once it settles', async () => {
    renderApp()
    const kick = await screen.findByRole('button', { name: 'Mute Kick' })
    await userEvent.click(kick)
    expect(kick).toHaveAttribute('aria-pressed', 'true')
    await waitFor(async () => expect((await bridge.getSettings()).mixer.channels.kick.mute).toBe(true))

    await userEvent.click(screen.getByRole('button', { name: 'Solo Snare' }))
    expect(screen.getByText(/Solo: Snare\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear solo' }))
    expect(screen.queryByText(/Solo: Snare\./)).not.toBeInTheDocument()
  })

  it('edits the selected channel and types a level in dB', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Toms' }))
    const detail = screen.getByRole('region', { name: 'Toms settings' })
    await userEvent.click(within(detail).getByRole('switch', { name: 'Toms compressor' }))
    const level = screen.getByRole('textbox', { name: 'Toms level in dB' })
    await userEvent.clear(level)
    await userEvent.type(level, '-7.5{Enter}')
    expect(level).toHaveValue('−7.5')
    await waitFor(async () => expect((await bridge.getSettings()).mixer.channels.toms).toMatchObject({ volume: -7.5, comp: { on: true } }))
  })

  it('loads a built-in preset and saves the mix as a new one', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Room' }))
    const size = screen.getByRole('slider', { name: 'Room size' })
    const before = (size as HTMLInputElement).value
    await userEvent.click(screen.getByRole('button', { name: 'Large sanctuary' }))
    expect(size).toHaveValue('3.2')
    expect(screen.getByRole('button', { name: 'Large sanctuary' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Put it back' }))
    expect(size).toHaveValue(before)
    await userEvent.click(screen.getByRole('button', { name: 'Large sanctuary' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save mix' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Mix name' }), 'Main hall{Enter}')
    await waitFor(async () => expect((await bridge.getSettings()).mixerPresets.map((p) => p.name)).toEqual(['Main hall']))
    expect(await screen.findByRole('button', { name: 'Main hall' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Delete Main hall' }))
    await waitFor(async () => expect((await bridge.getSettings()).mixerPresets).toEqual([]))
  })

  it('moves a fader from where it is, never jumping to the touch', async () => {
    renderApp()
    const fader = await screen.findByRole('slider', { name: 'Kick level' })
    const lane = fader.parentElement!
    Object.defineProperty(lane, 'clientHeight', { value: 230 })
    fireEvent.pointerDown(lane, { button: 0, clientY: 100 })
    expect(fader).toHaveValue('0')
    fireEvent.pointerMove(lane, { clientY: 140 })
    fireEvent.pointerUp(lane)
    expect(Number((fader as HTMLInputElement).value)).toBeLessThan(-1)
    expect(Number((fader as HTMLInputElement).value)).toBeGreaterThan(-20)
    fireEvent.pointerMove(lane, { clientY: 300 })
    expect(Number((fader as HTMLInputElement).value)).toBeGreaterThan(-20)
    // Room and master have panels of their own.
    await userEvent.click(screen.getByRole('button', { name: 'Edit Master' }))
    await userEvent.click(screen.getByRole('radio', { name: '−6 dB' }))
    await waitFor(async () => expect((await bridge.getSettings()).mixer.ceiling).toBe(-6))
  })

  it('draws the tone the filters really make', () => {
    expect(bandDb('low', 6, 100, 20)).toBeCloseTo(6, 0)
    expect(bandDb('low', 6, 100, 5000)).toBeCloseTo(0, 1)
    expect(bandDb('mid', -8, 1000, 1000)).toBeCloseTo(-8, 5)
    expect(bandDb('high', 5, 8000, 20000)).toBeCloseTo(5, 0)
    expect(bandDb('high', 5, 8000, 200)).toBeCloseTo(0, 1)
  })
})

describe('Outputs', () => {
  it('splits the house and the click and says where each goes', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('tab', { name: 'Outputs' }))
    const house = screen.getByRole('region', { name: 'House' })
    const ears = screen.getByRole('region', { name: 'Musicians' })
    expect(within(house).getByText(/Outputs 1–2: band/)).toBeInTheDocument()
    expect(within(ears).getByText(/Not on this cable/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /Split cable/ }))
    expect(await within(ears).findByText('Output 2: click and band at 40 %')).toBeInTheDocument()
    expect(within(house).getByText('Output 1: band in mono')).toBeInTheDocument()
    expect((await bridge.getSettings()).routing.mode).toBe('split')

    await userEvent.click(screen.getByRole('radio', { name: /Audio interface/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/4 or more/)
  })
})

describe('Controllers', () => {
  it('learns a foot pedal, then the pedal acts on the stage once per press', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('tab', { name: 'Controllers' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Use MIDI devices' }))
    expect(await screen.findByText('Practice Pad Kit')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Learn Praise' }))
    expect(screen.getByText(/Press a pedal, pad or key/)).toBeInTheDocument()
    send(0xb0, 64, 127)
    expect(await screen.findByText('Sustain pedal CC 64 · ch 1 does Praise.')).toBeInTheDocument()
    await waitFor(async () => expect((await bridge.getSettings()).hardware.mappings).toHaveLength(1))

    expect(controller().getSnapshot().feel).toBe('worship')
    send(0xb0, 64, 0)
    send(0xb0, 64, 127)
    expect(controller().getSnapshot().feel).toBe('praise')
  })

  it('plays drums from pads through the mixer, with the velocity curve', async () => {
    const trigger = vi.spyOn(AudioEngine.prototype, 'trigger').mockImplementation(() => {})
    renderApp()
    await userEvent.click(await screen.findByRole('tab', { name: 'Controllers' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Use MIDI devices' }))
    await screen.findByText('Practice Pad Kit')
    send(0x99, 38, 127)
    send(0x89, 38, 0)
    expect(trigger).toHaveBeenCalledTimes(1)
    expect(trigger.mock.calls[0][0]).toBe('snare')
    expect(trigger.mock.calls[0][2]).toEqual({ velocity: 1, bus: 'drums' })

    // Choosing a pad for the cross-stick moves that note to it.
    await userEvent.click(screen.getByRole('button', { name: 'Cross-stick pad' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose its pad' }))
    trigger.mockClear()
    send(0x99, 38, 90)
    expect(trigger).not.toHaveBeenCalled()
    await waitFor(async () => expect((await bridge.getSettings()).hardware.padMap['38']).toBe('rim'))
    send(0x99, 38, 64)
    expect(trigger.mock.calls[0][0]).toBe('rim')
  })

  it('learns a key for USB page-turner pedals', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('tab', { name: 'Controllers' }))
    await userEvent.click(screen.getByRole('button', { name: 'Learn Next song' }))
    await userEvent.keyboard('{PageDown}')
    expect(await screen.findByText('Key PageDown')).toBeInTheDocument()
    // Escape cancels learning instead of being captured.
    await userEvent.click(screen.getByRole('button', { name: 'Learn Stop' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Learn Stop' })).toBeInTheDocument()
    expect((await bridge.getSettings()).hardware.mappings.map((m) => m.action)).toEqual(['next-song'])
  })
})
