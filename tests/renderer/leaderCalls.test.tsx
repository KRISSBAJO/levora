import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import { callNames, familyOf, findCall } from '../../src/renderer/src/live/calls'
import { LeaderCalls } from '../../src/renderer/src/live/LeaderCalls'
import { fillWords } from '../../src/renderer/src/display/importSong'
import { toRemoteState } from '../../src/renderer/src/remote/remoteState'
import { GroovePlayer } from '../../src/renderer/src/audio/grooveEngine'
import { describeNext, initialLiveState, liveReducer, nextUp, type LiveAction, type LiveState, type StageSong } from '../../src/renderer/src/live/stageLogic'

const names = ['Intro', 'Verse 1', 'Chorus 1/2', 'Chorus 2/2', 'Verse 2', 'Chorus', 'Bridge', 'Final chorus', 'Outro']
const song = (over: Partial<StageSong> = {}): StageSong => ({
  title: 'Song', key: 'G', bpm: 72, timeSignature: '4/4', feel: 'worship', intensity: 2, autoEnding: true,
  sections: names.map((name) => ({ name, bars: /Intro|Outro/.test(name) ? 2 : 8 })), ...over
})
const run = (s: LiveState, ...a: LiveAction[]): LiveState => a.reduce(liveReducer, s)
const bars = (s: LiveState, n: number): LiveState => run(s, ...Array<LiveAction>(n * 4).fill({ type: 'tick' }))
const call = (name: string): LiveAction => ({ type: 'call', name })
/** Playing the first bar of a section. */
const at = (index: number, over: Partial<StageSong> = {}): LiveState =>
  run(initialLiveState({ bpm: 72, timeSignature: '4/4' }), { type: 'load-song', song: song(over) }, { type: 'jump-section', index }, { type: 'play' })
const where = (s: LiveState): string => `${s.sections[s.sectionIndex].name}:${s.barInSection}`

describe('what a call means', () => {
  it('knows sections by kind, whatever they are numbered', () => {
    expect(['Chorus', 'CHORUS 2', 'Final chorus', 'Chorus 1/2', 'Chorus 2 1/2', 'Chorus2', 'Pre-Chorus 1', 'Verse'].map(familyOf))
      .toEqual(['chorus', 'chorus', 'chorus', 'chorus', 'chorus', 'chorus', 'pre chorus', 'verse'])
    expect(callNames(song().sections).map((c) => c.label)).toEqual(['Verse', 'Chorus', 'Bridge', 'Tag'])
    // Never two buttons called Build.
    expect(callNames([{ name: 'Build 2' }])[0]).toEqual({ id: 'build', label: 'Build section' })
    expect(callNames([{ name: 'Tag' }, { name: 'Refrain' }]).map((c) => c.id)).toEqual(['refrain', 'tag'])
  })
  it('takes the one playing, else the next, else the last one sung', () => {
    const s = song().sections
    expect([findCall(s, 5, 'chorus'), findCall(s, 4, 'chorus'), findCall(s, 8, 'chorus'), findCall(s, 2, 'verse'), findCall(s, 7, 'verse')]).toEqual([5, 5, 7, 4, 4])
    expect(findCall(s, 0, 'vamp')).toBeNull()
    expect(findCall([{ name: 'Verse' }, { name: 'Refrain' }], 0, 'chorus')).toBe(1)
  })
})

