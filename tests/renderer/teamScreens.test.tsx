import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_REMOTE, type RemoteStatus } from '@shared/remote'
import { sanitizeHardware } from '@shared/hardware'
import { qrCode } from '@shared/qr'
import { App } from '../../src/renderer/src/App'
import { bridge } from '../../src/renderer/src/bridge'
import { BandPlayer } from '../../src/renderer/src/audio/bandPlayer'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { ClockOut } from '../../src/renderer/src/hardware/clockOut'
import { initialLiveState, type LiveState } from '../../src/renderer/src/live/stageLogic'
import { toChart, toRemoteState } from '../../src/renderer/src/remote/remoteState'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'

const SONG = [
  { name: 'Verse', bars: 4, chords: 'G | D/F# | Em C | D' },
  { name: 'Chorus', bars: 8, chords: 'C | G | D | Em' },
  { name: 'Tag', bars: 2 }
]
const at = (patch: Partial<LiveState> = {}): LiveState => ({
  ...initialLiveState({ bpm: 72, timeSignature: '4/4' }), transport: 'playing', songTitle: 'Test song', sections: SONG, sectionIndex: 0, barInSection: 1, beat: 1, ...patch
})

describe('the chart a musician reads', () => {
  it('has this section, the chord now, and the start of what is next', () => {
    const c = toChart(at({ barInSection: 3, beat: 3 }), new BandPlayer())
    expect(c).toMatchObject({ key: 'G', chord: 'C', live: false, index: 0, next: 'Chorus', counting: true, barsLeft: 2, sections: ['Verse', 'Chorus', 'Tag'] })
    expect(c.bars).toEqual([['G'], ['D/F#'], ['Em', 'C'], ['D']])
    expect(c.nextBars).toEqual([['C'], ['G'], ['D'], ['Em'], ['C'], ['G'], ['D'], ['Em']])
  })
  it('repeats a short line to fill the section, and moves with the band', () => {
    const band = new BandPlayer()
    band.settings = { ...band.settings, transpose: 2 }
    const c = toChart(at({ sectionIndex: 1 }), band)
    expect(c.bars.map((b) => b[0])).toEqual(['D', 'A', 'E', 'F#m', 'D', 'A', 'E', 'F#m'])
    expect(c.key).toBe('A')
  })
  it('follows the leader when a section is called', () => {
    expect(toChart(at({ called: 2 }), new BandPlayer())).toMatchObject({ next: 'Tag', nextBars: [] })
  })
  it('never shows chords the band is not playing', () => {
    const band = new BandPlayer()
    band.settings = { ...band.settings, bass: { ...band.settings.bass, on: false }, keys: { ...band.settings.keys, on: false }, organ: { ...band.settings.organ, on: false } }
    expect(toChart(at({ sections: [{ name: 'Verse', bars: 4 }] }), band)).toMatchObject({ key: '', chord: '', bars: [] })
  })
})

