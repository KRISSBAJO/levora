import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { bridge, createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider, usePerformance } from '../../src/renderer/src/audio/PerformanceContext'
import { checkSong, soundTone, worst } from '../../src/renderer/src/live/preflight'
import { momentOf, placeKey, sectionName } from '../../src/renderer/src/live/moment'
import { initialLiveState, liveReducer } from '../../src/renderer/src/live/stageLogic'
import { setlistSlots } from '../../src/renderer/src/live/songStage'
import { createSetlist, createSong, newSection, songItem, spontaneousItem, type Song } from '../../src/shared/setlist'
import type { PerformanceController } from '../../src/renderer/src/audio/performance'
import type { Moment } from '../../src/shared/moment'

const sec = (name: string, chords = 'G | D', intensity = 3) => ({ ...newSection(name, 4), chords, intensity })
const song: Song = { ...createSong('a', 'Open Heaven'), key: 'G', bpm: 90, sections: [sec('Verse', 'G | D', 2), sec('Chorus', 'C | G', 4), sec('Verse', 'G | D', 2), sec('Chorus', 'C | G', 4)] }

describe('the check', () => {
  const has = (over = {}) => ({ grooves: new Map([['g', '4/4' as const], ['six', '6/8' as const]]), chords: true, words: () => ['One', 'Two'], ...over })
  const slot = (s: Partial<Song> = {}) => setlistSlots({ ...createSetlist('s'), items: [songItem('a')] }, [{ ...song, ...s }])[0]
  it('passes a complete song', () => {
    expect(checkSong(slot(), 0, has({ words: () => ['One', 'Two', 'Three', ''] }))).toMatchObject({ music: 'ok', words: 'ok', notes: [] })
  })
  it('finds what would go wrong, and where to put it right', () => {
    const c = checkSong(slot({ grooves: { worship: 'gone', praise: '' }, sections: [sec('Verse'), sec('Bridge', ''), sec('Tag')] }), 0, has({ words: () => ['One', '', '@9.1 Late'] }))
    expect(c.notes).toEqual([
      { text: 'Its groove is missing; another plays', fix: 'songs' }, { text: 'No chords in Bridge', fix: 'songs' },
      { text: 'No words for Bridge', fix: 'lyrics' }, { text: 'Words timed wrongly in Tag', fix: 'lyrics' }
    ])
    expect(checkSong(slot({ grooves: { worship: 'six', praise: '' } }), 0, has()).notes[0].text).toBe('Its groove is not in 4/4; another plays')
    expect(checkSong(setlistSlots({ ...createSetlist('s'), items: [songItem('')] }, [])[0], 0, has())).toMatchObject({ music: 'fail' })
  })
  it('does not nag about what a church does not use', () => {
    expect(checkSong(slot({ sections: [sec('Verse', '')] }), 0, has({ chords: false, words: () => [] }))).toMatchObject({ music: 'ok', words: 'idle', notes: [] })
    const flow = setlistSlots({ ...createSetlist('s'), items: [spontaneousItem()] }, [])[0]
    expect(checkSong(flow, 0, has())).toMatchObject({ music: 'ok', words: 'idle', notes: [] })
    expect([worst(['ok', 'idle']), worst(['idle']), worst(['ok', 'warn', 'fail'])]).toEqual(['ok', 'idle', 'fail'])
  })
  it('believes ears over software', () => {
    const fine = { level: 'ok' as const, summary: '', checks: [] }
    expect([soundTone(fine, null).tone, soundTone(fine, true).tone, soundTone(fine, false).tone]).toEqual(['idle', 'ok', 'fail'])
    expect(soundTone({ ...fine, checks: [{ id: 'kit', label: '', level: 'warn', detail: 'Loading' }] }, true)).toEqual({ tone: 'warn', text: 'Loading' })
  })
})

describe('the place we would come back to', () => {
  const start = () => liveReducer(initialLiveState({ bpm: 72, timeSignature: '4/4' }), { type: 'load-song', song: setlistSlots({ ...createSetlist('s'), items: [songItem('a')] }, [song])[0].song })
  const where = { setlistId: 's', slot: 0, rehearsal: null }
  it('is written once a bar, and only while there is music', () => {
    let s = start()
    expect([momentOf(s, where), placeKey(s)]).toEqual([null, ''])
    s = liveReducer(s, { type: 'play' })
    const keys = new Set<string>()
    for (let i = 0; i < 16; i++) { keys.add(placeKey(s)); s = liveReducer(s, { type: 'tick' }) }
    expect(keys.size).toBe(4)
    expect(momentOf(s, where)).toMatchObject({ title: 'Open Heaven', section: 1, bar: 1, bpm: 90, intensity: 4, pad: null })
    const held = liveReducer(start(), { type: 'pad' })
    expect(momentOf(held, where)).toMatchObject({ pad: { tonic: 7, minor: false } })
  })
  it('stands ready at the section as it was being played, never while playing', () => {
    const s = liveReducer(start(), { type: 'resume', index: 3, bpm: 88, shift: 2, intensity: 5, feel: 'praise', repeat: true })
    expect(s).toMatchObject({ transport: 'stopped', sectionIndex: 3, barInSection: 1, bpm: 88, intensity: 5, feel: 'praise', repeat: true, director: { shift: 2 } })
    expect(liveReducer(start(), { type: 'resume', index: 1, bpm: 88, shift: 0 }).intensity).toBe(4)
    const playing = liveReducer(start(), { type: 'play' })
    expect(liveReducer(playing, { type: 'resume', index: 3, bpm: 88, shift: 0 })).toBe(playing)
  })
  it('names sections the way people say them', () => {
    expect([0, 1, 3].map((i) => sectionName(song.sections, i))).toEqual(['Verse 1', 'Chorus 1', 'Chorus 2'])
    expect(sectionName([{ name: 'Chorus 1/2' }, { name: 'Bridge' }], 0)).toBe('Chorus 1/2')
    expect(sectionName([{ name: 'Chorus 1/2' }, { name: 'Bridge' }], 1)).toBe('Bridge')
  })
})

