import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { makeWav } from '../wavFixture'

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/drum-studio'
})

function renderStudio() {
  const bridge = createBrowserBridge(window.localStorage)
  // PerformanceProvider and the editor use the module-level bridge; share state through it.
  Object.assign(window, { levora: undefined })
  render(
    <SettingsProvider bridge={bridge}>
      <PerformanceProvider>
        <App />
      </PerformanceProvider>
    </SettingsProvider>
  )
  return bridge
}

const wavFile = (name: string, seed = 1): File => {
  const bytes = makeWav({ seed })
  const file = new File([bytes.slice().buffer as ArrayBuffer], name, { type: 'audio/wav' })
  // jsdom's File may lack arrayBuffer(); provide it.
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer.slice(0) })
  return file
}

describe('Drum Studio', () => {
  it('shows every kit piece as a playable button', async () => {
    renderStudio()
    const kit = await screen.findByRole('group', { name: 'Drum kit' })
    for (const name of ['Kick', 'Snare', 'Cross-stick', 'Hi-hat closed', 'Hi-hat open', 'Hi-hat pedal', 'High tom', 'Middle tom', 'Floor tom', 'Crash 1', 'Crash 2', 'Ride', 'Splash', 'Cowbell', 'Tambourine', 'Shaker']) {
      expect(within(kit).getByRole('button', { name: new RegExp(`^${name},`) })).toBeInTheDocument()
    }
  })

  it('selects a piece by keyboard and shows its settings', async () => {
    renderStudio()
    await screen.findByRole('group', { name: 'Drum kit' })
    await userEvent.keyboard('x')
    expect(screen.getByRole('complementary', { name: 'Kick settings' })).toBeInTheDocument()
  })

  it('makes an editable copy on the first edit and keeps the built-in kit', async () => {
    renderStudio()
    await screen.findByRole('group', { name: 'Drum kit' })
    fireEvent.change(screen.getByRole('slider', { name: 'Pitch' }), { target: { value: '3' } })
    expect(await screen.findByText(/Made an editable copy called "My kit"/)).toBeInTheDocument()
    const select = screen.getByRole('combobox', { name: 'Kit' }) as HTMLSelectElement
    await waitFor(() => expect(select.selectedOptions[0].textContent).toBe('My kit'))
    expect([...select.options].map((o) => o.textContent)).toContain('Levora Studio (built-in)')
    await waitFor(() => expect(screen.getByRole('slider', { name: 'Pitch' })).toHaveValue('3'))
    await userEvent.click(screen.getByRole('button', { name: 'Reset pitch' }))
    await waitFor(() => expect(screen.getByRole('slider', { name: 'Pitch' })).toHaveValue('0'))
  })

  it('imports WAV files and assigns them to the selected drum as round-robins', async () => {
    renderStudio()
    await screen.findByRole('group', { name: 'Drum kit' })
    await userEvent.click(screen.getByRole('tab', { name: 'Sounds' }))
    const input = screen.getByLabelText('Choose WAV files')
    await userEvent.upload(input, [wavFile('snare-1.wav', 1), wavFile('snare-2.wav', 2)])
    expect(await screen.findByText(/Imported 2 samples\./)).toBeInTheDocument()
    const panel = screen.getByRole('complementary', { name: 'Snare settings' })
    expect(within(panel).getByText('snare-1')).toBeInTheDocument()
    expect(within(panel).getByText('snare-2')).toBeInTheDocument()
    expect(within(panel).getByText('2 sounds of your own')).toBeInTheDocument()
    // One layer holding both, so they take turns.
    await userEvent.click(within(panel).getByRole('button', { name: 'Soft and hard hits' }))
    expect(within(panel).getByText('Every hit')).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Back to the built-in sound' }))
    expect(await within(panel).findAllByText('Built-in sound')).toHaveLength(2)
    expect(within(panel).getByRole('button', { name: 'Add snare-1 to Snare' })).toBeEnabled()
  })

  it('rejects files that are not WAV with a clear message', async () => {
    renderStudio()
    await screen.findByRole('group', { name: 'Drum kit' })
    const bad = new File(['not audio'], 'song.mp3', { type: 'audio/mpeg' })
    await userEvent.click(screen.getByRole('tab', { name: 'Sounds' }))
    await userEvent.upload(screen.getByLabelText('Choose WAV files'), bad, { applyAccept: false })
    expect(await screen.findByRole('alert')).toHaveTextContent('song.mp3: only .wav files are supported')
  })
})

it('saves an arrangement without replacing the live song or band', async()=>{
  const bridge=renderStudio()
  const before=await bridge.getSettings()
  await userEvent.click(within(await screen.findByRole('main')).getByRole('button',{name:'Beat & Band'}))
  const panel=within(await screen.findByRole('region',{name:'Beat and band workspace'}))
  await userEvent.click(panel.getByRole('tab',{name:'Single groove'}))
  await userEvent.click(panel.getByRole('switch',{name:/^Fast Praise/}))
  await userEvent.click(panel.getByRole('button',{name:'Suggest chords'}))
  await userEvent.click(panel.getByRole('button',{name:'Save'}))
  expect(await panel.findByText(/^Saved\. It is in your songs/)).toBeInTheDocument()
  const after=await bridge.getSettings()
  expect(after.stageSetlistId).toEqual(before.stageSetlistId)
  expect(after.band).toEqual(before.band)
  const reopened=createBrowserBridge(window.localStorage)
  const saved=(await reopened.listLibrary('song')).find(s=>s.sections[0].chords==='C | F | G | C')
  expect(saved).toBeDefined()
  expect((await reopened.listGrooves()).some(g=>g.id===saved!.grooves[saved!.feel])).toBe(true)
})

it('lets an operator assign a library WAV to the selected drum',async()=>{
  renderStudio()
  await userEvent.click(await screen.findByRole('tab',{name:'Sounds'}))
  await userEvent.upload(screen.getByLabelText('Import WAV files'),wavFile('test-hit.wav'))
  await userEvent.click(await screen.findByRole('button',{name:'Add test-hit to Snare'}))
  expect(await screen.findByRole('button',{name:'Remove test-hit'})).toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Add test-hit to Snare'})).toBeNull()
})

it('chooses a drum from its picture and keeps whole-kit actions in one menu',async()=>{
  renderStudio()
  const kit=within(await screen.findByRole('group',{name:'Drum kit'}))
  const cowbell=kit.getByRole('button',{name:/^Cowbell,/})
  await userEvent.click(cowbell)
  expect(cowbell).toHaveAttribute('aria-pressed','true')
  expect(screen.getByRole('complementary',{name:'Cowbell settings'})).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button',{name:'Kits'}))
  expect(screen.getByRole('button',{name:'Delete this kit'})).toBeDisabled()
  await userEvent.click(screen.getByRole('button',{name:'Copy this kit'}))
  const select=screen.getByRole('combobox',{name:'Kit'}) as HTMLSelectElement
  await waitFor(()=>expect(select.selectedOptions[0].textContent).toBe('Levora Studio copy'))
  await waitFor(()=>expect(select).toBeEnabled())
  await userEvent.click(screen.getByRole('button',{name:'Kits'}))
  await userEvent.click(screen.getByRole('button',{name:'Delete this kit'}))
  expect(select.selectedOptions[0].textContent).toBe('Levora Studio copy')
  await userEvent.click(screen.getByRole('button',{name:'Delete'}))
  expect(await screen.findByText(/Deleted "Levora Studio copy"/)).toBeInTheDocument()
})