describe('calling it live', () => {
  it('one tap: chorus again when this one ends, led in by a fill, then on as before', () => {
    const s = run(bars(at(5), 3), call('chorus'))
    expect(nextUp(s)).toMatchObject({ name: 'Chorus again', bars: 5 })
    expect(describeNext(s)).toBe('Chorus again in 5 bars')
    const last = bars(s, 4)
    expect([where(last), last.activeEvent]).toEqual(['Chorus:8', 'fill'])
    const again = bars(last, 1)
    expect([where(again), again.called, again.activeEvent]).toEqual(['Chorus:1', null, null])
    expect(where(bars(again, 8))).toBe('Bridge:1')
  })
  it('two taps: the very next bar; three: never mind', () => {
    const twice = run(bars(at(1), 2), call('bridge'), call('bridge'))
    expect(nextUp(twice)).toMatchObject({ name: 'Bridge', bars: 1 })
    expect(where(bars(twice, 1))).toBe('Bridge:1')
    const never = run(twice, call('bridge'))
    expect(never).toMatchObject({ nextSection: null, called: null })
    expect(where(bars(never, 6))).toBe('Chorus 1/2:1')
  })
  it('a different call replaces the first', () => {
    const s = run(at(1), call('bridge'), call('bridge'), call('chorus'))
    expect(s).toMatchObject({ nextSection: null, called: 2 })
  })
  it('tag: the last four bars again, as many times as tapped', () => {
    const s = bars(run(at(7), call('tag'), call('tag')), 7)
    expect([where(s), nextUp(s).name]).toEqual(['Final chorus:8', 'Tag ×2'])
    const one = bars(s, 1)
    expect([where(one), one.tag]).toEqual(['Final chorus:5', 1])
    const two = bars(one, 4)
    expect([where(two), two.tag]).toEqual(['Final chorus:5', 0])
    expect(where(bars(two, 4))).toBe('Outro:1')
    expect(run(at(7), call('tag'), call('tag'), call('tag'), call('tag')).tag).toBe(0)
  })
  it('a song with its own Tag goes there', () => {
    const s = run(at(0, { sections: [{ name: 'Chorus', bars: 2 }, { name: 'Bridge', bars: 2 }, { name: 'Tag', bars: 4 }] }), call('tag'))
    expect(where(bars(s, 2))).toBe('Tag:1')
  })
  it('works out of a held section, a vamp and Repeat', () => {
    const held = run(at(1), { type: 'repeat' }, call('chorus'))
    const s = bars(held, 8)
    expect([where(s), s.repeat]).toEqual(['Chorus 1/2:1', false])
    const vamp = run(bars(at(1), 6), { type: 'direct', command: { cue: 'vamp', when: 'now', sax: 'alto' } }, call('bridge'))
    const out = bars(vamp, 2)
    expect([where(out), !!out.director?.vamp]).toEqual(['Bridge:1', false])
  })
  it('"one more time" rescues a song that is already ending', () => {
    const ending = bars(at(8), 2)
    expect(ending.activeEvent).toBe('ending')
    const s = run(ending, call('chorus'))
    expect(describeNext(s)).toBe('Next bar: Final chorus')
    expect([where(bars(s, 1)), bars(s, 1).transport]).toEqual(['Final chorus:1', 'playing'])
    // Changing your mind lets it end.
    expect(bars(run(s, call('chorus'), call('chorus')), 1).transport).toBe('stopped')
    expect(where(bars(run(ending, call('tag')), 1))).toBe('Outro:1')
  })
  it('stops a song turning into the next one, and goes back to its own speed', () => {
    const next = song({ title: 'Next', key: 'A', bpm: 80 })
    const link = bars(run(at(8), { type: 'onward', onward: { after: 'straight', song: next } }), 2)
    expect(link.joining).toBe(72)
    const s = run(link, { type: 'tick' }, call('chorus'))
    expect(s).toMatchObject({ joining: null, bpm: 72 })
    const back = run(s, ...Array<LiveAction>(3).fill({ type: 'tick' }))
    expect([where(back), back.songTitle, back.bpm]).toEqual(['Final chorus:1', 'Song', 72])
    // It still flows on when it ends the second time.
    expect(bars(back, 8 + 2 + 1).songTitle).toBe('Next')
  })
  it('the auto pad leaves when an ending is called back', () => {
    const ending = bars(run(at(8), { type: 'onward', onward: { after: 'pad', song: null } }), 2)
    expect(ending.pad).not.toBeNull()
    expect(bars(run(ending, call('chorus')), 1).pad).toBeNull()
  })
  it('Ending cancels a call, and so do Stop and Panic; the lock blocks new ones', () => {
    const s = run(at(5), call('chorus'), call('tag'))
    expect(run(s, { type: 'event', event: 'ending' })).toMatchObject({ called: null, tag: 0, queuedEvent: 'ending' })
    for (const type of ['stop', 'panic'] as const) expect(run(s, { type })).toMatchObject({ called: null, tag: 0 })
    expect(run(at(5), { type: 'lock', locked: true }, call('chorus')).called).toBeNull()
    expect(run(at(5), { type: 'event', event: 'ending' }, call('chorus'))).toMatchObject({ queuedEvent: null, called: 5 })
  })
  it('while stopped it chooses where to start', () => {
    expect(where(run(at(1), { type: 'stop' }, call('bridge')))).toBe('Bridge:1')
  })
  it('the drummer plays the fill and lands on a crash', () => {
    const p = new GroovePlayer()
    let s = run(at(5), call('chorus')), crash = false, fill = false
    p.hitsForBeat(null, s, { metronome: false })
    for (let i = 0; i < 32; i++) {
      const prev = s
      s = run(s, { type: 'tick' })
      const hits = p.hitsForBeat(prev, s, { metronome: false })
      if (where(s) === 'Chorus:8') fill ||= p.current?.part === 'fill'
      if (where(s) === 'Chorus:1' && s.beat === 1) crash = hits.some((h) => h.sound.startsWith('crash'))
    }
    expect([fill, crash]).toEqual([true, true])
  })
})

