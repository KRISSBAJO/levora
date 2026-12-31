import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { App } from '../../src/renderer/src/App'
import { allSheets, goTo, hide, placeAfter, placeBefore, previewSheet, readSheet, saveSheet, sheetText, type WordsState } from '../../src/renderer/src/words/sheets'
import { toRemoteState } from '../../src/renderer/src/remote/remoteState'
import { initialLiveState } from '../../src/renderer/src/live/stageLogic'
import { FollowSingers } from '../../src/renderer/src/words/FollowSingers'
import { wordsDesk } from '../../src/renderer/src/words/wordsDesk'
import { screenKey } from '../../src/renderer/src/display/projector'

beforeEach(() => {
  localStorage.clear()
  location.hash = ''
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
})
afterEach(() => void vi.unstubAllGlobals())

const SONG = '[Verse 1]\nOne a\nOne b\nOne c\n\nOne d\n\n[Chorus]\nSing it\nSing it loud\n\n[Verse 2]\nTwo a\n\n[Chorus]'

describe('a song as people type it', () => {
  it('makes two-line slides, starts a new one at an empty line and sings a named part again', () => {
    expect(previewSheet(SONG)).toEqual([
      { text: 'One a\nOne b', part: 'Verse 1' }, { text: 'One c', part: '' }, { text: 'One d', part: '' },
      { text: 'Sing it\nSing it loud', part: 'Chorus' }, { text: 'Two a', part: 'Verse 2' }, { text: 'Sing it\nSing it loud', part: 'Chorus' }
    ])
    expect(previewSheet('First\nline\n\nSecond').map((p) => p.text)).toEqual(['First\nline', 'Second'])
    expect(readSheet('[Chorus]')).toEqual([])
  })

  it('keeps it on this computer, and gives it back to edit', () => {
    saveSheet('Our Song', SONG)
    const s = allSheets([]).find((x) => x.title === 'Our Song')!
    expect(s.own).toBe(true)
    expect(s.pages).toHaveLength(6)
    expect(previewSheet(sheetText(s))).toEqual(s.pages)
    expect(() => saveSheet('Our Song', 'Other')).toThrow('already')
    saveSheet('New Name', SONG, 'Our Song')
    expect(allSheets([]).some((x) => x.title === 'Our Song')).toBe(false)
    expect(() => saveSheet(' ', SONG)).toThrow('title')
  })

  it('puts a chorus written once on the stage everywhere it is sung', () => {
    localStorage.setItem('levora.words.v1.Stage Song', JSON.stringify(['', 'Verse words', '@1.1 Chorus words', 'More verse', '']))
    const s = allSheets([{ title: 'Stage Song', sections: ['Intro', 'Verse 1', 'Chorus', 'Verse 2', 'Chorus'].map((name) => ({ name })) }]).find((x) => x.title === 'Stage Song')!
    expect(s.pages.map((p) => p.text)).toEqual(['Verse words', 'Chorus words', 'More verse', 'Chorus words'])
    expect(s.own).toBe(false)
  })
})

