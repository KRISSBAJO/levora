import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSetlist, createSong, songItem } from '@shared/setlist'
import { App } from '../../src/renderer/src/App'
import { bridge } from '../../src/renderer/src/bridge'
import { PerformanceProvider, usePerformance } from '../../src/renderer/src/audio/PerformanceContext'
import type { PerformanceController } from '../../src/renderer/src/audio/performance'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'

let controller: PerformanceController
function Peek() { controller = usePerformance()?.controller ?? controller; return null }
const start = () => render(<SettingsProvider bridge={bridge}><PerformanceProvider><Peek /><App /></PerformanceProvider></SettingsProvider>)
const settings = () => JSON.parse(window.localStorage.getItem('levora.settings')!)

describe('Home', () => {
  beforeEach(async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
    window.localStorage.clear()
    window.location.hash = '#/home'
    await bridge.saveLibrary('song', { ...createSong('a', 'First Song'), bpm: 90 })
    await bridge.saveLibrary('song', { ...createSong('b', 'Second Song'), bpm: 120 })
    await bridge.saveLibrary('setlist', { ...createSetlist('s', 'Sunday'), date: '', items: [songItem('a'), songItem('b'), { ...songItem(''), label: 'Offering' }] })
  })

  it('offers saved services, and puts one on stage with a tap', async () => {
    start()
    expect(await screen.findByRole('heading', { name: 'Welcome to Levora' })).toBeInTheDocument()
    fireEvent.click(within(await screen.findByRole('list', { name: 'Your services' })).getByRole('button', { name: /Sunday/ }))
    expect(await screen.findByRole('heading', { name: 'Sunday', level: 1 })).toBeInTheDocument()
    const songs = within(screen.getByRole('list', { name: 'Songs in this service' }))
    expect(songs.getByRole('button', { name: '1. First Song, 90 BPM' })).toHaveAttribute('aria-current', 'step')
    expect(songs.getByRole('button', { name: '3. Offering: choose a song' })).toBeInTheDocument()
  })
  it('opens the stage at the song tapped', async () => {
    await bridge.updateSettings({ stageSetlistId: 's', stageSetlistIndex: 0 })
    start()
    fireEvent.click(await screen.findByRole('button', { name: '2. Second Song, 120 BPM' }))
    expect(window.location.hash).toBe('#/live-stage')
    await waitFor(() => expect(settings().stageSetlistIndex).toBe(1))
  })
  it('never changes the song while the band plays', async () => {
    await bridge.updateSettings({ stageSetlistId: 's', stageSetlistIndex: 0 })
    start()
    await screen.findByRole('list', { name: 'Songs in this service' })
    act(() => controller.dispatch({ type: 'play' }))
    expect(await screen.findByRole('button', { name: 'Back to the stage' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check the service' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '2. Second Song, 120 BPM' }))
    expect(window.location.hash).toBe('#/live-stage')
    expect(settings().stageSetlistIndex).toBe(0)
    act(() => controller.dispatch({ type: 'stop' }))
  })
  it('has a picture for each room', async () => {
    start()
    fireEvent.click(within(await screen.findByRole('navigation', { name: 'Go to' })).getByRole('button', { name: 'Keys Studio' }))
    expect(window.location.hash).toBe('#/keys-studio')
  })
})
