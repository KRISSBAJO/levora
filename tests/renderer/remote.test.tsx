import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { initialLiveState, liveReducer } from '../../src/renderer/src/live/stageLogic'
import { toRemoteState } from '../../src/renderer/src/remote/remoteState'

describe('what phones see', () => {
  it('summarises the stage, the song and the service', () => {
    let s = initialLiveState({ bpm: 76, timeSignature: '6/8' })
    s = liveReducer(s, { type: 'play' })
    const r = toRemoteState(s, { service: 'Sunday', index: 2, count: 5, nextSong: 'Imela' }, true)
    expect(r).toMatchObject({
      transport: 'playing',
      bpm: 76,
      timeSignature: '6/8',
      beatsPerBar: 6,
      section: 'Intro',
      sectionBar: 1,
      metronome: true,
      songIndex: 3,
      songCount: 5,
      nextSong: 'Imela',
      service: 'Sunday'
    })
    expect(toRemoteState(liveReducer(s, { type: 'stop' }), null, false)).toMatchObject({ transport: 'stopped', songIndex: 0, songCount: 0, service: '' })
  })
})

describe('Phone remote settings', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.location.hash = '#/settings'
  })

  it('explains that only the desktop app can serve phones', async () => {
    render(
      <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
        <PerformanceProvider>
          <App />
        </PerformanceProvider>
      </SettingsProvider>
    )
    expect(await screen.findByText(/works in the Levora desktop app/)).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('switch')[0]) // no crash from other switches
  })
})