describe('hymns timed to the band', () => {
  it('drops the line shown early for the next part, and puts two short lines on a slide', () => {
    const s = allSheets([{ title: 'Amazing Grace', sections: ['Intro', 'Verse 1', 'Verse 2', 'Verse 3', 'Amen'].map((name) => ({ name })) }]).find((x) => x.title === 'Amazing Grace')!
    expect(s.pages.slice(0, 3)).toEqual([
      { text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!', part: 'Verse 1' },
      { text: 'I once was lost, but now am found;\nWas blind, but now I see.', part: '' },
      { text: "'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;", part: 'Verse 2' }
    ])
    expect(s.pages).toHaveLength(7)
  })
})

describe('moving through the songs', () => {
  const pages = (t: string): number => ({ A: 2, Empty: 0, B: 1 })[t] ?? 0
  const start: WordsState = { today: ['A', 'Empty', 'B'], open: 'A', place: null, shown: 'words' }
  const next = (s: WordsState): WordsState => goTo(s, placeAfter(s, pages))

  it('goes slide by slide, rests on the background after a song, then on to the next with words', () => {
    let s = next(start)
    expect(s.place).toEqual({ title: 'A', page: 0 })
    s = next(next(s))
    expect(s.place).toEqual({ title: 'A', page: 2 })
    s = next(s)
    expect(s).toMatchObject({ place: { title: 'B', page: 0 }, open: 'B' })
    s = next(s)
    expect(placeAfter(s, pages)).toBeNull()
    expect(next(s)).toBe(s)
    expect(placeBefore(next(next(next(next(start)))), pages)).toEqual({ title: 'A', page: 1 })
  })

  it('brings hidden words back before moving on, and follows the song the operator opened', () => {
    const s = hide(next(start), 'black')
    expect(s.shown).toBe('black')
    expect(next(s)).toMatchObject({ place: { title: 'A', page: 0 }, shown: 'words' })
    expect(hide(s, 'black').shown).toBe('words')
    expect(next({ ...next(start), open: 'B' }).place).toEqual({ title: 'B', page: 0 })
  })

  it('knows the keys page-turners send', () => {
    expect(['PageDown', 'ArrowRight', ' ', 'PageUp', 'b', 'x'].map(screenKey)).toEqual(['next', 'next', 'next', 'previous', 'black', null])
  })
})

describe('Words Only', () => {
  async function openPage() {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    saveSheet('Our Song', SONG)
    localStorage.setItem('levora.sheets.today.v1', '["Our Song"]')
    location.hash = '#/words'
    render(<SettingsProvider bridge={createBrowserBridge(window.localStorage)}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
    return screen.findByRole('list', { name: 'Slides of Our Song' })
  }

  it('turns slides with a tap, the arrow keys and the page-turner, and never offers to play the band', async () => {
    const slides = await openPage()
    const at = (): string | null => slides.querySelector('[aria-current] small')?.textContent ?? null
    await userEvent.click(within(slides).getByRole('button', { name: /slide 2/ }))
    expect(at()).toBe('2')
    await userEvent.keyboard('{PageDown}')
    expect(at()).toBe('3')
    await userEvent.keyboard(' ')
    expect(at()).toBe('4')
    await userEvent.keyboard('{ArrowLeft}')
    expect(at()).toBe('3')
    await userEvent.keyboard('b')
    expect(screen.getByRole('button', { name: 'Black' })).toHaveAttribute('aria-pressed', 'true')
    act(() => void wordsDesk.take('next-words'))
    expect(at()).toBe('3')
    expect(screen.queryByRole('button', { name: /^Play/ })).toBeNull()
  })

  it('opens the room’s screen, keeps the band silent while it is up, and tells the phones', async () => {
    const sent: unknown[] = []
    let room: { onmessage: ((e: { data: unknown }) => void) | null } | undefined
    class Bus {
      onmessage: ((e: { data: unknown }) => void) | null = null
      constructor() { room = this }
      postMessage(d: unknown): void { sent.push(d) }
      close(): void {}
    }
    vi.stubGlobal('BroadcastChannel', Bus)
    vi.stubGlobal('open', () => ({ closed: false, close() {} }))
    await openPage()
    expect(wordsDesk.take('play')).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Start screen' }))
    act(() => room!.onmessage!({ data: 'ready' }))
    await screen.findByRole('button', { name: 'Stop screen' })
    act(() => room!.onmessage!({ data: { key: 'next' } }))
    await waitFor(() => expect(sent.at(-1)).toMatchObject({ text: 'One a\nOne b', blank: false }))
    expect(wordsDesk.now()).toMatchObject({ title: 'Our Song', text: 'One a\nOne b', next: 'One c', at: '1 / 6', black: false })
    expect(wordsDesk.take('play')).toBe(true)
    expect(wordsDesk.take('stop')).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Stop screen' }))
    expect(sent.at(-1)).toBe('close')
    expect(wordsDesk.now()).toBeNull()
    expect(wordsDesk.take('play')).toBe(false)
  })

  it('writes a new song and shows it at once', async () => {
    await openPage()
    await userEvent.click(screen.getByRole('button', { name: 'Add songs' }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Find a song' }), 'Brand New')
    await userEvent.click(screen.getByRole('button', { name: 'Write “Brand New”' }))
    expect(screen.getByRole('textbox', { name: 'Song title' })).toHaveValue('Brand New')
    await userEvent.type(screen.getByRole('textbox', { name: 'Words' }), 'Hello church')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(within(await screen.findByRole('list', { name: 'Slides of Brand New' })).getByRole('button', { name: 'slide 1: Hello church' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('levora.sheets.today.v1')!)).toEqual(['Our Song', 'Brand New'])
  })

  it('takes many songs from one file, and asks before it replaces words', async () => {
    await openPage()
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await userEvent.click(screen.getByRole('button', { name: 'Add songs' }))
    const upload = (text: string): Promise<void> => userEvent.upload(screen.getByLabelText('Upload songs'), new File([text], 'songs.txt', { type: 'text/plain' }))
    await upload('\uFEFFA note to the reader\n=== My Song ===\n[Chorus]\nHello there\n\n=== Later ===\n\n== when jesus says yes ==\nOur own words\n')
    expect(await screen.findByText('Saved 2 songs. Tap the ones you will sing. 1 title has no words yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'When Jesus Says Yes' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('levora.sheets.today.v1')!)).toEqual(['Our Song'])
    await upload('=== My Song ===\n[Chorus]\nHello there')
    expect(await screen.findByText('No new words in this file.')).toBeInTheDocument()
    expect(ask).not.toHaveBeenCalled()
    await upload('=== My Song ===\nChanged')
    await waitFor(() => expect(ask).toHaveBeenCalledOnce())
    expect(JSON.parse(localStorage.getItem('levora.find.text.My Song')!)).toEqual(['Hello there'])
    ask.mockReturnValue(true)
    await upload('=== My Song ===\nChanged')
    await waitFor(() => expect(JSON.parse(localStorage.getItem('levora.find.text.My Song')!)).toEqual(['Changed']))
    ask.mockRestore()
  })

  it('lists the praise songs that wait for words, and comes back to them after each one', async () => {
    await openPage()
    await userEvent.click(screen.getByRole('button', { name: 'Add songs' }))
    await userEvent.click(screen.getByRole('button', { name: /^Praise songs/ }))
    const list = screen.getByRole('list', { name: 'Songs' })
    expect(within(list).getAllByRole('button')).toHaveLength(40)
    await userEvent.click(within(list).getByRole('button', { name: 'Add the words of When Jesus Says Yes' }))
    expect(screen.getByRole('textbox', { name: 'Song title' })).toHaveValue('When Jesus Says Yes')
    await userEvent.type(screen.getByRole('textbox', { name: 'Words' }), 'Our own words')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: /1 of 40 ready/ })).toHaveAttribute('aria-pressed', 'true')
    expect(JSON.parse(localStorage.getItem('levora.sheets.today.v1')!)).toEqual(['Our Song'])
    await userEvent.click(screen.getByRole('button', { name: 'When Jesus Says Yes' }))
    expect(JSON.parse(localStorage.getItem('levora.sheets.today.v1')!)).toEqual(['Our Song', 'When Jesus Says Yes'])
  })
})

it('the phone page turns the slides while Words Only has the screen', async () => {
  const desktop = '../../src/main/remote/remotePage'
  const { remotePage } = (await import(/* @vite-ignore */ desktop)) as { remotePage(): string }
  const page = new DOMParser().parseFromString(remotePage(), 'text/html')
  document.body.innerHTML = page.querySelector('main')!.outerHTML
  localStorage.setItem('levora.remote.token', 't')
  const on: Record<string, (e: { data: string }) => void> = {}
  vi.stubGlobal('EventSource', class { addEventListener(n: string, f: (e: { data: string }) => void) { on[n] = f } close() {} })
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 })
  vi.stubGlobal('fetch', fetch)
  new Function(page.querySelector('script')!.textContent!)()
  const hidden = (id: string): boolean => !!document.getElementById(id)!.hidden
  const state = toRemoteState(initialLiveState({ bpm: 72, timeSignature: '4/4' }), null, false)
  on.hello({ data: JSON.stringify({ name: 'Leader', role: 'control' }) })
  on.state({ data: JSON.stringify({ ...state, locked: true, words: { title: 'Our Song', text: 'One a', next: 'One c', at: '1 / 6', black: false } }) })
  expect([hidden('slides'), hidden('now'), hidden('controls')]).toEqual([false, true, true])
  expect(document.getElementById('wText')!.textContent).toBe('One a')
  const next = document.getElementById('wGo') as HTMLButtonElement
  expect(next.disabled).toBe(false)
  next.click()
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'next-words' })
  on.state({ data: JSON.stringify({ ...state, words: null }) })
  expect([hidden('slides'), hidden('now'), hidden('controls')]).toEqual([true, false, false])
  document.body.innerHTML = ''
})

