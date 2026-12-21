import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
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
  const access = { inputs: new Map([[input.id, input]]), onstatechange: null }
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
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Mixer preset' }), 'Large sanctuary')
    expect(screen.getByRole('slider', { name: 'Room size' })).toHaveValue('3.2')
    await userEvent.click(screen.getByRole('button', { name: 'Save mix…' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Preset name' }), 'Main hall{Enter}')
    await waitFor(async () => expect((await bridge.getSettings()).mixerPresets.map((p) => p.name)).toEqual(['Main hall']))
    expect(screen.getByRole('option', { name: 'Main hall' })).toBeInTheDocument()
  })
})

describe('Outputs', () => {
  it('splits the house and the click and says where each goes', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('tab', { name: 'Outputs' }))
    const summary = screen.getByRole('complementary', { name: 'Output summary' })
    expect(within(summary).getByText(/Outputs 1–2:/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /Split: house left/ }))
    await waitFor(() => expect(within(summary).getByText(/Output 2:/)).toBeInTheDocument())
    expect(within(summary).getByText(/musicians, click and drums at 40 %/)).toBeInTheDocument()
    expect((await bridge.getSettings()).routing.mode).toBe('split')

    await userEvent.click(screen.getByRole('radio', { name: /Audio interface/ }))
    expect(await within(summary).findByRole('alert')).toHaveTextContent(/4 or more/)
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
    expect(await screen.findByRole('status')).toHaveTextContent('Sustain pedal CC 64 · ch 1 does Praise.')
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

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Note 38 drum' }), 'Cross-stick')
    await waitFor(async () => expect((await bridge.getSettings()).hardware.padMap['38']).toBe('rim'))
    send(0x99, 38, 64)
    expect(trigger.mock.calls[1][0]).toBe('rim')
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
