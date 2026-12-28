import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let follow: (when: 'ready' | 'heard') => void
let onStage = 'First'
const controller = { onFollow: (l: typeof follow) => { follow = l; return () => undefined }, getState: () => ({ songTitle: onStage }) }
vi.mock('../../src/renderer/src/audio/PerformanceContext', async (real) => ({ ...(await real<object>()), usePerformance: () => ({ controller }) }))
import { Congregation } from '../../src/renderer/src/display/Congregation'

let pipe: { onmessage(e: { data: string }): void }
const send = vi.fn()
const latest = () => send.mock.calls.at(-1)?.[0]
const frame = (title: string, over: object = {}) => ({ title, chart: title, labels: ['Verse', 'Chorus', 'Chorus'], index: 0, bar: 1, bars: 8, chord: '', bpm: 80, beat: 1, meter: 4, next: '', ...over })
beforeEach(() => {
  localStorage.clear()
  send.mockClear()
  onStage = 'First'
  localStorage.setItem('levora.words.v1.First', JSON.stringify(['First verse', 'First chorus']))
  localStorage.setItem('levora.words.v1.Second', JSON.stringify(['Second verse', 'Second chorus']))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  vi.stubGlobal('BroadcastChannel', class { constructor() { pipe = this as never } postMessage = send; close() {} })
  vi.spyOn(window, 'open').mockReturnValue({ close: vi.fn(), closed: false } as unknown as Window)
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function live() {
  const view = render(<Congregation dock={document.body} frame={frame('First')} />)
  fireEvent.click(screen.getByText('Screen'))
  await act(async () => { fireEvent.click(screen.getByText('Take live')) })
  act(() => pipe.onmessage({ data: 'ready' }))
  return (f: object) => view.rerender(<Congregation dock={document.body} frame={f as never} />)
}

it('shows a chorus typed once every time the band sings it', async () => {
  const to = await live()
  expect(latest()).toMatchObject({ blank: false, text: 'First verse' })
  to(frame('First', { index: 2 }))
  expect(latest().text).toBe('First chorus')
  to(frame('First', { index: 0 }))
  expect(latest().text).toBe('First verse')
})

it('goes on with the next song when the band does, without going dark', async () => {
  const to = await live()
  send.mockClear()
  onStage = 'Second'
  act(() => follow('heard'))
  to(frame('Second'))
  expect(latest()).toMatchObject({ blank: false, text: 'Second verse' })
  expect(send.mock.calls.every(([d]) => d.blank === false)).toBe(true)
  // A song picked by hand is still private until Take live.
  onStage = 'First'
  to(frame('First'))
  expect(latest().blank).toBe(true)
})

it('keeps the words away while a pad holds for prayer', async () => {
  const to = await live()
  onStage = 'Second'
  act(() => follow('heard'))
  to(frame('Second', { beat: 0, waiting: true }))
  expect(latest()).toMatchObject({ blank: false, text: '' })
  to(frame('Second'))
  expect(latest().text).toBe('Second verse')
})

it('never brings back a screen the operator made dark', async () => {
  const to = await live()
  fireEvent.click(screen.getAllByText('Blackout')[0])
  expect(latest().blank).toBe(true)
  onStage = 'Second'
  act(() => follow('heard'))
  to(frame('Second'))
  expect(latest().blank).toBe(true)
})
