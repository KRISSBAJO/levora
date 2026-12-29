import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { AudioEngine } from '../../src/renderer/src/audio/engine'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'

let input: { id: string; name: string; state: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }
let drums: string[]
let notes: number[]

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.location.hash = '#/drum-studio'
  input = { id: 'k', name: 'MPK Mini Mk II', state: 'connected', onmidimessage: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: vi.fn(async () => ({ inputs: new Map([[input.id, input]]), outputs: new Map(), onstatechange: null })) })
  drums = []
  notes = []
  vi.spyOn(AudioEngine.prototype, 'trigger').mockImplementation((id) => { drums.push(id) })
  vi.spyOn(AudioEngine.prototype, 'playHand').mockImplementation((_, midi) => { notes.push(midi); return { release: () => {} } })
})
afterEach(() => {
  vi.restoreAllMocks()
  delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess
})

const send = (...bytes: number[]) => act(async () => { input.onmidimessage?.({ data: new Uint8Array(bytes) }) })
const PADS = [37, 36, 42, 82, 40, 38, 46, 44]

async function connect() {
  render(<SettingsProvider bridge={createBrowserBridge(window.localStorage)}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
  await userEvent.click(await screen.findByRole('button', { name: 'Connect pads' }))
  return screen.findByRole('region', { name: 'Your pads' })
}

describe('real pads in Drum Studio', () => {
  it('finds each pad by hitting it, lights it, and changes its drum', async () => {
    const panel = await connect()
    await userEvent.click(await within(panel).findByRole('button', { name: 'Set up my pads' }))
    for (let i = 0; i < PADS.length; i++) {
      await within(panel).findByText(`Hit pad ${i + 1}`)
      await send(0x99, PADS[i], 100)
      if (i === 0) {
        await send(0x99, PADS[0], 100)
        await within(panel).findByText('That was pad 1.')
      }
    }
    await within(panel).findByText('Now press any piano key')
    await send(0x90, 60, 100)
    const kick = await within(panel).findByRole('button', { name: 'Pad 1, Kick' })

    drums.length = 0
    await send(0x99, 37, 100)
    expect(drums).toEqual(['kick'])
    expect(kick.dataset.lit).toBe('true')
    expect(within(screen.getByRole('group', { name: 'Drum kit' })).getByRole('button', { name: /^Kick,/ })).toHaveAttribute('aria-pressed', 'true')

    const cowbell = within(screen.getByRole('group', { name: 'Drum kit' })).getByRole('button', { name: /^Cowbell,/ })
    act(() => cowbell.focus())
    await userEvent.keyboard('{Enter}')
    await within(panel).findByRole('button', { name: 'Pad 1, Cowbell' })
  })

  it('says when a pad sends a control, and stops when cancelled', async () => {
    const panel = await connect()
    await userEvent.click(await within(panel).findByRole('button', { name: 'Set up my pads' }))
    await send(0xb9, 20, 127)
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Press CC')
    await userEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))
    await within(panel).findByRole('button', { name: 'Set up my pads' })
  })

  it('keeps the pads as drums while the keys play in Keys Studio', async () => {
    await connect()
    act(() => { window.location.hash = '#/keys-studio' })
    await screen.findByRole('group', { name: 'Piano keys' })
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    await send(0x99, 36, 100)
    expect(drums).toEqual(['kick'])
    expect(notes).toEqual([])
    await send(0x90, 60, 100)
    expect(notes).toContain(60)
    expect(drums).toEqual(['kick'])
  })
})
