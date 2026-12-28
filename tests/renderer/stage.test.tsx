import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { Congregation } from '../../src/renderer/src/display/Congregation'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { builtInSource, choosePart, nextBarState, upcoming } from '../../src/renderer/src/audio/grooveEngine'
import { describeNext, initialLiveState, liveReducer, type LiveState } from '../../src/renderer/src/live/stageLogic'
import { readiness } from '../../src/renderer/src/live/readiness'
import type { EngineStatus } from '../../src/renderer/src/audio/engine'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){} unobserve(){}})
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  window.localStorage.clear()
  window.location.hash = '#/live-stage'
})

function renderStage() {
  render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider>
        <App />
      </PerformanceProvider>
    </SettingsProvider>
  )
}

it('previews a full paste privately and confirms replacement while retaining untouched lyrics',()=>{
  const key='levora.words.v1.Test'
  localStorage.setItem(key,JSON.stringify(['Keep','Old']))
  render(<Congregation dock={document.body} frame={{title:'Test',chart:'Test',labels:['Intro','Verse 1','Bridge'],index:0,bar:1,bars:8,chord:'',bpm:80,beat:0,meter:4,next:''}}/>)
  fireEvent.click(screen.getByText('Screen'))
  fireEvent.click(screen.getByText('Paste full song'))
  const field=screen.getByLabelText('Full song lyrics')
  fireEvent.change(field,{target:{value:'[Unmatched]\nA'}})
  expect((screen.getByText('Save full song') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(field,{target:{value:'[Verse 1]\nA\nB\nC\n[Bridge]\nD'}})
  expect(screen.getByText('2 sections · 3 slides')).toBeTruthy()
  fireEvent.click(screen.getByText('Save full song'))
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(['Keep','Old'])
  fireEvent.click(screen.getByText('Confirm replacement'))
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(['Keep','A\nB\nC','D'])
})

it('docks screen controls and releases the space when projection stops', async () => {
  const close = vi.fn()
  const open = vi.spyOn(window, 'open').mockReturnValue({ close, closed:false } as unknown as Window)
  vi.stubGlobal('BroadcastChannel', class {
    postMessage() {}
    close() {}
  })
  try {
    renderStage()
    const start = await screen.findByRole('button', {name:'Start display'})
    fireEvent.click(start)
    expect(document.querySelector('.stage-work > .gallery')).toBeTruthy()
    fireEvent.click(screen.getByText('Open the display'))
    const panel = screen.getByRole('region', {name:'Screen controls'})
    expect(panel.closest('.stage-work > .screen-dock')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', {name:'Hide controls'}))
    expect(close).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name:'Stop display'}))
    expect(close).toHaveBeenCalledOnce()
    expect(document.querySelector('.screen-dock:empty')).toBeTruthy()
    expect(screen.getByRole('button', {name:'Start display'})).toBeTruthy()
  } finally {
    open.mockRestore()
    vi.unstubAllGlobals()
  }
}, 15000)

/* ---------- what comes next ---------- */

describe('upcoming groove', () => {
  const base = (patch: Partial<LiveState> = {}): LiveState => ({ ...initialLiveState({ bpm: 72, timeSignature: '4/4' }), ...patch })

  it('says what Play will start with', () => {
    expect(upcoming(base(), builtInSource, true)).toMatchObject({ groove: { name: 'Soft Worship 4/4' }, part: 'intro' })
    expect(upcoming(base(), builtInSource, false)?.part).toBe('mainA')
  })

  it('applies everything queued for the next bar', () => {
    const playing = base({ transport: 'playing', bar: 3, beat: 2, queuedEvent: 'fill' })
    expect(upcoming(playing, builtInSource, true)?.part).toBe('fill')
    const praise = base({ transport: 'playing', bar: 3, beat: 4, nextFeel: 'praise' })
    expect(upcoming(praise, builtInSource, true)?.groove.name).toBe('Driving Praise 4/4')
    expect(nextBarState(praise)).toMatchObject({ bar: 4, beat: 1, feel: 'praise' })
  })

  it('knows when the song ends', () => {
    expect(upcoming(base({ transport: 'playing', beat: 2, activeEvent: 'ending' }), builtInSource, true)).toBeNull()
  })

  it('is not blocked by the performance lock', () => {
    expect(upcoming(base({ locked: true }), builtInSource, false)?.part).toBe('mainA')
  })
})

