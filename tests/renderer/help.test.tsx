import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/home'
})

function renderApp() {
  return render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider>
        <App />
      </PerformanceProvider>
    </SettingsProvider>
  )
}

describe('Help', () => {
  it('opens with F1 or from the navigation, and finds a guide by searching', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.keyboard('{F1}')
    expect(await screen.findByRole('heading', { name: 'Help', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Help' })).toHaveAttribute('aria-current', 'page')

    await user.type(screen.getByRole('searchbox', { name: 'Search help' }), 'crackles')
    const results = screen.getByRole('region', { name: 'Search results' })
    await user.click(within(results).getByRole('button', { name: /^Troubleshooting/ }))
    const article = screen.getByRole('article', { name: 'Troubleshooting' })
    expect(within(article).getByText(/Bluetooth speakers and headphones always add a delay/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '← All help' }))
    // The search is kept on the way back.
    expect(screen.getByRole('searchbox', { name: 'Search help' })).toHaveValue('crackles')
    await user.clear(screen.getByRole('searchbox', { name: 'Search help' }))
    await user.click(within(screen.getByRole('region', { name: 'Leading worship' })).getByRole('button', { name: /^The Live Stage/ }))
    expect(screen.getByText('Panic: silence everything now')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open Live Stage' }))
    await waitFor(() => expect(window.location.hash).toBe('#/live-stage'))
  })

  it('walks through a tutorial and remembers the progress', async () => {
    const user = userEvent.setup()
    const first = renderApp()
    await user.click(await screen.findByRole('button', { name: 'Help' }))
    await user.click(within(screen.getByRole('region', { name: 'Tutorials' })).getByRole('button', { name: /^Your first rehearsal/ }))
    expect(screen.getByRole('progressbar', { name: 'Tutorial progress' })).toHaveAttribute('aria-valuenow', '0')
    await user.click(screen.getByRole('button', { name: 'Check the sound: mark as done' }))
    await user.click(screen.getByRole('button', { name: 'Press Play: mark as done' }))
    expect(screen.getByText('2 of 7 done')).toBeInTheDocument()
    first.unmount()

    window.location.hash = '#/help'
    renderApp()
    expect(within(await screen.findByRole('region', { name: 'Tutorials' })).getByText(/2 of 7/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Your first rehearsal/ }))
    await user.click(screen.getByRole('button', { name: 'Start again' }))
    expect(screen.getByText('0 of 7 done')).toBeInTheDocument()
  })
})
