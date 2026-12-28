import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { PerformanceProvider, usePerformance } from '../../src/renderer/src/audio/PerformanceContext'
import { useLibrary } from '../../src/renderer/src/setlist/LibraryContext'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'

let perf: NonNullable<ReturnType<typeof usePerformance>>, lib: ReturnType<typeof useLibrary>
function Probe() { lib = useLibrary(); const p = usePerformance(); if (p) perf = p; return null }
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  localStorage.clear()
  location.hash = '#/live-stage'
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const live = () => perf.controller.getState()
const send = (a: Parameters<typeof perf.controller.dispatch>[0]) => act(() => perf.controller.dispatch(a))
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
async function stage() {
  render(<SettingsProvider bridge={createBrowserBridge(localStorage)}><PerformanceProvider><Probe /><App /></PerformanceProvider></SettingsProvider>)
  await screen.findByRole('tablist', { name: 'Band controls' })
  act(() => lib.setStage('starter:signature-lagos-fire'))
  await waitFor(() => expect(live().songTitle).toBeTruthy())
  tab('Band')
}

describe('the band under the Live Stage monitor', () => {
  it('rests a player and brings them back, and changes the sound of the keys', async () => {
    await stage()
    const seats = within(screen.getByRole('group', { name: 'Musicians on stage' }))
    for (const name of ['Drums', 'Bass', 'Keys', 'Organ', 'Percussion']) {
      const before = seats.getByRole('button', { name }).getAttribute('aria-pressed')
      fireEvent.click(seats.getByRole('button', { name }))
      await waitFor(() => expect(seats.getByRole('button', { name }).getAttribute('aria-pressed')).not.toBe(before))
      fireEvent.click(seats.getByRole('button', { name }))
      await waitFor(() => expect(seats.getByRole('button', { name }).getAttribute('aria-pressed')).toBe(before))
    }
    if (seats.getByRole('button', { name: 'Keys' }).getAttribute('aria-pressed') === 'false') fireEvent.click(seats.getByRole('button', { name: 'Keys' }))
    fireEvent.change(await seats.findByLabelText('Keys sound'), { target: { value: 'epiano' } })
    await waitFor(() => expect(seats.getByLabelText('Keys sound')).toHaveValue('epiano'))
  }, 15000)

  it('cues a moment for the next bar, and a second tap takes it back', async () => {
    await stage()
    tab('Moments')
    expect(screen.getByRole('button', { name: 'Fire up' })).toBeDisabled()
    expect(screen.getByText('Press Play first')).toBeInTheDocument()
    send({ type: 'play' })
    tap('Fire up')
    expect(live().director?.pending).toMatchObject({ cue: 'fire', when: 'bar' })
    tap('Fire up')
    expect(live().director?.pending).toBeUndefined()
    fireEvent.click(screen.getByRole('radio', { name: 'Section end' }))
    tap('Vamp')
    expect(live().director?.pending).toMatchObject({ cue: 'vamp', when: 'section' })
    // A waiting cue can be cancelled from any tab.
    tab('Band')
    tap('Cancel cue')
    expect(live().director?.pending).toBeUndefined()
    tab('Moments')
    fireEvent.click(screen.getByRole('radio', { name: 'Now' }))
    tap('Fire up')
    expect(live().intensity).toBe(5)
    fireEvent.click(screen.getByRole('radio', { name: 'Next bar' }))
  }, 15000)

  it('keeps every cue the band director had', async () => {
    await stage()
    const found = ['Moments', 'Solos', 'Groove'].flatMap((t) => {
      tab(t)
      return within(screen.getByRole('region', { name: 'Live Band Director' })).getAllByRole('button').length
    })
    expect(found).toEqual([8, 7, 6])
  }, 15000)

  it('locks the band and the deck, but never Stop', async () => {
    await stage()
    send({ type: 'play' })
    send({ type: 'lock', locked: true })
    expect(screen.getByRole('button', { name: 'Bass' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Band up a semitone' })).toBeDisabled()
    const deck = within(screen.getByRole('region', { name: 'Play controls' }))
    expect(deck.getByRole('button', { name: /^Build(?! section)/ })).toBeDisabled()
    // A knob is dragged, not clicked, so it must refuse by itself.
    tab('Levels')
    const knob = screen.getByLabelText('Drums level')
    fireEvent.change(knob, { target: { value: '0.5' } })
    expect(knob).toHaveValue('1')
    fireEvent.pointerDown(deck.getByRole('button', { name: /^Stop/ }), { button: 0 })
    expect(live().transport).toBe('stopped')
  }, 15000)

  it('the song map jumps to a section, and a second tap cancels', async () => {
    await stage()
    send({ type: 'play' })
    const map = () => within(screen.getByRole('navigation', { name: 'Song sections' })).getAllByRole('button')
    fireEvent.click(map()[2])
    expect(live().nextSection).toBe(2)
    fireEvent.click(map()[2])
    expect(live().nextSection ?? null).toBeNull()
  }, 15000)
})
