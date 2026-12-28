import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { chartKey } from '../../src/renderer/src/band/BandControls'
import { DEFAULT_BAND } from '../../src/shared/band/settings'
import { createSetlist, createSong, songItem } from '../../src/shared/setlist'

const songs = [{ ...createSong('a', 'First Song'), key: 'G', bpm: 72 }, { ...createSong('b', 'Second Song'), key: 'A', bpm: 78 }]
beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.localStorage.setItem('levora.library', JSON.stringify({
    song: Object.fromEntries(songs.map((s) => [s.id, s])), template: {},
    setlist: { s: { ...createSetlist('s', 'Sunday'), items: [songItem('a'), songItem('b')] } }
  }))
  window.localStorage.setItem('levora.settings', JSON.stringify({ stageSetlistId: 's', stageSetlistIndex: 0 }))
})
const open = (hash: string): void => {
  window.location.hash = hash
  render(<SettingsProvider bridge={createBrowserBridge(window.localStorage)}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
}
const saved = (): (string | undefined)[] => JSON.parse(window.localStorage.getItem('levora.library')!).setlist.s.items.map((i: { after?: string }) => i.after)

describe('the strip between songs', () => {
  it('and the band panel agree on the key: the one written on the song', () => {
    const sections = [{ name: 'Verse', bars: 2, chords: 'F C' }]
    expect(chartKey({ sections, songKey: { tonic: 5, minor: false } }, DEFAULT_BAND)?.name).toBe('F')
  })
  it('shows both songs with their keys, and saves the choice with the service', async () => {
    open('#/live-stage')
    const flow = within(await screen.findByRole('region', { name: 'Between songs' }))
    await flow.findByText('Second Song')
    expect(flow.getByText('G · 72 BPM')).toBeInTheDocument()
    expect(flow.getByText('A · 78 BPM')).toBeInTheDocument()
    expect(flow.getByRole('radio', { name: 'Stop' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(flow.getByRole('radio', { name: 'Straight on' }))
    await waitFor(() => expect(saved()).toEqual(['straight', undefined]))
    fireEvent.click(flow.getByRole('button', { name: 'Every song' }))
    await waitFor(() => expect(saved()).toEqual(['straight', 'straight']))
    // The last song has nothing to run into.
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }))
    await flow.findByText('Last song')
    expect(flow.queryByRole('radio', { name: 'Straight on' })).toBeNull()
  })
  it('H holds the pad and lets it go; the lock keeps it as it is; Esc always ends it', async () => {
    open('#/live-stage')
    const pad = await screen.findByRole('button', { name: 'Hold the pad, G' })
    fireEvent.keyDown(document.body, { key: 'h' })
    expect(pad).toHaveAttribute('aria-pressed', 'true')
    fireEvent.keyDown(document.body, { key: 'h' })
    expect(pad).toHaveAttribute('aria-pressed', 'false')
    fireEvent.keyDown(document.body, { key: 'h' })
    fireEvent.keyDown(document.body, { key: 'l' })
    fireEvent.keyDown(document.body, { key: 'h' })
    expect(pad).toHaveAttribute('aria-pressed', 'true')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(pad).toHaveAttribute('aria-pressed', 'false')
  })
  it('can be planned ahead in Setlists', async () => {
    open('#/setlists')
    fireEvent.click(await screen.findByRole('button', { name: /^Sunday/ }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'After item 1' }), { target: { value: 'pad' } })
    expect(screen.queryByRole('combobox', { name: 'After item 2' })).toBeNull()
    await waitFor(() => expect(saved()[0]).toBe('pad'), { timeout: 3000 })
  })
})
