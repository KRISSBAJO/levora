import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe as group, expect, it, vi } from 'vitest'
import { demo, requestBody } from '@shared/ace'
import { READS, reading } from '@shared/aceText'
import { roomNeeded } from '@shared/aceEngine'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { AI_STYLES, PLAYERS, describe } from '../../src/renderer/src/pages/aiStyles'

let asked: Array<{ action: string; value?: unknown }>
let up: boolean
let refuse: string
beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.location.hash = '#/ai-studio'
  asked = []
  up = true
  refuse = ''
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'))
    asked.push(body)
    const reply = (json: object) => ({ ok: true, headers: new Headers(), json: async () => json })
    if (body.action === 'health' && !up) return reply({ error: 'TypeError: fetch failed' })
    if (body.action === 'start') {
      if (refuse) return reply({ error: `Error: ${refuse}` })
      up = true
    }
    return reply({ result: body.action === 'generate' ? 'job-1' : 'running' })
  }))
})
afterEach(() => vi.unstubAllGlobals())
const renderApp = () => render(
  <SettingsProvider bridge={createBrowserBridge(window.localStorage)}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>
)

group('AI Studio', () => {
  it('writes a description the engine accepts for every style and band', () => {
    for (const s of AI_STYLES) {
      for (const players of [s.players, [], PLAYERS.map((p) => p.id)]) {
        expect(() => requestBody({ ...demo, bpm: s.bpm, prompt: describe(s, players) })).not.toThrow()
        expect(describe(s, players)).toMatch(/no vocals or speech/)
      }
    }
    expect(describe(AI_STYLES[0], AI_STYLES[0].players)).toBe(demo.prompt)
  })

  it('makes music from pictures, and keeps typed words until a picture is tapped', async () => {
    renderApp()
    const make = await screen.findByRole('button', { name: 'Make music' })
    await waitFor(() => expect(make).toBeEnabled())
    await userEvent.click(screen.getByRole('radio', { name: 'Quiet prayer' }))
    expect(screen.getByRole('slider', { name: 'Tempo' })).toHaveValue('62')
    await userEvent.click(screen.getByRole('button', { name: 'Use your own words' }))
    const words = screen.getByRole('textbox', { name: 'Describe the band' }) as HTMLTextAreaElement
    expect(words.value).not.toMatch(/organ/i)
    await userEvent.click(screen.getByRole('button', { name: 'Organ' }))
    expect(words.value).toMatch(/organ/i)
    await userEvent.clear(words)
    await userEvent.type(words, 'Solo kora')
    expect(screen.getByRole('radio', { name: 'Quiet prayer' })).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(screen.getByRole('radio', { name: 'G major' }))
    await userEvent.click(screen.getByRole('radio', { name: '1 min' }))
    await userEvent.click(make)
    await waitFor(() => expect(asked.find((a) => a.action === 'generate')?.value).toEqual({ prompt: 'Solo kora', bpm: 62, key: 'G', seconds: 60 }))
    expect(await screen.findByRole('button', { name: 'Stop waiting' })).toBeInTheDocument()
  })
  it('starts the music maker itself when it is off', async () => {
    up = false
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Make music' }))
    expect(await screen.findByRole('button', { name: 'Stop waiting' }, { timeout: 6000 })).toBeInTheDocument()
    expect(asked.map((a) => a.action).filter((a) => a === 'start' || a === 'generate')).toEqual(['start', 'generate'])
    expect(screen.getByText('Music maker ready')).toBeInTheDocument()
  }, 10000)

  it('says in plain words why it cannot start, and lets you try again', async () => {
    up = false
    refuse = roomNeeded(8, 5)!
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Make music' }))
    expect(await screen.findByText('Making music needs about 11 GB more free space. Clear some of your disk, then try again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Make music' })).toBeEnabled()
    expect(asked.some((a) => a.action === 'generate')).toBe(false)
    expect(roomNeeded(12, 30)).toBeNull()
    expect(roomNeeded(4, 60)).toMatch(/memory/)
  })
  it('shows where the music maker stops reading, trims to fit and gives the words back', async () => {
    const paste = 'Explosive Yoruba juju praise with talking drums and highlife guitars. '.repeat(30).trim()
    const fits = reading(paste).kept
    expect(reading(fits).used).toBeLessThanOrEqual(1)
    expect(fits).toMatch(/guitars\.$/)
    expect(reading('Solo kora').left).toBe(0)
    for (const s of AI_STYLES) expect(reading(describe(s, PLAYERS.map((p) => p.id))).left, s.id).toBe(0)
    expect(READS).toBeLessThan(200)

    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Use your own words' }))
    const words = screen.getByRole('textbox', { name: 'Describe the band' }) as HTMLTextAreaElement
    expect(screen.getByText(/The music maker reads all of it/)).toBeInTheDocument()
    await userEvent.clear(words)
    await userEvent.click(words)
    await userEvent.paste(paste)
    expect(words.value).toBe(paste)
    expect(screen.getByText(/^Too long\. The music maker stops at/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Trim to fit' }))
    expect(words.value).toBe(fits)
    await userEvent.click(screen.getByRole('button', { name: 'Bring my words back' }))
    expect(words.value).toBe(paste)
    await userEvent.click(screen.getByRole('radio', { name: 'Highlife' }))
    expect(words.value).not.toBe(paste)
    await userEvent.click(screen.getByRole('button', { name: 'Bring my words back' }))
    await userEvent.click(screen.getByRole('button', { name: 'Make music' }))
    await waitFor(() => expect((asked.find((a) => a.action === 'generate')?.value as { prompt: string }).prompt).toBe(fits))
  })
})
