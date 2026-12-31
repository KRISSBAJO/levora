import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { ClockMatch } from '../../src/renderer/src/singer/singerMic'
import { headline } from '../../src/renderer/src/singer/SingerStrip'
import type { SingerState } from '../../src/renderer/src/singer/singerDesk'

const open = async (): Promise<void> => {
  render(<SettingsProvider bridge={createBrowserBridge(window.localStorage)}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
  await screen.findByRole('button', { name: 'Listen to the singer' })
}
beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = '#/singer'
})

describe('Follow the Singer', () => {
  it('waits to be asked, and says so when there is no microphone', async () => {
    await open()
    expect(screen.getByRole('heading', { name: 'Sing. The band will find you.' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bring the band in' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Listen to the singer' }))
    expect(await screen.findByText(/no audio input/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Listen to the singer' })).toBeEnabled()
  })
  it('remembers how the operator wants it', async () => {
    await open()
    const auto = screen.getByRole('switch', { name: 'Joins by itself' })
    expect(auto).toBeChecked()
    await userEvent.click(auto)
    expect(auto).not.toBeChecked()
    expect(JSON.parse(localStorage.getItem('levora.singer.v1')!)).toMatchObject({ auto: false, beat: true })
  })
  it('sets the beats in a bar for a song it does not know', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: '3/4' }))
    expect(await screen.findByRole('button', { name: '3/4', pressed: true })).toBeInTheDocument()
  })
  it('says what happens in a few words', async () => {
    const s = (stage: SingerState['stage'], song = ''): SingerState => ({ stage, song, pitch: null, level: 0, key: null, bpm: null, beatSure: 0, comesIn: null, offer: null, apart: null })
    await act(async () => {})
    expect(headline(s('joining', 'Amazing Grace'), false, true)).toBe('Amazing Grace: here comes the band')
    expect(headline(s('ready'), false, false)).toBe('Ready when you are')
    expect(headline(s('resting'), false, true)).toBe('The band has stopped')
  })
})

describe('the microphone clock', () => {
  it('trusts the message that came quickest, not the late ones', () => {
    const c = new ClockMatch()
    c.match(1, 101.09)
    expect(c.match(1.1, 101.12)).toBeCloseTo(101.12, 3)
    // This one waited for a busy screen.
    expect(c.match(1.2, 101.8)).toBeCloseTo(101.22, 3)
  })
})
