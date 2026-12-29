import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LevoraBridge } from '@shared/types'
import { STORE } from '@shared/packs/store'
import { builtInKit } from '@shared/kit'
import { READY } from '@shared/band/handLibrary'

let bridge: LevoraBridge
/** A tenth of a second of 16-bit mono sound. */
function wav(): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(44 + 8820))
  const text = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); v.setUint32(4, 36 + 8820, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true)
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 44100, true); v.setUint32(28, 88200, true)
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, 8820, true)
  for (let i = 0; i < 4410; i++) v.setInt16(44 + i * 2, Math.sin(i / 9) * 9000, true)
  return v.buffer
}
const user = userEvent.setup()
/** A new computer each time: its own library, with nothing carried over. */
async function open(before?: (b: LevoraBridge) => Promise<unknown>) {
  document.body.innerHTML = ''
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.location.hash = '#/marketplace'
  vi.resetModules()
  const [{ App }, { SettingsProvider }, { PerformanceProvider }, b, rtl] = await Promise.all([
    import('../../src/renderer/src/App'), import('../../src/renderer/src/settings/SettingsContext'),
    import('../../src/renderer/src/audio/PerformanceContext'), import('../../src/renderer/src/bridge'), Promise.resolve({ render })
  ])
  bridge = b.bridge
  await before?.(bridge)
  rtl.render(<SettingsProvider bridge={bridge}><PerformanceProvider><App /></PerformanceProvider></SettingsProvider>)
  await screen.findByRole('heading', { name: 'Marketplace' })
}
const press = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
const lagos = STORE[0]

beforeEach(() => { vi.spyOn(Math, 'random').mockReturnValue(0.4) })
afterEach(() => { vi.restoreAllMocks() })