describe('in the app', () => {
  let controller: PerformanceController
  function Peek() { controller = usePerformance()?.controller ?? controller; return null }
  const start = () => render(<SettingsProvider bridge={createBrowserBridge(window.localStorage)}><PerformanceProvider><Peek /><App /></PerformanceProvider></SettingsProvider>)
  const lost = (over: Partial<Moment> = {}): void => window.localStorage.setItem('levora.moment', JSON.stringify({
    at: Date.now() - 60_000, setlistId: 's', slot: 1, title: 'Open Heaven', sections: song.sections.map(({ name, bars, intensity }) => ({ name, bars, intensity })),
    section: 3, bar: 2, bpm: 94, feel: 'praise', intensity: 5, repeat: false, shift: 0, rehearsal: null, pad: null, screen: '', stageMode: false, ...over
  }))
  beforeEach(async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
    window.localStorage.clear()
    window.location.hash = '#/home'
    await bridge.saveLibrary('song', song)
    await bridge.saveLibrary('song', { ...song, id: 'b', title: 'First Song' })
    await bridge.saveLibrary('setlist', { ...createSetlist('s', 'Sunday'), items: [songItem('b'), songItem('a'), songItem('')] })
    window.localStorage.setItem('levora.settings', JSON.stringify({ stageSetlistId: 's', stageSetlistIndex: 0 }))
  })

  it('offers the section it died in, and picks it up there with one press', async () => {
    lost()
    start()
    const card = within(await screen.findByRole('alertdialog', { name: 'Pick up where you were' }))
    expect(card.getByText(/1 minute ago/)).toBeInTheDocument()
    expect(card.getByRole('button', { name: /Resume from Chorus 2/ })).toHaveFocus()
    fireEvent.click(card.getByRole('button', { name: /Resume from Chorus 2/ }))
    await waitFor(() => expect(controller.getState()).toMatchObject({ transport: 'playing', songTitle: 'Open Heaven', sectionIndex: 3, bpm: 94, feel: 'praise', intensity: 5 }))
    expect(window.location.hash).toBe('#/live-stage')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    act(() => controller.dispatch({ type: 'stop' }))
    await waitFor(() => expect(window.localStorage.getItem('levora.moment')).toBeNull())
  })
  it('starts from another section if the singers moved on', async () => {
    lost()
    start()
    const card = within(await screen.findByRole('alertdialog'))
    fireEvent.click(card.getByTitle('Chorus 1'))
    fireEvent.click(card.getByRole('button', { name: /Count in first/ }))
    await waitFor(() => expect(controller.getState()).toMatchObject({ transport: 'count-in', sectionIndex: 1, intensity: 4, bpm: 94 }))
  })
  it('brings back a held pad', async () => {
    lost({ pad: { tonic: 9, minor: false } })
    start()
    fireEvent.click(await screen.findByRole('button', { name: /Bring back the pad in A/ }))
    await waitFor(() => expect(controller.getState()).toMatchObject({ transport: 'stopped', pad: { tonic: 9 } }))
  })
  it('lets it go: Not now, too old, or already playing', async () => {
    lost()
    const { unmount } = start()
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(() => expect(window.localStorage.getItem('levora.moment')).toBeNull())
    unmount()
    lost({ at: Date.now() - 5 * 3600_000 })
    start()
    await waitFor(() => expect(window.localStorage.getItem('levora.moment')).toBeNull())
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
  it('checks the service from Home, and closes the moment the band plays', async () => {
    window.localStorage.setItem('levora.words.v1.Open Heaven', JSON.stringify(['Verse one', '', '', '']))
    start()
    fireEvent.click(await screen.findByRole('button', { name: 'Check the service' }))
    const check = within(screen.getByRole('dialog', { name: 'Service check' }))
    const rows = within(await check.findByRole('list', { name: 'Songs in the service' })).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveTextContent('No words for Chorus 1, Verse 2, Chorus 2')
    expect(within(rows[2]).getByRole('button', { name: /No song chosen/ })).toBeInTheDocument()
    fireEvent.click(within(rows[1]).getByRole('button', { name: /No words/ }))
    expect(window.location.hash).toBe('#/live-stage')
    expect(await screen.findByRole('region', { name: 'Screen controls' })).toHaveTextContent('Private preparation')
    await waitFor(() => expect(controller.getState().songTitle).toBe('Open Heaven'))

    fireEvent.click(screen.getByRole('button', { name: /^Readiness:/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Check the whole service' }))
    expect(screen.getByRole('dialog', { name: 'Service check' })).toBeInTheDocument()
    act(() => controller.dispatch({ type: 'play' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Service check' })).toBeNull())
  })
})
