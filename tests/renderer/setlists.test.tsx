import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.location.hash = '#/setlists'
})

function renderApp() {
  render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider>
        <App />
      </PerformanceProvider>
    </SettingsProvider>
  )
}

async function addExampleSongs() {
  await userEvent.click(await screen.findByRole('tab', { name: /Songs/ }))
  await userEvent.click(await screen.findByRole('button', { name: 'Add the example songs' }))
  await screen.findByRole('region', { name: /^Song: / })
}

describe('Setlists', () => {
  it('builds a service from a template, fills its slots and plays it on stage', async () => {
    renderApp()
    await addExampleSongs()
    await userEvent.click(screen.getByRole('button', { name: 'All songs' }))
    // The five songs, and the card that makes a new one.
    expect(within(screen.getByRole('list', { name: 'Songs' })).getAllByRole('button')).toHaveLength(6)

    await userEvent.click(screen.getByRole('tab', { name: 'Services' }))
    await userEvent.click(screen.getByRole('button', { name: 'New service' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Start a service from' })).getByRole('button', { name: /Midweek service/ }))
    const service = await screen.findByRole('region', { name: /^Service: Midweek service/ })
    expect(within(service).getByText(/3 slots still to fill/)).toBeInTheDocument()

    const choose = async (label: string, title: RegExp) => {
      const select = within(service).getByRole('combobox', { name: label })
      await userEvent.selectOptions(select, within(select).getByRole('option', { name: title }))
    }
    await choose('Item 1 song', /This Kind God/)
    await choose('Item 2 song', /Way Maker/)
    expect(within(service).getByText(/1 slot still to fill/)).toBeInTheDocument()

    // Reorder: Way Maker first.
    await userEvent.click(within(service).getByRole('button', { name: /Move 2\. Way Maker up/ }))
    expect(within(service).getByRole('combobox', { name: 'Item 1 song' })).toHaveDisplayValue(/Way Maker/)

    await userEvent.click(within(service).getByRole('button', { name: 'Load on stage' }))
    const header = await screen.findByRole('button', { name: /Song: Way Maker/ })
    expect(header).toHaveTextContent('1/4')
    expect(within(screen.getByRole('button',{name:'Tempo down'}).parentElement!).getByText('72')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Next song' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Song: This Kind God/ })).toBeInTheDocument())
    expect(within(screen.getByRole('button',{name:'Tempo down'}).parentElement!).getByText('118')).toBeInTheDocument()
  }, 20000)

  it('edits an arrangement: add, reorder and hold sections', async () => {
    renderApp()
    await addExampleSongs()
    const editor = screen.getByRole('region', { name: /^Song: / })
    const arrangement = within(editor).getByRole('list', { name: 'Arrangement' })
    const before = within(arrangement).getAllByRole('listitem').length
    await userEvent.click(within(editor).getByRole('button', { name: 'Tag' }))
    const rows = within(arrangement).getAllByRole('listitem')
    expect(rows).toHaveLength(before + 1)
    expect(within(editor).getByLabelText(`Section ${before + 1} name`)).toHaveValue('Tag')

    await userEvent.click(within(editor).getByRole('button', { name: `Move Tag (section ${before + 1}) up` }))
    expect(within(editor).getByLabelText(`Section ${before} name`)).toHaveValue('Tag')

    await userEvent.selectOptions(within(editor).getByRole('combobox', { name: `Section ${before} plays` }), 'hold')
    expect(within(editor).getByText(/\+ held sections/)).toBeInTheDocument()
  })

  it('finds a song’s key from its chords and transposes the whole song', async () => {
    renderApp()
    await addExampleSongs()
    const editor = screen.getByRole('region', { name: /^Song: / })
    const key = within(editor).getByRole('textbox', { name: 'Key' })
    await userEvent.clear(key)
    await userEvent.type(within(editor).getByLabelText('Section 1 chords'), 'G D | Em C')
    await userEvent.type(within(editor).getByLabelText('Section 2 chords'), 'C | G')
    const chords = within(editor).getByRole('group', { name: 'Song chords' })
    expect(within(chords).getByLabelText('Key from the chords')).toHaveTextContent('in G')
    await userEvent.click(within(chords).getByRole('button', { name: 'Use G' }))
    expect(key).toHaveValue('G')
    await userEvent.click(within(chords).getByRole('button', { name: 'Transpose song up a semitone' }))
    await userEvent.click(within(chords).getByRole('button', { name: 'Transpose song up a semitone' }))
    expect(key).toHaveValue('A')
    expect(within(editor).getByLabelText('Section 1 chords')).toHaveValue('A E | F#m D')
    expect(within(editor).getByLabelText('Section 2 chords')).toHaveValue('D | A')
  })

  it('lists the built-in templates and starts a service from one', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('tab', { name: 'Templates' }))
    for (const name of ['Sunday service', 'Midweek service', 'Thanksgiving service', 'Worship night']) {
      expect(within(screen.getByRole('list', { name: 'Templates' })).getByText(name)).toBeInTheDocument()
    }
    await userEvent.click(screen.getByRole('button', { name: 'New service from this' }))
    expect(await screen.findByRole('region', { name: /^Service: Sunday service/ })).toBeInTheDocument()
  })

  it('shows an empty history until something is played', async () => {
    renderApp()
    await userEvent.click(await screen.findByRole('tab', { name: 'History' }))
    expect(screen.getByText('Nothing played yet.')).toBeInTheDocument()
  })
})
