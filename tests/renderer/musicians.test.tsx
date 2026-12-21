import { render, screen, waitFor, within } from '@testing-library/react'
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

  it('selects the bass guitarist and its style', async () => {
    const user = userEvent.setup()
    const toggle = await screen.findByRole('switch', { name: 'Bass guitarist plays' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.click(toggle)
    await waitFor(() => expect(saved().band.bass.on).toBe(true))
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
    const sounds = screen.getByRole('radiogroup', { name: 'Keyboard sound' })
    await user.click(within(sounds).getByRole('radio', { name: /^Electric piano/ }))
    await waitFor(() => expect(saved().band.keys.sound).toBe('epiano'))
    await user.click(screen.getByRole('switch', { name: 'Worship pad underneath' }))
    await waitFor(() => expect(saved().band.keys.padUnder).toBe(true))
    await user.click(within(sounds).getByRole('radio', { name: /^Strings/ }))
    expect(screen.getByRole('switch', { name: 'Worship pad underneath' })).toBeDisabled()
    expect(screen.getByLabelText('Keys now')).toHaveTextContent('No chords yet')
    expect(within(screen.getByRole('region', { name: 'Coming to the band' })).queryByText('Keyboardist')).toBeNull()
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
