import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_REMOTE, type PlayMessage, type RemoteStatus } from '@shared/remote'
import { App } from '../../src/renderer/src/App'
import { AudioEngine } from '../../src/renderer/src/audio/engine'
import { bridge } from '../../src/renderer/src/bridge'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'

describe('the phone as an instrument', () => {
  let sent: string[], line: { onopen(): void; onmessage(e: { data: string }): void; onclose(e: { code: number }): void }
  const $ = (id: string): HTMLElement => document.getElementById(id)!
  const fetch = vi.fn()
  const open = async (path: string): Promise<void> => {
    window.history.replaceState(null, '', path)
    const desktop = '../../src/main/remote/playPage'
    const { playPage } = (await import(/* @vite-ignore */ desktop)) as { playPage(): string }
    const page = new DOMParser().parseFromString(playPage(), 'text/html')
    document.body.innerHTML = page.querySelector('main')!.outerHTML
    new Function(page.querySelector('script')!.textContent!)()
  }
  const state = (keys: object | null): void => line.onmessage({ data: `s${JSON.stringify({ keys, kit: 'Studio', latency: 40 })}` })
  const KEYS = { name: 'Warm piano', scenes: ['Verse', 'Chorus'], at: 0 }
  const touch = (el: Element, type: string, id: number): void => { fireEvent(el, Object.assign(new MouseEvent(type, { bubbles: true, clientX: 0, clientY: 0 }), { pointerId: id })) }
  beforeEach(() => {
    sent = []
    window.localStorage.clear()
    window.localStorage.setItem('levora.remote.token', 'mine')
    fetch.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ token: 'new' }) })
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('WebSocket', class { readyState = 1; constructor() { line = this as never } send(t: string) { if (!t.startsWith('t')) sent.push(t) } close() {} })
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.history.replaceState(null, '', '/')
    vi.unstubAllGlobals()
  })

  it('plays from one scan: no name, no typing', async () => {
    window.localStorage.clear()
    await open('/drums#123456')
    expect(window.location.hash).toBe('')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ code: '123456', play: true })
    await waitFor(() => expect(window.localStorage.getItem('levora.remote.token')).toBe('new'))
    line.onopen()
    expect(sent).toEqual(['a new'])
    expect($('drums').hidden).toBe(false)
  })

  it('hits a drum as the finger lands', async () => {
    await open('/drums')
    line.onopen(); state(null)
    touch(document.querySelector('[data-id=snare]')!, 'pointerdown', 1)
    expect(sent.at(-1)).toMatch(/^h snare \d+$/)
  })

  it('holds chords, lets every finger go, and says when Keys Studio is closed', async () => {
    await open('/keys')
    line.onopen(); state(null)
    expect($('shut').hidden).toBe(false)
    state(KEYS)
    expect($('shut').hidden).toBe(true)
    expect($('name').textContent).toBe('Warm piano')
    const key = (m: number): Element => document.querySelector(`[data-midi="${m}"]`)!
    touch(key(60), 'pointerdown', 1); touch(key(64), 'pointerdown', 2)
    expect(sent.slice(1).map((x) => x.split(' ').slice(0, 2).join(' '))).toEqual(['n 60', 'n 64'])
    touch(key(60), 'pointerup', 1)
    expect(sent.at(-1)).toBe('o 60')
    // Moving up the keyboard with a finger down never leaves a note ringing.
    $('higher').click()
    expect(sent.at(-1)).toBe('o 64')
    expect(document.querySelector('[data-midi="72"]')).not.toBeNull()
    ;($('scenes').children[1] as HTMLElement).click()
    expect(sent.at(-1)).toBe('s 1')
    $('sustain').click()
    expect(sent.at(-1)).toBe('p 1')
  })

  it('asks for a new scan when it may not play', async () => {
    await open('/drums')
    line.onclose({ code: 4403 })
    expect($('pair').hidden).toBe(false)
    expect($('pairError').textContent).toContain('scan the code')
    expect(window.localStorage.getItem('levora.remote.token')).toBe('mine') // the chart still works
  })
})