describe('the tablet page', () => {
  const on: Record<string, (e: { data: string }) => void> = {}
  const fetch = vi.fn()
  const $ = (id: string): HTMLElement => document.getElementById(id)!
  const open = async (): Promise<void> => {
    const desktop = '../../src/main/remote/bandPage'
    const { bandPage } = (await import(/* @vite-ignore */ desktop)) as { bandPage(): string }
    const page = new DOMParser().parseFromString(bandPage(), 'text/html')
    document.body.innerHTML = page.querySelector('main')!.outerHTML
    new Function(page.querySelector('script')!.textContent!)()
  }
  const send = (s: LiveState, band = new BandPlayer()): void => on.state({ data: JSON.stringify(toRemoteState(s, null, false, band)) })
  beforeEach(() => {
    window.localStorage.clear()
    window.localStorage.setItem('levora.remote.token', 't')
    fetch.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ token: 'new' }) })
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('EventSource', class { addEventListener(n: string, f: (e: { data: string }) => void) { on[n] = f } close() {} })
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.location.hash = ''
    vi.unstubAllGlobals()
  })

  it('shows the chord now, the one after, and counts bars then beats', async () => {
    await open()
    send(at({ barInSection: 3, beat: 1 }))
    expect([$('chord').textContent, $('after').textContent]).toEqual(['Em', 'C'])
    expect([$('nextName').textContent, $('count').textContent, $('unit').textContent]).toEqual(['Chorus', '2', 'bars'])
    expect(document.querySelectorAll('.bar.now')).toHaveLength(1)
    send(at({ barInSection: 4, beat: 3 }))
    expect([$('chord').textContent, $('after').textContent]).toEqual(['D', 'C'])
    expect([$('count').textContent, $('unit').textContent]).toEqual(['2', 'beats'])
    expect($('next').className).toBe('soon')
  })
  it('writes the chords for a capo or a horn', async () => {
    await open()
    send(at({ barInSection: 2 }))
    const view = $('view') as HTMLSelectElement
    fireEvent.change(view, { target: { value: '-2' } })
    expect([$('chord').textContent, $('key').textContent]).toEqual(['C/E', 'Key F  ·  72 BPM  ·  4/4'])
    fireEvent.change(view, { target: { value: '9' } })
    expect($('chord').textContent).toBe('B/D♯')
  })
  it('fills the screen with a message until it is tapped', async () => {
    await open()
    on.message({ data: JSON.stringify({ id: 4, text: '<b>Softer</b>', from: 'Ada', left: 9000 }) })
    expect($('msg').hidden).toBe(false)
    expect($('msgText').textContent).toBe('<b>Softer</b>')
    fireEvent.click($('msg'))
    expect($('msg').hidden).toBe(true)
    expect(fetch.mock.calls[0][0]).toBe('/api/seen')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ id: 4 })
  })
  it('joins with the scanned code after one tap on an instrument', async () => {
    window.localStorage.clear()
    window.location.hash = '#123456'
    await open()
    expect($('code').hidden).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Bass' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open my chart' }))
    await waitFor(() => expect($('stand').hidden).toBe(false))
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ code: '123456', name: 'Bass', screen: true })
  })
})

describe('tempo for other software', () => {
  const make = () => {
    const out: [number, number][] = []
    return { out, clock: new ClockOut((b, t) => out.push([b, t]), (t) => t * 1000, () => 0) }
  }
  const beat = (n: number, extra = {}) => ({ time: n * 0.5, length: 0.5, bar: 1 + Math.floor(n / 4), beat: (n % 4) + 1, perBar: 4, compound: false, ...extra })
  it('pulses 24 times a beat, through the count-in, and starts on the downbeat', () => {
    const { out, clock } = make()
    clock.beat(beat(0, { countIn: true }))
    expect(out).toHaveLength(24)
    expect(out.every(([b]) => b === 0xf8)).toBe(true)
    expect(out[12][1]).toBeCloseTo(250)
    clock.beat(beat(4))
    expect(out[24]).toEqual([0xfa, 1999])
    expect(out[25]).toEqual([0xf8, 2000])
    clock.beat(beat(5))
    expect(out.filter(([b]) => b === 0xfa)).toHaveLength(1)
  })
  it('counts 12 pulses to an eighth in 6/8', () => {
    const { out, clock } = make()
    clock.beat(beat(1, { compound: true, perBar: 6 }))
    expect(out).toHaveLength(12)
  })
  it('stops after a Start still on its way, once', () => {
    const { out, clock } = make()
    clock.beat(beat(8))
    clock.beat(null)
    clock.beat(null)
    expect(out.filter(([b]) => b === 0xfc)).toEqual([[0xfc, 4000]])
  })
  it('smooths the small jumps of the audio clock', () => {
    const out: [number, number][] = []
    let jump = 0
    const clock = new ClockOut((b, t) => out.push([b, t]), (t) => t * 1000 + jump, () => 0)
    clock.beat(beat(1))
    jump = 8
    clock.beat(beat(2))
    expect(out[24][1]).toBeCloseTo(1000.8)
    jump = 400 // the audio device was rebuilt: follow it at once
    clock.beat(beat(3))
    expect(out[48][1]).toBeCloseTo(1900)
  })
  it('keeps only sensible output names', () => {
    expect(sanitizeHardware({ clockTo: ['loopMIDI', 'loopMIDI', 3, ''] }).clockTo).toEqual(['loopMIDI'])
    expect(sanitizeHardware({}).clockTo).toEqual([])
  })
})

describe('the QR code', () => {
  it('has its three corners, the right size and one answer for one text', () => {
    const m = qrCode('http://192.168.100.100:65535/band#123456')
    expect(m).toHaveLength(29)
    for (const [r, c] of [[0, 0], [0, 22], [22, 0]]) expect(m[r].slice(c, c + 7).every(Boolean)).toBe(true)
    // Checked square by square against npm's own QR library when it was written.
    let h = 0
    for (const on of qrCode('levora', 0).flat()) h = (h * 31 + (on ? 1 : 0)) >>> 0
    expect(h).toBe(1994092884)
    expect(() => qrCode('x'.repeat(107))).toThrow()
  })
})