/* ---------- readiness ---------- */

describe('stage readiness', () => {
  const status = (patch: Partial<EngineStatus> = {}): EngineStatus => ({
    state: 'idle',
    sampleRate: 48000,
    outputLatencyMs: 20,
    deviceId: '',
    deviceWarning: null,
    recoveries: 0,
    voices: 0,
    sampleMemoryBytes: 0,
    message: null,
    kitName: 'Levora Studio',
    kitLoading: false,
    kitErrors: 0,
    outputChannels: 2,
    outputs: null,
    ...patch
  })

  it('is ready offline when everything is on this computer, online or not', () => {
    for (const online of [true, false]) {
      const r = readiness({ status: status(), grooveName: 'Soft Worship 4/4', desktop: true, online })
      expect(r.level).toBe('ok')
      expect(r.summary).toBe('Ready offline')
    }
  })

  it('warns about missing samples, a lost device and the unsaved browser preview', () => {
    const r = readiness({
      status: status({ kitErrors: 2, deviceWarning: 'Chosen output unplugged; using the default' }),
      grooveName: 'x',
      desktop: false,
      online: true
    })
    expect(r.level).toBe('warn')
    expect(r.summary).toBe('Ready offline · 3 to check')
    expect(r.checks.find((c) => c.id === 'kit')?.detail).toMatch(/2 sample\(s\).*built-in sound/)
  })

  it('is not ready without audio output', () => {
    const r = readiness({ status: status({ state: 'error', message: 'Device failed' }), grooveName: 'x', desktop: true, online: false })
    expect(r.level).toBe('fail')
    expect(r.checks[0]).toMatchObject({ level: 'fail', detail: 'Device failed' })
  })
})

/* ---------- the stage screen ---------- */