describe('in the studios', () => {
  let status: (s: RemoteStatus) => void, play: (m: PlayMessage) => void
  const RUNNING: RemoteStatus = { supported: true, running: true, port: 7710, urls: ['http://192.168.1.20:7710'], pairing: null, devices: [], error: null, message: null }
  const publish = vi.fn()
  beforeEach(async () => {
    window.localStorage.clear()
    publish.mockReset()
    await bridge.updateSettings({ remote: { ...DEFAULT_REMOTE, enabled: true } })
    vi.spyOn(bridge, 'getRemoteStatus').mockResolvedValue(RUNNING)
    vi.spyOn(bridge, 'onRemoteStatus').mockImplementation((l) => { status = l; return () => {} })
    vi.spyOn(bridge, 'onRemotePlay').mockImplementation((l) => { play = l; return () => {} })
    vi.spyOn(bridge, 'publishPlay').mockImplementation(publish)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    window.location.hash = ''
  })
  const go = (hash: string): void => {
    window.location.hash = hash
    render(<SettingsProvider bridge={bridge}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
  }

  it('shows a code for this studio, who is playing, and closes the code after', async () => {
    const show = vi.spyOn(bridge, 'openRemotePairing').mockResolvedValue(RUNNING)
    const hide = vi.spyOn(bridge, 'closeRemotePairing').mockResolvedValue()
    go('#/drum-studio')
    fireEvent.click(await screen.findByRole('button', { name: 'Phone or iPad' }))
    await waitFor(() => expect(show).toHaveBeenCalled())
    act(() => status({ ...RUNNING, pairing: { code: '123456', expiresAt: Date.now() + 60000 }, devices: [{ id: 'a', name: 'iPad', role: 'view', plays: true, pairedAt: '', lastSeen: '', connected: true }] }))
    const box = await screen.findByRole('dialog', { name: 'Play the drums on a phone or iPad' })
    expect(await screen.findByRole('img', { name: 'Code to scan' })).toBeInTheDocument()
    expect(box).toHaveTextContent('192.168.1.20:7710/drums')
    expect(screen.getByRole('list', { name: 'Playing now' })).toHaveTextContent('iPad')
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(hide).toHaveBeenCalled()
  })

  it('plays the drums from a phone on any page', async () => {
    const audition = vi.spyOn(AudioEngine.prototype, 'audition').mockResolvedValue()
    go('#/home')
    await waitFor(() => expect(play).toBeDefined())
    await screen.findAllByRole('heading')
    play({ from: 'a', event: { kind: 'hit', id: 'kick', velocity: 0.9 } })
    expect(audition).toHaveBeenCalledWith('kick', 0.9)
  })

  it('plays the keys while Keys Studio is open, and lets go when the phone leaves', async () => {
    const release = vi.fn()
    const hand = vi.spyOn(AudioEngine.prototype, 'playHand').mockImplementation(() => ({ release }))
    go('#/keys-studio')
    await waitFor(() => expect(publish.mock.lastCall?.[0].keys?.scenes).toHaveLength(4))
    act(() => play({ from: 'a', event: { kind: 'on', midi: 60, velocity: 0.8 } }))
    expect(hand.mock.calls.some((c) => c[1] === 60)).toBe(true)
    act(() => play({ from: 'a', event: { kind: 'pedal', down: true } }))
    act(() => play({ from: 'a', event: { kind: 'off', midi: 60 } }))
    expect(release).not.toHaveBeenCalled()
    act(() => play({ from: 'a', event: { kind: 'gone' } }))
    expect(release).toHaveBeenCalled()
    act(() => play({ from: 'a', event: { kind: 'scene', at: 2 } }))
    await waitFor(() => expect(publish.mock.lastCall?.[0].keys.at).toBe(2))
  })
})