describe('lyrics that follow', () => {
  it('a chorus or bridge typed once is there every time; verses are never guessed', () => {
    const w = fillWords(['', 'V1', '', 'Praise\nHim\nForever', '', '', '', ''], names)
    expect(w).toEqual(['', 'V1', 'Praise\nHim\nForever', 'Praise\nHim\nForever', '', 'Praise\nHim\nForever', '', 'Praise\nHim\nForever', ''])
    expect(fillWords(['One\nTwo\nThree', ''], ['Chorus', 'Tag'])).toEqual(['One\nTwo\nThree', 'Three'])
  })
})

describe('on every control', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
    window.localStorage.clear()
    window.location.hash = '#/live-stage'
  })
  it('phones see what the song has and what was called', () => {
    expect(toRemoteState(run(at(5), call('chorus')), null, false)).toMatchObject({ calls: ['verse', 'chorus', 'bridge', 'tag'], called: 'chorus' })
    expect(toRemoteState(at(0, { sections: [{ name: 'Verse', bars: 4 }] }), null, false)).toMatchObject({ calls: ['verse', 'tag'], called: '' })
  })
  it('the phone page offers only what the song has, and lights what was called', async () => {
    // The page belongs to the desktop side, which this side's types do not list.
    const desktop = '../../src/main/remote/remotePage'
    const { remotePage } = (await import(/* @vite-ignore */ desktop)) as { remotePage(): string }
    const page = new DOMParser().parseFromString(remotePage(), 'text/html')
    document.body.innerHTML = page.querySelector('main')!.outerHTML
    window.localStorage.setItem('levora.remote.token', 't')
    const on: Record<string, (e: { data: string }) => void> = {}
    vi.stubGlobal('EventSource', class { addEventListener(n: string, f: (e: { data: string }) => void) { on[n] = f } close() {} })
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetch)
    new Function(page.querySelector('script')!.textContent!)()
    on.hello({ data: JSON.stringify({ name: 'Leader', role: 'control' }) })
    const only = { sections: [{ name: 'Verse', bars: 4 }, { name: 'Chorus', bars: 4 }] }
    on.state({ data: JSON.stringify(toRemoteState(run(at(0, only), call('chorus')), null, false)) })
    const b = (n: string) => document.querySelector<HTMLButtonElement>(`[data-action="${n}"]`)!
    expect([b('verse').disabled, b('chorus').disabled, b('bridge').disabled, b('tag').disabled]).toEqual([false, false, true, false])
    expect([b('verse').className, b('chorus').className]).toEqual(['', 'on'])
    fireEvent.click(b('tag'), { detail: 0 })
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'tag' })
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })
  it('the buttons say what will happen', () => {
    const dispatch = vi.fn()
    const { rerender } = render(<LeaderCalls state={run(at(5), call('chorus'))} dispatch={dispatch} />)
    expect(screen.getByRole('button', { name: 'Chorus again, after this' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Bridge' }))
    expect(dispatch).toHaveBeenCalledWith({ type: 'call', name: 'bridge' })
    rerender(<LeaderCalls state={run(at(5), call('bridge'), call('bridge'))} dispatch={dispatch} />)
    expect(screen.getByRole('button', { name: 'Bridge, next bar' })).toBeInTheDocument()
  })
  it('number keys press them on the stage', async () => {
    render(<SettingsProvider bridge={createBrowserBridge(window.localStorage)}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
    const calls = await screen.findByRole('navigation', { name: 'Leader calls' })
    expect(within(calls).getAllByRole('button').map((b) => b.textContent)).toEqual(['Verse1', 'Chorus2', 'Bridge3', 'Tag4'])
    act(() => { fireEvent.keyDown(document.body, { key: '3' }) })
    const sections = screen.getByRole('navigation', { name: 'Song sections' })
    expect(within(sections).getByRole('button', { current: 'step' })).toHaveTextContent('Bridge')
  })
})