describe('Live Stage (Phase 5)', () => {
  it('loads a carol and switches back to a praise arrangement before play', async () => {
    renderStage()
    const search = await screen.findByRole('searchbox', {name:'Search songs'})
    await userEvent.type(search,'silent')
    await userEvent.click(screen.getByRole('button',{name:/Silent Night/}))
    await userEvent.clear(search)
    expect(await screen.findByRole('heading',{name:'Silent Night'})).toBeInTheDocument()
    expect(screen.getByTestId('upcoming-groove')).toHaveTextContent('Hymn 3/4')
    await userEvent.click(screen.getByRole('button',{name:/Nigerian Fast Praise/}))
    expect(await screen.findByRole('heading',{name:'Nigerian Fast Praise'})).toBeInTheDocument()
    expect(screen.getByTestId('upcoming-groove')).toHaveTextContent('Play starts with Nigerian Fast Praise · Intro')
  })

  it('shows the groove Play will start with, and follows the intro switch', async () => {
    renderStage()
    expect(await screen.findByTestId('upcoming-groove')).toHaveTextContent('Play starts with Soft Worship 4/4 · Intro')
    await userEvent.click(screen.getByRole('switch', { name: /Start with intro/ }))
    await waitFor(() => expect(screen.getByTestId('upcoming-groove')).toHaveTextContent('Play starts with Soft Worship 4/4 · Main A'))
  })

  it('stops on the press of Panic, before the finger lifts', async () => {
    renderStage()
    await userEvent.click(await screen.findByRole('button', { name: /^Play/ }))
    expect(screen.getByRole('button', { name: /^Playing/ })).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByRole('button', { name: /PANIC/ }), { button: 0 })
    expect(screen.getByRole('button', { name: /^Play/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('Stop and Panic still work from the keyboard', async () => {
    renderStage()
    await userEvent.click(await screen.findByRole('button', { name: /^Play/ }))
    screen.getByRole('button', { name: /^Stop/ }).focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: /^Play/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('opens the readiness checklist and closes it on a tap elsewhere', async () => {
    renderStage()
    await userEvent.click(await screen.findByRole('button', { name: /^Readiness:/ }))
    const panel = screen.getByRole('dialog', { name: 'Stage readiness' })
    expect(within(panel).getByText('Internet')).toBeInTheDocument()
    expect(within(panel).getByText(/nothing on stage needs/)).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByRole('button', { name: /^Worship.*W$/ }))
    expect(screen.queryByRole('dialog', { name: 'Stage readiness' })).not.toBeInTheDocument()
  })

  it('stage mode asks for full screen and keeps the screen awake while playing', async () => {
    const requestFullscreen = vi.fn(async () => undefined)
    Object.defineProperty(document.documentElement, 'requestFullscreen', { value: requestFullscreen, configurable: true })
    const request = vi.fn(async () => ({ release: async () => undefined }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    renderStage()
    await userEvent.click(await screen.findByRole('button', { name: /Stage mode/ }))
    expect(requestFullscreen).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: /^Play/ }))
    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'))
  })
})

describe('long fill', () => {
  const playing = (patch: Partial<LiveState> = {}): LiveState => ({
    ...initialLiveState({ bpm: 72, timeSignature: '4/4' }),
    transport: 'playing',
    ...patch
  })

  it('Fill pressed twice becomes a long fill, a third press cancels', () => {
    let s = liveReducer(playing(), { type: 'event', event: 'fill' })
    expect(s.queuedEvent).toBe('fill')
    s = liveReducer(s, { type: 'event', event: 'fill' })
    expect(s.queuedEvent).toBe('fillLong')
    expect(describeNext(s)).toBe('Next bar: Long fill')
    expect(liveReducer(s, { type: 'event', event: 'fill' }).queuedEvent).toBeNull()
  })

  it('plays the long fill, or the short fill if a groove has none', () => {
    const g = builtInSource('4/4', 'worship')
    expect(choosePart(g, playing({ activeEvent: 'fillLong' }), false)).toBe('fillLong')
    const noLong = { ...g, parts: { ...g.parts, fillLong: undefined } }
    expect(choosePart(noLong, playing({ activeEvent: 'fillLong' }), false)).toBe('fill')
  })

  it('shows Long fill on the Fill button', async () => {
    renderStage()
    await userEvent.click(await screen.findByRole('button', { name: /^Play/ }))
    await userEvent.keyboard('ff')
    expect(screen.getByRole('button', { name: /Long fill/ })).toHaveTextContent('Press again: cancel')
  })
})
it('switches African songs individually, including their saved words',async()=>{
  localStorage.setItem('levora.praise.words.v1', JSON.stringify({1:'First text',2:'Second text'}))
  renderStage()
  const shelf=within(await screen.findByRole('complementary',{name:'Song & groove library'}))
  fireEvent.click(shelf.getByText('African'))
  fireEvent.click(shelf.getByText('This Kind God O'))
  await screen.findByRole('button',{name:/Service: Song: This Kind God O/})
  fireEvent.click(screen.getByText(/^Lyrics/))
  expect(await screen.findByText('#1',{exact:false})).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Lyric section'),{target:{value:'1'}})
  expect((screen.getByLabelText('Song lyrics') as HTMLTextAreaElement).value).toBe('First text')
  fireEvent.click(shelf.getByText('Give Me Chance O'))
  await screen.findByRole('button',{name:/Service: Song: Give Me Chance O/})
  expect(await screen.findByText('#2',{exact:false})).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Lyric section'),{target:{value:'1'}})
  expect((screen.getByLabelText('Song lyrics') as HTMLTextAreaElement).value).toBe('Second text')
})
