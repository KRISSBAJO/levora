import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { ErrorBoundary } from '../../src/renderer/src/components/ErrorBoundary'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { NAV_ITEMS } from '../../src/renderer/src/navigation'

const ORDER = ['drum-studio', 'keys-studio', 'guitar-studio', 'sax-studio', 'trumpet-studio', 'ai-studio']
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
    for (const item of NAV_ITEMS.filter((n) => !n.inside)) {
      expect(within(nav).getByRole('button', { name: item.label })).toBeInTheDocument()
    }
    expect(screen.getByRole('heading', { name: 'Welcome to Levora' })).toBeInTheDocument()
  })

  it('keeps every studio on one page, one tap away', async () => {
    renderApp()
    await userEvent.click(await navButton('Studios'))
    expect(window.location.hash).toBe('#/studios')
    const page = within(screen.getByRole('navigation', { name: 'Studios' }))
    expect(page.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(NAV_ITEMS.filter((n) => n.inside === 'studios').sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map((n) => n.label))
    await userEvent.click(page.getByRole('button', { name: 'Drum Studio' }))
    expect(window.location.hash).toBe('#/drum-studio')
    // The menu still shows where you are, and leads back.
    const menu = await navButton('Studios')
    expect(menu).toHaveAttribute('aria-current', 'page')
    await userEvent.click(menu)
    expect(screen.getByRole('heading', { name: 'Studios', level: 1 })).toBeInTheDocument()
  })

  it('opens the Marketplace', async () => {
    renderApp()
    await userEvent.click(await navButton('Marketplace'))
    expect(screen.getByRole('heading', { name: 'Marketplace', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Whole band packs' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/marketplace')
  })

  it('opens Rehearse, cues a section and keeps the transport on Home', async () => {
    renderApp()
    await userEvent.click(await navButton('Rehearse'))
    const bridge = await screen.findByRole('button', { name: /^Bridge/ })
    await userEvent.click(bridge)
    expect(bridge).toHaveAttribute('aria-current', 'step')
    await userEvent.click(screen.getByRole('button', {name:'Faster'}))
    const tempo = () => within(screen.getByRole('group', {name:'Tempo'})).getByText('73')
    expect(tempo()).toBeInTheDocument()
    await userEvent.click(await navButton('Home'))
    expect(screen.getByRole('button', {name:'Stop playback'})).toBeInTheDocument()
    expect(tempo()).toBeInTheDocument()
  })

  it('keeps the drum kit in view and picks a groove and a player in Rehearse', async () => {
    renderApp()
    await userEvent.click(await navButton('Rehearse'))
    expect(await screen.findByLabelText('Play drums with keys 1 to 9, rotate with arrow keys')).toBeInTheDocument()
    const list = () => within(screen.getByRole('list', {name:'Free play groove'}))
    const other = list().getAllByRole('button', {pressed:false}).find(b => /BPM/.test(b.textContent!))!
    const name = other.textContent!
    await userEvent.click(other)
    await waitFor(() => expect(list().getByRole('button', {name:(_, el) => el.textContent === name})).toHaveAttribute('aria-pressed', 'true'))
    const star = list().getAllByRole('button', {name:/to favourites/})[2]
    const starred = star.getAttribute('aria-label')!.replace(/^Add (.*) to favourites$/, '$1')
    await userEvent.click(star)
    expect(list().getAllByRole('listitem')[0]).toHaveTextContent(starred)
    const bass = within(screen.getByRole('region', {name:'Band'})).getByRole('button', {name:'Bass'})
    const was = bass.getAttribute('aria-pressed')
    await userEvent.click(bass)
    await waitFor(() => expect(bass).not.toHaveAttribute('aria-pressed', was!))
    expect(screen.getByRole('button', {name:'Ending'})).toBeDisabled()
  })

  it('switches theme and saves it', async () => {
    const bridge = renderApp()
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
    await userEvent.click(await navButton('Settings'))
    await userEvent.click(await screen.findByRole('tab', { name: /^Look/ }))
    await userEvent.click(await screen.findByRole('radio', { name: 'Light' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'))
    expect((await bridge.getSettings()).theme).toBe('light')
  })

  it('clamps an out-of-range default tempo', async () => {
    const bridge = renderApp()
    window.location.hash = '#/settings'
    await userEvent.click(await screen.findByRole('tab', { name: /^Playing/ }))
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
  }, 15000)

  it('stage mode hides the navigation', async () => {
    window.location.hash = '#/live-stage'
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: /Stage mode/ }))
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Exit stage/ }))
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })
})
