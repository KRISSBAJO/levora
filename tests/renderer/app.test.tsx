import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { ErrorBoundary } from '../../src/renderer/src/components/ErrorBoundary'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { NAV_ITEMS } from '../../src/renderer/src/navigation'

const navButton = async (name: string) =>
  within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('button', { name })

function renderApp() {
  const bridge = createBrowserBridge(window.localStorage)
  render(
    <SettingsProvider bridge={bridge}>
      <PerformanceProvider>
        <App />
      </PerformanceProvider>
    </SettingsProvider>
  )
  return bridge
}

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = ''
  document.documentElement.dataset.theme = ''
})

describe('App shell', () => {
  it('shows every navigation destination from the roadmap', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    for (const item of NAV_ITEMS) {
      expect(within(nav).getByRole('button', { name: item.label })).toBeInTheDocument()
    }
    expect(screen.getByRole('heading', { name: 'Welcome to Levora' })).toBeInTheDocument()
  })

  it('navigates to a planned screen and shows its phase', async () => {
    renderApp()
    await userEvent.click(await navButton('Marketplace'))
    expect(screen.getByRole('heading', { name: 'Marketplace', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Coming in Phase 12')).toBeInTheDocument()
    expect(window.location.hash).toBe('#/marketplace')
  })

  it('opens Studio, cues a section and keeps the transport on Home', async () => {
    renderApp()
    await userEvent.click(await navButton('Studio'))
    const bridge = await screen.findByRole('button', { name: /Bridge.*8.*bars/ })
    await userEvent.click(bridge)
    expect(bridge).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', {name:'Faster'}))
    expect(screen.getByRole('button', {name:'Focus'})).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByText(/73 BPM/)).toHaveLength(2)
    await userEvent.click(await navButton('Home'))
    expect(screen.getByRole('button', {name:'Stop playback'})).toBeInTheDocument()
    expect(screen.getByText(/73 BPM/)).toBeInTheDocument()
  })

  it('switches theme and saves it', async () => {
    const bridge = renderApp()
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
    await userEvent.click(await navButton('Settings'))
    await userEvent.click(await screen.findByRole('radio', { name: 'Light' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'))
    expect((await bridge.getSettings()).theme).toBe('light')
  })

  it('clamps an out-of-range default tempo', async () => {
    const bridge = renderApp()
    window.location.hash = '#/settings'
    const input = await screen.findByLabelText('Default tempo')
    await userEvent.clear(input)
    await userEvent.type(input, '900{Enter}')
    await waitFor(async () => expect((await bridge.getSettings()).defaultTempo).toBe(260))
    expect(input).toHaveValue('260')
  })

  it('toggles navigation labels with Ctrl+B', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    const bridge = renderApp()
    await screen.findByRole('heading', { name: 'Welcome to Levora' })
    await waitFor(async () => expect((await bridge.getSettings()).sidebarExpanded).toBe(true))
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true })
    await waitFor(async () => expect((await bridge.getSettings()).sidebarExpanded).toBe(false))
  })
})

describe('ErrorBoundary', () => {
  it('contains a crash and offers a retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Boom = (): never => {
      throw new Error('kaboom')
    }
    render(
      <ErrorBoundary area="Drum Studio">
        <Boom />
      </ErrorBoundary>
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Drum Studio hit a problem')
    expect(screen.getByRole('alert')).toHaveTextContent('kaboom')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('Live Stage', () => {
  it('plays, locks, and still panics with Esc while locked', async () => {
    window.location.hash = '#/live-stage'
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: /^Play/ }))
    expect(screen.getByRole('button', { name: /^Playing/ })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: /^Praise\s*Energetic accompaniment\s*P$/ }))
    expect(screen.getByText('Next bar: switch to Praise')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^Lock/ }))
    expect(screen.getByRole('button', { name: /Fill/ })).toBeDisabled()

    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: /^Play/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Ready to start')).toBeInTheDocument()
  })

  it('stage mode hides the navigation', async () => {
    window.location.hash = '#/live-stage'
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: /Stage mode/ }))
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Exit stage/ }))
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })
})
