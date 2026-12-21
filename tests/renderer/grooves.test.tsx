import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

function renderAt(route: string) {
  window.location.hash = `#/${route}`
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

describe('Pattern Editor', () => {
  it('shows the 4/4 worship groove on a sixteen-step grid', async () => {
    renderAt('pattern-editor')
    const grid = await screen.findByRole('table', { name: 'Step grid' })
    expect(within(grid).getByRole('button', { name: 'Kick, bar 1, step 1, velocity 80' })).toBeInTheDocument()
    expect(within(grid).getAllByRole('button', { name: /^Kick, bar 1, step \d+/ })).toHaveLength(32) // two kick rows
    expect(screen.getByRole('tab', { name: /Main A/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('makes an editable copy on the first note and keeps the built-in groove', async () => {
    renderAt('pattern-editor')
    const grid = await screen.findByRole('table', { name: 'Step grid' })
    const cell = within(grid).getAllByRole('button', { name: 'Snare, bar 1, step 2, off' })[0]
    fireEvent.pointerDown(cell)
    expect(await screen.findByText(/Made an editable copy/)).toBeInTheDocument()
    const select = screen.getByRole('combobox', { name: 'Groove' }) as HTMLSelectElement
    await waitFor(() => expect(select.selectedOptions[0].textContent).toBe('Soft Worship 4/4 (my version)'))
    expect([...select.options].map((o) => o.textContent)).toContain('Soft Worship 4/4')
    expect(within(screen.getByRole('table', { name: 'Step grid' })).getAllByRole('button', { name: /^Snare, bar 1, step 2, velocity 80/ })).toHaveLength(1)
  })

  it('switches parts and adds an instrument row', async () => {
    renderAt('pattern-editor')
    await screen.findByRole('table', { name: 'Step grid' })
    await userEvent.click(screen.getByRole('tab', { name: /Fill/ }))
    const grid = screen.getByRole('table', { name: 'Step grid' })
    expect(within(grid).getAllByRole('combobox', { name: /instrument/ }).map((s) => (s as HTMLSelectElement).value)).toContain('tomFloor')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Add instrument' }), 'cowbell')
    await waitFor(() =>
      expect(within(screen.getByRole('table', { name: 'Step grid' })).getAllByRole('button', { name: /^Cowbell, bar 1/ })).toHaveLength(16)
    )
  })
})

describe('Groove Library', () => {
  it('lists grooves for every time signature and puts one on stage', async () => {
    renderAt('groove-library')
    expect(await screen.findByText('Gospel Shuffle 12/8')).toBeInTheDocument()
    for (const sig of ['4/4', '3/4', '6/8', '12/8', '2/4']) expect(screen.getAllByText(sig).length).toBeGreaterThan(0)
    const card = screen.getByText('Afro-Gospel 6/8').closest('li')!
    await userEvent.click(within(card).getByRole('button', { name: 'Use for Worship' }))
    await waitFor(() => expect(within(card).getByRole('button', { name: '✓ Worship' })).toBeInTheDocument())
    const african = screen.getByText('African Worship 6/8').closest('li')!
    expect(within(african).getByRole('button', { name: 'Use for Worship' })).toBeInTheDocument()
  })
})
