import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/beat-band'
})
async function open() {
  const bridge = createBrowserBridge(window.localStorage)
  const view = render(<SettingsProvider bridge={bridge}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
  const panel = within(await screen.findByRole('region', { name: 'Beat and band workspace' }))
  return { bridge, panel, view }
}
const name = (p: ReturnType<typeof within>): string => (p.getByRole('textbox', { name: 'Song name' }) as HTMLInputElement).value

describe('Beat & Band', () => {
  it('makes a full band song from one picture, in any key, and puts it on the stage', async () => {
    const { bridge, panel } = await open()
    await userEvent.click(panel.getByRole('tab', { name: 'Full band' }))
    await userEvent.click(panel.getByRole('button', { name: /^Yoruba/ }))
    expect(name(panel)).toMatch(/^Yoruba jùjú · D · Take/)
    expect(within(panel.getByRole('group', { name: 'Song map' })).getAllByRole('button')).toHaveLength(9)
    await userEvent.click(panel.getByRole('button', { name: 'Key up' }))
    expect(name(panel)).toMatch(/ · Eb · Take/)
    await userEvent.click(panel.getByRole('button', { name: 'Chords' }))
    expect(panel.getByRole('textbox', { name: 'Chord in bar 1' })).toHaveValue('Eb')
    expect(panel.getAllByRole('textbox', { name: /^Chord in bar/ })).toHaveLength(56)
    await userEvent.click(panel.getByRole('button', { name: 'Put on stage' }))
    await waitFor(() => expect(window.location.hash).toBe('#/live-stage'))
    const song = (await bridge.listLibrary('song')).find((s) => s.title.startsWith('Yoruba jùjú'))!
    expect(song.key).toBe('Eb')
    expect((await bridge.getSettings()).stageSetlistId).toBe('song:' + song.id)
  })

  it('adds and rests players, repeats a part, and stops you playing a wrong chord', async () => {
    const { panel } = await open()
    await userEvent.click(panel.getByRole('tab', { name: 'Full band' }))
    await userEvent.click(panel.getByRole('button', { name: /^Igbo/ }))
    const player = (n: string) => panel.getByRole('button', { name: n })
    await userEvent.click(player('Organ'))
    expect(player('Organ')).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(player('Organ'))
    expect(player('Organ')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(player('Drums'))
    expect(player('Drums')).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(player('Drums'))
    await userEvent.click(panel.getByRole('button', { name: 'Hear only Bass' }))
    await userEvent.click(panel.getByRole('button', { name: 'Hear everyone' }))
    expect(panel.getByRole('button', { name: 'Hear only Bass' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(panel.getByRole('button', { name: 'Repeat Chorus, part 3' }))
    expect(panel.getByRole('button', { name: 'Play this part' })).toBeEnabled()
    await userEvent.click(panel.getByRole('button', { name: 'Chords' }))
    fireEvent.change(panel.getByRole('textbox', { name: 'Chord in bar 2' }), { target: { value: 'H9' } })
    expect(panel.getByText('A chord needs fixing: look for the red box.')).toBeInTheDocument()
    expect(panel.getByRole('button', { name: 'Play this part' })).toBeDisabled()
    expect(panel.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('takes a pasted chord line, edits the beat, and keeps the song under Saved', async () => {
    const { panel } = await open()
    await userEvent.click(panel.getByRole('tab', { name: 'Single groove' }))
    await userEvent.click(panel.getByRole('button', { name: 'Hymns' }))
    await userEvent.click(within(panel.getByRole('group', { name: 'Grooves' })).getAllByRole('switch')[0])
    await userEvent.click(panel.getByRole('textbox', { name: 'Chord in bar 1' }))
    await userEvent.paste('G | D | Em | C | G | D')
    expect(panel.getAllByRole('textbox', { name: /^Chord in bar/ }).map((i) => (i as HTMLInputElement).value)).toEqual(['G', 'D', 'Em', 'C', 'G', 'D'])
    await userEvent.click(panel.getByRole('button', { name: 'Remove the last bar' }))
    expect(panel.getAllByRole('textbox', { name: /^Chord in bar/ })).toHaveLength(5)
    await userEvent.click(panel.getByRole('button', { name: 'Drum pattern' }))
    const step = panel.getByRole('button', { name: 'Snare step 2' })
    const before = step.getAttribute('aria-pressed')
    await userEvent.click(step)
    expect(step.getAttribute('aria-pressed')).not.toBe(before)
    const kept = name(panel)
    await userEvent.click(panel.getByRole('button', { name: 'Save' }))
    await userEvent.click(await panel.findByRole('tab', { name: 'Saved' }))
    expect(panel.getByRole('button', { name: kept })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens a carol and offers the ways to start from a recording', async () => {
    const { panel } = await open()
    await userEvent.click(panel.getByRole('tab', { name: 'Christmas' }))
    await userEvent.click(panel.getByRole('button', { name: /^Joy to the World/ }))
    expect(name(panel)).toBe('Joy to the World')
    expect(panel.getByRole('link', { name: 'Save as MP3' })).toHaveAttribute('download', 'joy-to-the-world.mp3')
    await userEvent.click(panel.getByRole('button', { name: 'Notes for each player' }))
    expect(panel.getByRole('region', { name: 'Instrument tracks' })).toBeInTheDocument()
    await userEvent.click(panel.getByRole('tab', { name: 'My recording' }))
    expect(panel.getByLabelText('Split a song')).toBeInTheDocument()
    expect(panel.queryByRole('button', { name: 'Play the band' })).not.toBeInTheDocument()
  })
})
