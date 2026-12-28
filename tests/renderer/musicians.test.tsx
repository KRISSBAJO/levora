import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { DEFAULT_SETTINGS } from '@shared/types'

const saved = () => JSON.parse(window.localStorage.getItem('levora.settings')!)

describe('Musicians screen', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    window.localStorage.setItem('levora.settings', JSON.stringify(DEFAULT_SETTINGS))
    window.location.hash = '#/musicians'
    render(
      <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
        <PerformanceProvider>
          <App />
        </PerformanceProvider>
      </SettingsProvider>
    )
  })

  it('adds a signature sound to the band, and opens one on the stage', async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Signature sounds' }))
    expect(screen.queryByRole('article', { name: 'River of Kora' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Worship' }))
    const card = within(await screen.findByRole('article', { name: 'River of Kora' }))
    await user.click(card.getByRole('button', { name: 'Add River of Kora to the band' }))
    await waitFor(() => expect(saved().band.signature).toBe('river-of-kora'))
    await user.click(card.getByRole('button', { name: 'Remove River of Kora from the band' }))
    await waitFor(() => expect(saved().band).not.toHaveProperty('signature'))
    await user.click(screen.getByRole('radio', { name: 'African praise' }))
    await user.click(screen.getByRole('button', { name: 'Perform Lagos Fire' }))
    await waitFor(() => expect(saved().stageSetlistId).toBe('starter:signature-lagos-fire'))
    await user.click(await screen.findByRole('tab', { name: 'Signature' }))
    const pick = within(screen.getByRole('radiogroup', { name: 'Signature sound' }))
    await waitFor(() => expect(pick.getByRole('radio', { name: 'Lagos Fire' })).toBeChecked())
    await user.click(pick.getByRole('radio', { name: 'Throne Room' }))
    await waitFor(() => expect(pick.getByRole('radio', { name: 'Throne Room' })).toBeChecked())
    // A stage song's change is for this rehearsal only; the saved band is untouched.
    expect(saved().band).not.toHaveProperty('signature')
  }, 20_000)

  it('selects the bass guitarist and its style', async () => {
    const user = userEvent.setup()
    const toggle = await screen.findByRole('switch', { name: 'Bass guitarist plays' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.click(toggle)
    await waitFor(() => expect(saved().band.bass.on).toBe(true))
    // The details stay out of sight until the player's picture is tapped.
    expect(screen.queryByRole('radiogroup', { name: 'Bass style' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Bass guitarist settings' }))
    await user.click(screen.getByRole('radio', { name: /^Slap/ }))
    await waitFor(() => expect(saved().band.bass.style).toBe('slap'))
    expect(screen.getByRole('radio', { name: /^Slap/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Bass now')).toHaveTextContent('No chords yet')
  })

  it('selects the keyboardist, its sound and a pad underneath', async () => {
    const user = userEvent.setup()
    const toggle = await screen.findByRole('switch', { name: 'Keyboardist plays' })
    await user.click(toggle)
    await waitFor(() => expect(saved().band.keys.on).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Keyboardist settings' }))
    const sounds = screen.getByRole('radiogroup', { name: 'Keyboard sound' })
    await user.click(within(sounds).getByRole('radio', { name: /^Electric piano/ }))
    await waitFor(() => expect(saved().band.keys.sound).toBe('epiano'))
    await user.click(screen.getByRole('switch', { name: 'Worship pad underneath' }))
    await waitFor(() => expect(saved().band.keys.padUnder).toBe(true))
    await user.click(within(sounds).getByRole('radio', { name: /^Strings/ }))
    expect(screen.getByRole('switch', { name: 'Worship pad underneath' })).toBeDisabled()
    expect(screen.getByLabelText('Keys now')).toHaveTextContent('No chords yet')
    expect(screen.queryByRole('region', { name: 'Coming to the band' })).toBeNull()
  })

  it('selects the organist, drawbars and rotary speaker', async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('switch', { name: 'Organist plays' }))
    await waitFor(() => expect(saved().band.organ.on).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Organist settings' }))
    await user.click(screen.getByRole('button', { name: 'Fine-tune the tone' }))
    await user.click(within(screen.getByRole('radiogroup', { name: 'Organ style' })).getByRole('radio', { name: /^Gospel/ }))
    await waitFor(() => expect(saved().band.organ.style).toBe('gospel'))
    const presets = screen.getByRole('radiogroup', { name: 'Drawbar preset' })
    expect(within(presets).getByRole('radio', { name: 'Gospel' })).toHaveAttribute('aria-checked', 'true')
    await user.click(within(presets).getByRole('radio', { name: 'Full organ' }))
    await waitFor(() => expect(saved().band.organ.drawbars).toEqual([8, 8, 8, 8, 8, 8, 8, 8, 8]))
    fireEvent.change(screen.getByRole('slider', { name: 'Drawbar 1′' }), { target: { value: '3' } })
    await waitFor(() => expect(saved().band.organ.drawbars[8]).toBe(3))
    expect(screen.getByText('Your own setting')).toBeInTheDocument()
    await user.click(within(screen.getByRole('radiogroup', { name: 'Rotary speaker' })).getByRole('radio', { name: /^Fast/ }))
    await waitFor(() => expect(saved().band.organ.rotary).toBe('fast'))
    expect(screen.getByLabelText('Organ now')).toHaveTextContent('No chords yet')
  })

  it('selects the percussionist, an ensemble and its drums', async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('switch', { name: 'Percussionist plays' }))
    await waitFor(() => expect(saved().band.percussion.on).toBe(true))
    await user.click(screen.getByRole('button', { name: 'Percussionist settings' }))
    await user.click(screen.getByRole('button', { name: 'Choose the drums' }))
    await user.click(within(screen.getByRole('radiogroup', { name: 'Ensemble' })).getByRole('radio', { name: /^Afrobeat/ }))
    await waitFor(() => expect(saved().band.percussion).toMatchObject({ ensemble: 'afrobeat', drums: { djembe: true, talking: true, bongos: false } }))
    expect(screen.getByRole('switch', { name: 'Djembe' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('switch', { name: 'Bongos' }))
    await waitFor(() => expect(saved().band.percussion.drums.bongos).toBe(true))
    for (const name of ['Gángan · Talking drum', 'Congas', 'Bongos', 'Ṣẹ̀kẹ̀rẹ̀', 'Djembe']) await user.click(screen.getByRole('switch', { name }))
    expect(screen.getByText(/No drums selected/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio',{name:/Nigerian Praise/}))
    await waitFor(()=>expect(saved().band.percussion.drums).toMatchObject({talking:true,dundun:true,bata:true,agogo:true,ogene:false}))
  })

  it('sets the arrangement, the band key and following a live player', async () => {
    const user = userEvent.setup()
    const card = await screen.findByRole('region', { name: 'Band coordination' })
    expect(within(card).getByRole('radio', { name: 'Build up' })).toHaveAttribute('aria-checked', 'true')
    await user.click(within(card).getByRole('radio', { name: 'All in' }))
    await waitFor(() => expect(saved().band.arrangement).toBe('everyone'))
    await user.type(screen.getByLabelText('Free-play chords'), 'G | D | Em | C')
    await waitFor(() => expect(within(card).getByLabelText('Written key')).toHaveTextContent('G'))
    await user.click(within(card).getByRole('button', { name: 'Band up a semitone' }))
    await user.click(within(card).getByRole('button', { name: 'Band up a semitone' }))
    await waitFor(() => expect(saved().band.transpose).toBe(2))
    expect(within(card).getByLabelText('Written key')).toHaveTextContent('A')
    expect(within(card).getByLabelText('Band transposition')).toHaveTextContent('+2 semitones')
    await user.click(within(card).getByRole('switch', { name: 'Follow the live chords' }))
    await waitFor(() => expect(saved().band.followLive).toBe(true))
  })

  it('checks and transposes the free-play chords', async () => {
    const user = userEvent.setup()
    const field = await screen.findByLabelText('Free-play chords')
    await user.type(field, 'G | Hm')
    expect(screen.getByText('Not a chord: Hm')).toBeInTheDocument()
    await user.clear(field)
    await user.type(field, 'G | C D')
    await user.click(screen.getByRole('button', { name: 'Transpose up a semitone' }))
    await waitFor(() => expect(saved().band.vamp).toBe('G# | C# D#'))
    await user.click(screen.getByRole('button', { name: 'Transpose down a semitone' }))
    await waitFor(() => expect(saved().band.vamp).toBe('G | C D'))
  })
})
