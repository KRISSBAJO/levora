import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/renderer/src/App'
import { createBrowserBridge } from '../../src/renderer/src/bridge'
import { SettingsProvider } from '../../src/renderer/src/settings/SettingsContext'
import { PerformanceProvider } from '../../src/renderer/src/audio/PerformanceContext'
import type { PerformanceController } from '../../src/renderer/src/audio/performance'
import { AudioEngine } from '../../src/renderer/src/audio/engine'

type FakeInput = { id: string; name: string; state: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }
let input: FakeInput
/** Notes sounding now, as "sound:midi". */
let sounding: string[]
let struck: string[]

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.location.hash = '#/keys-studio'
  input = { id: 'k', name: 'Stage Keyboard', state: 'connected', onmidimessage: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: vi.fn(async () => ({ inputs: new Map([[input.id, input]]), outputs: new Map(), onstatechange: null })) })
  sounding = []
  struck = []
  vi.spyOn(AudioEngine.prototype, 'playHand').mockImplementation((sound, midi) => {
    const id = `${sound}:${midi}`
    sounding.push(id)
    struck.push(id)
    return { release: () => { const i = sounding.indexOf(id); if (i >= 0) sounding.splice(i, 1) } }
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess
})

/** One plain piano, so a test hears one sound for each key. */
const plain = { sound: 'piano', under: 'none' }
async function open(saved: object = plain) {
  window.localStorage.setItem('levora.keysStudio', JSON.stringify(saved))
  render(
    <SettingsProvider bridge={createBrowserBridge(window.localStorage)}>
      <PerformanceProvider><App /></PerformanceProvider>
    </SettingsProvider>
  )
  return screen.findByRole('group', { name: 'Piano keys' })
}
const send = (...bytes: number[]) => act(() => input.onmidimessage?.({ data: new Uint8Array(bytes) }))