describe('following the singers', () => {
  const pages = [{ text: 'One', start: true }]
  afterEach(() => void Reflect.deleteProperty(navigator, 'mediaDevices'))
  const microphone = (getUserMedia: () => Promise<unknown>): void => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, enumerateDevices: async () => [] } })
  }
  it('says so when it may not use the microphone, and can be tried again', async () => {
    microphone(() => Promise.reject(new DOMException('no', 'NotAllowedError')))
    render(<FollowSingers song="A" pages={pages} place={null} songs={[]} onTurn={() => {}} onGuesses={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Follow the singers' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('not allowed to use the microphone')
    expect(screen.getByRole('button', { name: 'Follow the singers' })).toHaveAttribute('aria-pressed', 'false')
  })
  it('lets go of a microphone that arrives after it was switched off', async () => {
    const stop = vi.fn()
    let give: (s: unknown) => void = () => {}
    microphone(() => new Promise((r) => (give = r)))
    render(<FollowSingers song="A" pages={pages} place={null} songs={[]} onTurn={() => {}} onGuesses={() => {}} />)
    const button = screen.getByRole('button', { name: 'Follow the singers' })
    await userEvent.click(button)
    expect(screen.getByRole('status')).toHaveTextContent('Getting ready')
    await userEvent.click(button)
    await act(async () => give({ getTracks: () => [{ stop }], getAudioTracks: () => [] }))
    expect(stop).toHaveBeenCalled()
    expect(button).toHaveAttribute('aria-pressed', 'false')
  })
})
