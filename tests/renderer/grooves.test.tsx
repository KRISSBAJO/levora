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
  it('shelves grooves by style and puts one on stage', async () => {
    renderAt('groove-library')
    const styles = await screen.findByRole('navigation', { name: 'Styles' })
    // It opens on the styles, not on every groove at once.
    expect(screen.queryByRole('button', { name: /^Preview / })).toBeNull()
    for (const style of ['Nigerian praise', 'Yoruba gospel', 'Caribbean gospel', 'Prophetic worship']) {
      expect(within(styles).getByRole('button', { name: style })).toBeInTheDocument()
    }
    expect(within(styles).getByRole('button', { name: 'All grooves' })).toHaveTextContent('64')
    await userEvent.click(within(styles).getByRole('button', { name: 'African gospel' }))
    const card = screen.getByText('Afro-Gospel 6/8').closest('li')!
    await userEvent.click(within(card).getByRole('button', { name: 'Use Afro-Gospel 6/8 for Worship' }))
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Afro-Gospel 6/8 is on stage for Worship' })).toBeInTheDocument())
    const african = screen.getByText('African Worship 6/8').closest('li')!
    expect(within(african).getByRole('button', { name: 'Use African Worship 6/8 for Worship' })).toBeInTheDocument()
    expect(within(african).queryByRole('button', { name: 'Edit African Worship 6/8' })).toBeNull()
    await userEvent.click(within(african).getByRole('button', { name: 'About African Worship 6/8' }))
    expect(within(african).getByRole('button', { name: 'Edit African Worship 6/8' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to all styles' }))
    expect(screen.getByRole('navigation', { name: 'Styles' })).toBeInTheDocument()
  })

  it('searches and filters by style, time signature and feel', async () => {
    renderAt('groove-library')
    await screen.findByRole('navigation', { name: 'Styles' })
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search grooves' }), 'highlife')
    expect(screen.getByText('Igbo Highlife Praise 4/4')).toBeInTheDocument()
    expect(screen.getByText('Ghana Highlife Praise 4/4')).toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByText('Soft Worship 4/4')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', {name:'Playback'})).getByText('Soft Worship 4/4')).toBeInTheDocument()

    await userEvent.clear(screen.getByRole('searchbox', { name: 'Search grooves' }))
    const styles = screen.getByRole('navigation', { name: 'Styles' })
    await userEvent.click(within(styles).getByRole('button', { name: 'Hymns' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Time signature' })).getByRole('button', { name: '12/8' }))
    expect(screen.getAllByRole('button', { name: /^Preview / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Preview Hymn Ballad 12/8'])

    await userEvent.click(within(screen.getByRole('group', { name: 'Feel' })).getByRole('button', { name: 'Praise' }))
    expect(screen.getByText('No grooves match.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    // Every built-in groove is back (an earlier test may have saved a copy of one).
    expect(screen.getAllByRole('button', { name: /^Preview (?!.*my version)/ })).toHaveLength(64)
  })
})

describe('Pattern Editor: style and long fill', () => {
  it('shows the long fill, and the style of a groove', async () => {
    renderAt('pattern-editor')
    await screen.findByRole('table', { name: 'Step grid' })
    expect(screen.getByRole('combobox', { name: 'Style' })).toHaveValue('contemporary')
    await userEvent.click(screen.getByRole('tab', { name: /Long fill/ }))
    const grid = screen.getByRole('table', { name: 'Step grid' })
    expect(within(grid).getByRole('button', { name: /^Floor tom, bar 1, step 16, velocity/ })).toBeInTheDocument()
  })
})

describe('Pattern Editor: when a drum joins in', () => {
  it('moves the ends of the range, and asks before clearing a part', async () => {
    renderAt('pattern-editor')
    await screen.findByRole('table', { name: 'Step grid' })
    const bars = () => within(screen.getAllByRole('group', { name: 'When Kick plays' })[0]).getAllByRole('button').map((b) => b.getAttribute('aria-pressed') === 'true')
    expect(bars()).toEqual([true, true, true, true, true])
    const press = async (n: number) => userEvent.click(within(screen.getAllByRole('group', { name: 'When Kick plays' })[0]).getByRole('button', { name: `Kick at intensity ${n}` }))
    await press(1)
    await waitFor(() => expect(bars()).toEqual([false, true, true, true, true]))
    await press(5)
    expect(bars()).toEqual([false, true, true, true, false])
    await press(1)
    expect(bars()).toEqual([true, true, true, true, false])

    const notes = () => within(screen.getByRole('table', { name: 'Step grid' })).queryAllByRole('button', { name: /, velocity / }).length
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(notes()).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'Clear?' }))
    expect(notes()).toBe(0)
  })
})