describe('Team Screens', () => {
  const status = (patch: Partial<RemoteStatus> = {}): RemoteStatus => ({
    supported: true, running: true, port: 7710, urls: ['http://192.168.1.5:7710', 'http://10.0.0.2:7710'], pairing: null, error: null, message: null,
    devices: [{ id: 'a', name: 'Keys', plays: false, role: 'view', pairedAt: '', lastSeen: '', connected: true }], ...patch
  })
  let tell: (s: RemoteStatus) => void
  const open = async (hash: string): Promise<void> => {
    window.localStorage.clear()
    window.location.hash = hash
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
    await bridge.updateSettings({ remote: { ...DEFAULT_REMOTE, enabled: true } })
    vi.spyOn(bridge, 'getRemoteStatus').mockResolvedValue(status())
    vi.spyOn(bridge, 'onRemoteStatus').mockImplementation((f) => { tell = f; return () => {} })
    render(<SettingsProvider bridge={bridge}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
  }
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('shows a code to scan, the screens, and who has seen a message', async () => {
    await open('#/team-screens')
    const pair = vi.spyOn(bridge, 'openRemotePairing').mockResolvedValue(status())
    const say = vi.spyOn(bridge, 'sendTeamMessage').mockResolvedValue()
    fireEvent.click(await screen.findByRole('button', { name: 'Add a phone or tablet' }))
    await waitFor(() => expect(pair).toHaveBeenCalledTimes(1))
    act(() => tell(status({ pairing: { code: '246810', expiresAt: Date.now() + 60000 } })))
    expect(screen.getByRole('img', { name: 'Code to scan' })).toBeInTheDocument()
    expect(screen.getByLabelText('Pairing code')).toHaveTextContent('246810')
    fireEvent.click(screen.getByRole('button', { name: /another network/ }))
    fireEvent.click(screen.getByRole('radio', { name: '10.0.0.2' }))
    expect(screen.getByText('10.0.0.2:7710/band')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Screens' })).getByText('Keys')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Softer' }))
    expect(say).toHaveBeenCalledWith('Softer')
    act(() => tell(status({ message: { id: 1, text: 'Softer', from: '', until: 0, seen: ['Keys'] } })))
    expect(screen.getByText('Seen by Keys')).toBeInTheDocument()
  })
  it('turns the screens on and shows the code in one press', async () => {
    await open('#/team-screens')
    await screen.findByRole('list', { name: 'Screens' })
    act(() => tell(status({ running: false, devices: [] })))
    await bridge.updateSettings({ remote: DEFAULT_REMOTE })
    const pair = vi.spyOn(bridge, 'openRemotePairing').mockResolvedValue(status())
    fireEvent.click(await screen.findByRole('button', { name: 'Add a phone or tablet' }))
    expect(pair).not.toHaveBeenCalled()
    act(() => tell(status({ devices: [] })))
    await waitFor(() => expect(pair).toHaveBeenCalledTimes(1))
  })
  it('shows a tapped word on the example tablet before anything is connected', async () => {
    await open('#/team-screens')
    const say = vi.spyOn(bridge, 'sendTeamMessage').mockResolvedValue()
    await screen.findByRole('list', { name: 'Screens' })
    act(() => tell(status({ running: false, devices: [] })))
    const tablet = await screen.findByRole('img', { name: /^What a musician sees/ })
    expect(tablet).toHaveTextContent('Example song')
    fireEvent.click(screen.getByRole('button', { name: 'Softer' }))
    expect(tablet).toHaveTextContent('Softer')
    expect(say).not.toHaveBeenCalled()
  })
  it('keeps messages one tap away on the stage, and typing there never plays the band', async () => {
    await open('#/live-stage')
    const say = vi.spyOn(bridge, 'sendTeamMessage').mockResolvedValue()
    fireEvent.click(await screen.findByRole('button', { name: 'Message the band' }))
    const box = screen.getByRole('textbox', { name: 'Message to the band' })
    fireEvent.keyDown(box, { key: ' ' })
    fireEvent.change(box, { target: { value: 'Key change' } })
    fireEvent.submit(box)
    expect(say).toHaveBeenCalledWith('Key change')
    expect(screen.getByRole('button', { name: /^Play/ })).toBeEnabled()
  })
})