describe('Keys Studio', () => {
  it('plays a key while it is pressed and lights it', async () => {
    const piano = await open()
    const c = within(piano).getByRole('button', { name: 'C4' })
    fireEvent.pointerDown(c, { button: 0, pointerId: 1 })
    expect(sounding).toEqual(['piano:60'])
    expect(c.dataset.on).toBe('me')
    fireEvent.pointerUp(window, { pointerId: 1 })
    expect(sounding).toEqual([])
    expect(c.dataset.on).toBe('')
  })

  it('plays from the computer keyboard, and lets go when the window loses focus', async () => {
    await open()
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA', repeat: true })
    fireEvent.keyDown(window, { key: 'd', code: 'KeyD' })
    expect(sounding).toEqual(['piano:60', 'piano:64'])
    fireEvent.blur(window)
    expect(sounding).toEqual([])
    fireEvent.keyDown(window, { key: 'b', code: 'KeyB', ctrlKey: true })
    expect(struck).toHaveLength(2)
  })

  it('plays a whole chord from one button and names it', async () => {
    await open()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Key' }), 'G')
    const pad = within(screen.getByRole('group', { name: 'Chords' })).getByRole('button', { name: 'Em chord' })
    fireEvent.pointerDown(pad, { button: 0, pointerId: 1 })
    expect(new Set(sounding.map((s) => Number(s.split(':')[1]) % 12))).toEqual(new Set([4, 7, 11]))
    expect(screen.getByRole('heading', { level: 2, name: 'Em' })).toBeInTheDocument()
    fireEvent.pointerUp(pad, { pointerId: 1 })
    expect(sounding).toEqual([])
  })

  it('Hold keeps a chord until the next one', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Hold' }))
    const tap = (key: string): void => { fireEvent.keyDown(window, { key, code: `Digit${key}` }); fireEvent.keyUp(window, { key, code: `Digit${key}` }) }
    tap('1')
    const one = [...sounding]
    expect(one.length).toBeGreaterThan(3)
    tap('4')
    expect(sounding).not.toEqual(one)
    tap('4')
    expect(sounding).toEqual([])
  })

  it('shapes a synth sound, and starts afresh with another', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: /^Layer 1: .*Change$/ }))
    // Every sound has its shape, not only the synths.
    expect(screen.getByRole('tab', { name: 'Shape' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Synth' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Glide lead' }))
    await userEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    const glide = screen.getByRole('slider', { name: 'Glide' })
    expect(Number(glide.getAttribute('aria-valuenow') ?? (glide as HTMLInputElement).value)).toBeGreaterThan(0)
    const layer = () => JSON.parse(window.localStorage.getItem('levora.keysStudio')!).scenes.verse.layers[0]
    const bright = screen.getByRole('slider', { name: 'Bright' })
    bright.focus()
    fireEvent.keyDown(bright, { key: 'ArrowUp' })
    await waitFor(() => expect(layer().bright).toBeGreaterThan(0.5))
    await userEvent.click(screen.getByRole('button', { name: 'As it was made' }))
    await waitFor(() => expect(layer().bright).toBe(0.5))
    await userEvent.click(screen.getByRole('tab', { name: 'Sound' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Analog pad' }))
    await waitFor(() => expect(layer()).toMatchObject({ sound: 'analog', glide: 0 }))
  })

  it('shows eight layers, and a keyboard’s own faders move them', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Mix the layers' }))
    expect(screen.queryByRole('button', { name: 'Add layer 8' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Show eight layers' }))
    expect(screen.getByRole('button', { name: 'Add layer 8' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Touch' }))
    await userEvent.click(screen.getByRole('button', { name: 'Faders' }))
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    await userEvent.click(screen.getAllByRole('button', { name: 'Set up' })[0])
    // The pedal and the wheel are never faders.
    send(0xb0, 64, 127)
    send(0xb0, 1, 10)
    send(0xb0, 30, 5)
    send(0xb0, 31, 5)
    await waitFor(() => expect(screen.getByRole('img', { name: 'Faders learned: 2 of 8' })).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    const level = () => JSON.parse(window.localStorage.getItem('levora.keysStudio')!).scenes?.verse.layers[0].level
    // Far below the sound: it waits.
    send(0xb0, 30, 2)
    await waitFor(() => expect(document.querySelector('.ks-fader[data-waiting=true]')).not.toBeNull())
    await waitFor(() => expect(level()).toBeGreaterThan(0.5))
    send(0xb0, 30, 127)
    await waitFor(() => expect(level()).toBe(1))
    send(0xb0, 30, 64)
    await waitFor(() => expect(level()).toBeCloseTo(0.504, 2))
  })

  it('records a part and lists it', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Record' }))
    await userEvent.click(screen.getByRole('button', { name: 'On my own' }))
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    fireEvent.keyUp(window, { key: 'a', code: 'KeyA' })
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }))
    const parts = await screen.findByRole('region', { name: 'Your parts' })
    expect(within(parts).getByRole('textbox', { name: 'Name of this part' })).toHaveValue('Take 1')
    const give = within(parts).getByRole('switch', { name: 'The band plays Take 1' })
    await userEvent.click(give)
    expect(give).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(within(parts).getByRole('button', { name: 'Delete Take 1' }))
    await userEvent.click(within(parts).getByRole('button', { name: 'Yes, delete Take 1' }))
    expect(within(parts).queryByRole('listitem')).toBeNull()
  })

  it('opens the sound maker from the Mine drawer', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: /^Layer 1: .*Change$/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Mine' }))
    await userEvent.click(screen.getByRole('button', { name: 'Make a sound' }))
    const maker = screen.getByRole('region', { name: 'Make a sound' })
    expect(within(maker).getByRole('button', { name: /Record it/ })).toBeInTheDocument()
    expect(within(maker).getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('adds a layer from its picture, splits it to one hand, and remembers', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Add a sound' }))
    await userEvent.click(screen.getByRole('button', { name: 'Soft' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Strings' }))
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    // Choosing a sound plays it, briefly.
    await waitFor(() => expect(struck).toContain('strings:67'))
    await waitFor(() => expect(sounding).toEqual([]), { timeout: 2000 })
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    expect(sounding).toEqual(['piano:60', 'strings:60'])
    fireEvent.keyUp(window, { key: 'a', code: 'KeyA' })
    // All keys → left hand: middle C belongs to the right.
    await userEvent.click(screen.getByRole('button', { name: 'Mix the layers' }))
    await userEvent.click(screen.getByRole('button', { name: /^Strings plays: All keys/ }))
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    expect(sounding).toEqual(['piano:60'])
    await waitFor(() => expect(JSON.parse(localStorage.getItem('levora.keysStudio')!).scenes.verse.layers[1]).toMatchObject({ sound: 'strings', zone: 'low' }))
  })

  it('changes scene from a key or a button while notes ring on, and puts a scene back', async () => {
    await open()
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    fireEvent.keyDown(window, { key: 'n', code: 'KeyN' })
    expect(screen.getByRole('radio', { name: 'Big Finish' })).toBeChecked()
    expect(sounding).toEqual(['piano:60'])
    fireEvent.keyDown(window, { key: 's', code: 'KeyS' })
    expect(sounding).toEqual(['piano:60', 'concert:62', 'choir:62', 'brass:62'])
    await userEvent.click(screen.getByRole('button', { name: /Concert grand\. Change$/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mix the layers' }))
    expect(screen.queryByRole('slider', { name: 'Concert grand level' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Put Big Finish back as it came' }))
    expect(screen.getByRole('slider', { name: 'Concert grand level' })).toBeInTheDocument()
  })

  it('the knob and wheels answer the screen and a keyboard', async () => {
    const bend = vi.spyOn(AudioEngine.prototype, 'setHandBend')
    const mod = vi.spyOn(AudioEngine.prototype, 'setHandMod')
    const knob = vi.spyOn(AudioEngine.prototype, 'setHandKnob')
    await open()
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Fullness' }), { key: 'End' })
    expect(knob).toHaveBeenLastCalledWith(1)
    await userEvent.click(screen.getByRole('button', { name: 'Connect a keyboard' }))
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    send(0xe0, 127, 127)
    expect(bend).toHaveBeenLastCalledWith(2)
    send(0xe0, 0, 64)
    expect(bend).toHaveBeenLastCalledWith(0)
    send(0xb0, 1, 127)
    expect(mod).toHaveBeenLastCalledWith(1)
    send(0xb0, 74, 0)
    expect(knob).toHaveBeenLastCalledWith(0)
    send(0xc0, 2)
    expect(screen.getByRole('radio', { name: 'Chorus' })).toBeChecked()
  })

  it('a connected keyboard plays the keys with its pedal, not the drums', async () => {
    const drums = vi.spyOn(AudioEngine.prototype, 'trigger')
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Connect a keyboard' }))
    expect(await screen.findByText('Stage Keyboard')).toBeInTheDocument()
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    send(0x90, 36, 100)
    expect(sounding).toEqual(['piano:36'])
    send(0xb0, 64, 127)
    send(0x80, 36, 0)
    expect(sounding).toEqual(['piano:36'])
    send(0xb0, 64, 0)
    expect(sounding).toEqual([])
    expect(drums).not.toHaveBeenCalled()
  })

  it('closes a layer with its scene, and keeps the faders open', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: /Grand piano\. Change$/ }))
    expect(screen.getByRole('tab', { name: 'Shape' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Chorus' }))
    expect(screen.queryByRole('tab', { name: 'Shape' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Mix the layers' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Prayer' }))
    expect(screen.getByRole('button', { name: 'Show eight layers' })).toBeInTheDocument()
  })

  it('shows every key a keyboard plays, even beyond the ones on screen', async () => {
    const piano = await open()
    await userEvent.click(screen.getByRole('button', { name: 'Connect a keyboard' }))
    await waitFor(() => expect(input.onmidimessage).toBeTruthy())
    for (const [midi, name] of [[96, 'C7'], [24, 'C1'], [60, 'C4']] as const) {
      send(0x90, midi, 100)
      expect(within(piano).getByRole('button', { name }).dataset.on).toBe('me')
      send(0x80, midi, 0)
      expect(within(piano).getByRole('button', { name }).dataset.on).toBe('')
    }
  })

  it('keeps the tuning, moves it by key, and puts it back to A 440', async () => {
    const bend = vi.spyOn(AudioEngine.prototype, 'setHandBend')
    await open({ ...plain, tune: 20 })
    const tuning = screen.getByRole('slider', { name: 'Tuning' })
    expect(tuning).toHaveAttribute('aria-valuetext', 'A 445')
    await waitFor(() => expect(bend).toHaveBeenLastCalledWith(0.2))
    fireEvent.keyDown(tuning, { key: 'ArrowUp' })
    expect(bend).toHaveBeenLastCalledWith(0.21)
    fireEvent.doubleClick(tuning)
    expect(bend).toHaveBeenLastCalledWith(0)
    await waitFor(() => expect(JSON.parse(localStorage.getItem('levora.keysStudio')!).tune).toBe(0))
  })

  it('changes the organ’s stops, and only an organ has them', async () => {
    const layers = vi.spyOn(AudioEngine.prototype, 'setHandLayers')
    await open()
    await userEvent.click(screen.getByRole('button', { name: /Grand piano\. Change$/ }))
    await userEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    expect(screen.queryByRole('group', { name: 'Stops' })).toBeNull()
    await userEvent.click(screen.getByRole('tab', { name: 'Sound' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Pipe organ' }))
    await userEvent.click(screen.getByRole('tab', { name: 'Shape' }))
    const stops = screen.getByRole('group', { name: 'Stops' })
    expect(within(stops).getByRole('button', { name: 'Main' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(within(stops).getByRole('button', { name: 'Deep' }))
    expect(layers.mock.lastCall![0][0]).toMatchObject({ stops: 5 })
    await userEvent.click(screen.getByRole('button', { name: 'As it was made' }))
    expect(layers.mock.lastCall![0][0]).toMatchObject({ stops: 4 })
  })

  it('loads a ready sound, undoes it, and saves one of your own', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: /^Sounds\. Now Verse/ }))
    const shelf = screen.getByRole('region', { name: 'Sounds' })
    await userEvent.click(within(shelf).getByRole('radio', { name: 'Big' }))
    await userEvent.click(within(shelf).getByRole('button', { name: 'Cathedral' }))
    expect(screen.getByRole('button', { name: /Pipe organ\. Change$/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Mix the layers' }))
    expect(screen.getByRole('slider', { name: 'Pipe organ level' })).toBeInTheDocument()
    await waitFor(() => expect(struck).toContain('pipes:67'))
    await userEvent.click(within(shelf).getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('slider', { name: 'Grand piano level' })).toBeInTheDocument()
    await userEvent.click(within(shelf).getByRole('button', { name: 'Save' }))
    await userEvent.type(within(shelf).getByRole('textbox', { name: 'Name for this sound' }), 'Sunday nan{Enter}')
    expect(within(shelf).getByRole('button', { name: 'Sunday nan' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(JSON.parse(localStorage.getItem('levora.keysStudio')!).mine[0].name).toBe('Sunday nan'))
    await userEvent.click(within(shelf).getByRole('button', { name: 'Remove Sunday nan' }))
    await userEvent.click(within(shelf).getByRole('button', { name: 'Yes, remove Sunday nan' }))
    expect(within(shelf).queryByRole('button', { name: 'Sunday nan' })).toBeNull()
  })

  it('shapes a layer with effects, movement and a rhythm', async () => {
    const layers = vi.spyOn(AudioEngine.prototype, 'setHandLayers')
    await open()
    await userEvent.click(screen.getByRole('button', { name: /Grand piano\. Change$/ }))
    await userEvent.click(screen.getByRole('tab', { name: 'Effects' }))
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Space' }), { key: 'End' })
    await userEvent.click(screen.getByRole('radio', { name: 'Sway' }))
    expect(layers.mock.lastCall![0][0]).toMatchObject({ space: 1, move: 'sway' })
    await userEvent.click(screen.getByRole('tab', { name: 'Rhythm' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Ripple' }))
    struck = []
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    // Played by the pattern, over and over, not once by the key.
    await waitFor(() => expect(struck.filter((x) => x === 'piano:60').length).toBeGreaterThan(2), { timeout: 3000 })
    fireEvent.keyUp(window, { key: 'a', code: 'KeyA' })
  })

  it('gives a song scenes of its own', async () => {
    await open()
    expect(screen.queryByRole('switch', { name: /^Scenes just for/ })).toBeNull()
    const { controller } = (window as unknown as { __levora: { controller: PerformanceController } }).__levora
    // The app sets out its own (empty) service first; a song put on before that would be taken off.
    await waitFor(() => expect(controller.getState().onward).not.toBeNull())
    const put = (title: string) => act(() => controller.dispatch({ type: 'load-song', song: { title, bpm: 100, timeSignature: '4/4', feel: 'worship', intensity: 3, autoEnding: false, sections: [{ name: 'Verse', bars: 4 }] } } as never))
    put('Song A')
    await userEvent.click(await screen.findByRole('switch', { name: 'Scenes just for Song A' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Chorus' }))
    put('Song B')
    expect(screen.getByRole('radio', { name: 'Verse' })).toBeChecked()
    put('Song A')
    expect(screen.getByRole('radio', { name: 'Chorus' })).toBeChecked()
  })

  it('Panic silences what is played by hand', async () => {
    await open()
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    const { engine } = (window as unknown as { __levora: { engine: AudioEngine } }).__levora
    act(() => engine.panic())
    expect(sounding).toEqual([])
  })

  it('lets everything go when you leave the page', async () => {
    await open()
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' })
    act(() => { window.location.hash = '#/home'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    await waitFor(() => expect(sounding).toEqual([]))
  })

  it('Touch follows the foot half way, and sets how the piano responds', async () => {
    await open({ ...plain, touch: 'firm' })
    const lift = vi.spyOn(AudioEngine.prototype, 'setHandLift')
    const feel = vi.spyOn(AudioEngine.prototype, 'setHandTouch')
    await userEvent.click(screen.getByRole('button', { name: 'Touch' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Connect a keyboard' }))
    await screen.findByText('Stage Keyboard')
    send(0xb0, 64, 60)
    expect(screen.getByText('Half pedal')).toBeInTheDocument()
    expect(lift.mock.lastCall![0]).toBeCloseTo(0.49, 1)
    send(0xb0, 64, 127)
    expect(screen.getByRole('meter', { name: 'Sustain pedal' })).toHaveAttribute('aria-valuenow', '100')
    send(0x90, 60, 64)
    expect(vi.mocked(AudioEngine.prototype.playHand).mock.lastCall![2]).toBeCloseTo((64 / 127) ** 1.5)
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Ringing' }), { key: 'End' })
    await waitFor(() => expect(feel).toHaveBeenLastCalledWith(1, 0.5))
    await userEvent.click(screen.getByRole('radio', { name: 'Light' }))
    send(0x90, 62, 64)
    expect(vi.mocked(AudioEngine.prototype.playHand).mock.lastCall![2]).toBeGreaterThan(0.6)
  })
})