describe('Marketplace', () => {
  it('shows every pack, and finds them by mood and by what is inside', async () => {
    await open()
    for (const p of STORE) expect(screen.getByRole('button', { name: `Open ${p.name}` })).toBeInTheDocument()
    await press('African')
    expect(screen.getAllByRole('button', { name: /^Open (?!a pack)/ })).toHaveLength(STORE.filter((p) => p.mood === 'African').length)
    await press('All')
    await user.type(screen.getByRole('searchbox', { name: 'Search packs' }), 'owambe')
    expect(screen.getAllByRole('button', { name: /^Open (?!a pack)/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Open Lagos High Praise'])
    expect(document.body.textContent).not.toMatch(/\bBuy\b|\$|£|₦/)
  })

  it('adds a pack, puts it on stage, and takes it all away again', async () => {
    await open()
    const before = { kits: await bridge.listKits(), grooves: await bridge.listGrooves() }
    await press('Open Lagos High Praise')
    await press('Add, free')
    await screen.findByText('Added to your library.')
    expect((await bridge.listGrooves()).filter((g) => g.id.startsWith('pack:'))).toHaveLength(3)
    await press('Put on stage')
    await screen.findByText(/^On stage: the Lagos Bright kit/)
    expect((await bridge.getSettings()).activeKitId).toBe(lagos.kits[0].id)
    expect((await bridge.getSettings()).grooveSlots['4/4'].praise).toBe(lagos.grooves[0].id)
    await press('Remove')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await screen.findByText('Removed.')
    expect({ kits: await bridge.listKits(), grooves: await bridge.listGrooves() }).toEqual(before)
    expect(await bridge.listPacks()).toEqual([])
    expect((await bridge.getSettings()).activeKitId).toBe('')
    expect((await bridge.getSettings()).grooveSlots['4/4'].praise).toBe('builtin:4-4-praise')
  })

  it('keeps a kit that was changed when its pack goes', async () => {
    await open(async (b) => {
      await b.saveKit({ ...lagos.kits[0], name: 'Lagos, our way' })
      for (const g of lagos.grooves) await b.saveGroove(g)
      await b.savePack({ id: lagos.id, state: 'added', pack: lagos, brought: [], at: '' })
    })
    await press('Open Lagos High Praise')
    expect(await screen.findByText('Changed by you')).toBeInTheDocument()
    await press('Remove')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await screen.findByText(/still in your library/)
    expect((await bridge.listKits()).map((k) => k.name)).toContain('Lagos, our way')
    expect((await bridge.listGrooves()).some((g) => g.id.startsWith('pack:'))).toBe(false)
  })

  it('adds nothing at all when something goes wrong half way', async () => {
    await open()
    const before = [await bridge.listKits(), await bridge.listGrooves()]
    await press('Open Lagos High Praise')
    const real = bridge.saveGroove
    let n = 0
    vi.spyOn(bridge, 'saveGroove').mockImplementation(async (g) => { if (++n === 3) throw new Error('The disk is full.'); return real.call(bridge, g) })
    await press('Add, free')
    expect(await screen.findByRole('alert')).toHaveTextContent('The disk is full.')
    expect([await bridge.listKits(), await bridge.listGrooves()]).toEqual(before)
    expect(await bridge.listPacks()).toEqual([])
    expect(screen.getByRole('button', { name: 'Add, free' })).toBeEnabled()
  })

  it('makes a pack in one church that another church can open, hear and add', async () => {
    let file = ''
    const sound = wav()
    await open(async (b) => {
      const s = await b.importSample('Our kick', sound.slice(0))
      const kit = { ...builtInKit(), id: '', name: 'Grace Kit' }
      kit.instruments.kick.layers = [{ maxVelocity: 1, samples: [{ sampleId: s.id, name: 'Our kick' }] }]
      await b.saveKit(kit)
      await b.saveGroove({ ...lagos.grooves[1], id: '', name: 'Our groove' })
    })
    vi.spyOn(bridge, 'saveTextFile').mockImplementation(async ({ content, extension }) => { file = content; expect(extension).toBe('levorapack'); return { saved: true, path: 'x' } as never })
    await press('Make a pack')
    expect(await screen.findByRole('button', { name: 'Save the pack' })).toBeDisabled()
    await user.click(await screen.findByRole('checkbox', { name: 'Grace Kit' }))
    await user.click(screen.getByRole('checkbox', { name: 'Our groove' }))
    expect(screen.getByText(/Only share recordings you made/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Name'), 'Sunday at Grace')
    await user.type(screen.getByLabelText('Made by'), 'Grace Chapel')
    await press('Save the pack')
    await screen.findByText(/Saved. Send the file/)
    expect((await bridge.listPacks())[0].state).toBe('made')

    await open()
    vi.spyOn(bridge, 'openTextFile').mockResolvedValue({ name: 'Sunday.levorapack', text: file })
    await press('Open a pack')
    expect(await screen.findByRole('heading', { name: 'Sunday at Grace' })).toBeInTheDocument()
    expect(screen.getByText(/by Grace Chapel/)).toHaveTextContent('from a file')
    await press('Add, free')
    await screen.findByText('Added to your library.')
    expect((await bridge.listKits()).map((k) => k.name)).toContain('Grace Kit')
    const [sample] = await bridge.listSamples()
    expect(new Uint8Array(await bridge.readSample(sample.id))).toEqual(new Uint8Array(sound))
    await press('Remove')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await screen.findByText('Removed.')
    expect(await bridge.listSamples()).toEqual([])
  }, 20_000)

  it('carries a sound someone recorded to another church, and takes it away again', async () => {
    let file = ''
    const own = 'own:h-choir'
    await open(async () => {
      const { keepOwnSound } = await import('../../src/renderer/src/keys/ownSounds')
      await keepOwnSound({ id: own, name: 'Our choir', made: '2026-12-28', takes: [{ midi: 60, rate: 48000, data: [new Float32Array(4800).fill(0.2)] }] })
      const scene = structuredClone(READY[0].scene)
      scene.layers = scene.layers.map((l) => l && { ...l, sound: own as never })
      localStorage.setItem('levora.keysStudio', JSON.stringify({ mine: [{ id: 'my-1', name: 'Choir pad', scene }] }))
    })
    vi.spyOn(bridge, 'saveTextFile').mockImplementation(async ({ content }) => { file = content; return { saved: true, path: 'x' } as never })
    await press('Make a pack')
    await user.click(await screen.findByRole('checkbox', { name: 'Choir pad' }))
    expect(screen.getByText(/Only share recordings you made/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Name'), 'Choir')
    await press('Save the pack')
    await screen.findByText(/Saved. Send the file/)

    await open()
    const { getOwnSounds } = await import('../../src/renderer/src/keys/ownSounds')
    vi.spyOn(bridge, 'openTextFile').mockResolvedValue({ name: 'Choir.levorapack', text: file })
    await press('Open a pack')
    expect(await screen.findByText('Keys, with a recording of their own')).toBeInTheDocument()
    expect(getOwnSounds()).toHaveLength(0)
    await press('Add, free')
    await screen.findByText('Added to your library.')
    expect(getOwnSounds().map((s) => [s.id, s.name])).toEqual([[own, 'Our choir']])
    await press('Remove')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await screen.findByText('Removed.')
    expect(getOwnSounds()).toHaveLength(0)
  }, 20_000)

  it('says plainly when a file is not a pack', async () => {
    await open()
    vi.spyOn(bridge, 'openTextFile').mockResolvedValue({ name: 'x', text: 'nonsense' })
    await press('Open a pack')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('not a Levora pack'))
  })
})
