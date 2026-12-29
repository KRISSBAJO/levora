import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { builtInKit, kitSampleIds, type SampleInfo } from '@shared/kit'
import { App } from '../../src/renderer/src/App'
import { AudioEngine } from '../../src/renderer/src/audio/engine'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { bridge, createBrowserBridge } from '../../src/renderer/src/bridge'
import { keepOwnSound, removeOwnSound } from '../../src/renderer/src/keys/ownSounds'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'

const sample = (id: string, name: string): SampleInfo => ({ id, name, bytes: 48_000, durationSeconds: 0.5, sampleRate: 48_000, channels: 1 })
const mine = () => {
  const kit = { ...structuredClone(builtInKit()), id: 'kit-1', name: 'Church kit' }
  kit.instruments.snare.layers = [{ maxVelocity: 1, samples: [{ sampleId: 'a', name: 'Tight snare' }] }]
  return kit
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  location.hash = '#/my-library'
})
afterEach(() => vi.restoreAllMocks())

function show() {
  const settings = createBrowserBridge(localStorage)
  render(<SettingsProvider bridge={settings}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
  return settings
}
const shelf = (name: RegExp) => screen.findByRole('tab', { name })

describe('My Library', () => {
  it('puts another kit on the stage', async () => {
    const kit = mine()
    expect(kitSampleIds(kit)).toEqual(['a'])
    vi.spyOn(bridge, 'listKits').mockResolvedValue([builtInKit(), kit])
    const settings = show()
    await userEvent.click(await screen.findByRole('button', { name: 'Play Church kit' }))
    await waitFor(async () => expect((await settings.getSettings()).activeKitId).toBe('kit-1'))
    expect(await screen.findByRole('button', { name: 'Church kit, playing now' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('plays a drum sound, and only lets go of one no kit uses, after asking', async () => {
    vi.spyOn(bridge, 'listKits').mockResolvedValue([builtInKit(), mine()])
    vi.spyOn(bridge, 'listSamples').mockResolvedValue([sample('a', 'Tight snare'), sample('b', 'Old clap')])
    const data = new ArrayBuffer(4)
    vi.spyOn(bridge, 'readSample').mockResolvedValue(data)
    const hear = vi.spyOn(AudioEngine.prototype, 'hearTake').mockResolvedValue()
    const gone = vi.spyOn(bridge, 'deleteSample').mockResolvedValue()
    show()
    const tab = await shelf(/^Drum sounds/)
    await waitFor(() => expect(tab).toHaveTextContent('2'))
    await userEvent.click(tab)
    await userEvent.click(screen.getByRole('button', { name: 'Hear Old clap' }))
    await waitFor(() => expect(hear).toHaveBeenCalledWith(data))
    expect(screen.getByRole('button', { name: 'Delete Tight snare' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Delete Old clap' }))
    expect(gone).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete Old clap' }))
    expect(gone).toHaveBeenCalledExactlyOnceWith('b')
  })

  it('keeps a sound of your own while a keys scene plays it', async () => {
    const take = { midi: 60, rate: 48_000, data: [new Float32Array(480)] }
    show()
    await shelf(/^My sounds/)
    await keepOwnSound({ id: 'own:h-used', name: 'Choir', made: '2026-12-29', takes: [take] } as never)
    await keepOwnSound({ id: 'own:h-free', name: 'Bell', made: '2026-12-29', takes: [take] } as never)
    localStorage.setItem('levora.keysStudio', JSON.stringify({ any: [{ sound: 'own:h-used' }] }))
    await userEvent.click(await shelf(/^My sounds/))
    const page = screen.getByRole('tabpanel')
    expect(within(page).getByRole('button', { name: 'Delete Choir' })).toBeDisabled()
    await userEvent.click(within(page).getByRole('button', { name: 'Delete Bell' }))
    await userEvent.click(within(page).getByRole('button', { name: 'Yes, delete Bell' }))
    await waitFor(() => expect(within(page).queryByText('Bell')).toBeNull())
    expect(within(page).getByText('Choir')).toBeInTheDocument()
    await removeOwnSound('own:h-used')
  })
})
