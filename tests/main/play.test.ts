import { connect as tcp } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parsePlay, type PlayMessage } from '@shared/remote'
import { LevoraDatabase } from '../../src/main/db/database'
import { DeviceRepository } from '../../src/main/remote/deviceRepository'
import { RemoteServer } from '../../src/main/remote/remoteServer'

describe('a touch from a phone', () => {
  it('is understood', () => {
    expect(parsePlay('n 60 127')).toEqual({ kind: 'on', midi: 60, velocity: 1 })
    expect(parsePlay('o 60')).toEqual({ kind: 'off', midi: 60 })
    expect(parsePlay('p 1')).toEqual({ kind: 'pedal', down: true })
    expect(parsePlay('h snare 127')).toEqual({ kind: 'hit', id: 'snare', velocity: 1 })
    expect(parsePlay('s 2')).toEqual({ kind: 'scene', at: 2 })
  })
  it('is dropped when it is anything else', () => {
    for (const bad of ['', 'n', 'n 60', 'n 60 0', 'n 60 128', 'n 5 90', 'n 1e2 90', 'n 60 90 1', 'h gong 90', 'h __proto__ 9', 'p 2', 's -1', 'x 1', '{"kind":"on"}']) expect(parsePlay(bad)).toBeNull()
  })
})

describe('playing over the network', () => {
  let dir: string, db: LevoraDatabase, store: DeviceRepository, server: RemoteServer, base: string
  let heard: PlayMessage[]
  const open: WebSocket[] = []
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'levora-play-'))
    db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
    store = new DeviceRepository(db)
    heard = []
    server = new RemoteServer({ store, newDeviceRole: () => 'control', onCommand: () => {}, onPlay: (m) => heard.push(m), onStatus: () => {} })
    await server.start(0, '127.0.0.1')
    base = `127.0.0.1:${server.listeningPort}`
  })
  afterEach(async () => {
    open.splice(0).forEach((w) => w.close())
    await server.stop()
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const pair = async (body: object, token?: string): Promise<{ token: string; device: { id: string; role: string } }> => {
    const code = server.openPairing().pairing!.code
    const r = await fetch(`http://${base}/api/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ code, name: 'iPad', ...body }) })
    return r.json() as never
  }
  /** Opens the live line and collects what comes back. */
  const line = async (token: string): Promise<{ ws: WebSocket; got: string[]; closed: () => number }> => {
    const ws = new WebSocket(`ws://${base}/api/play`)
    open.push(ws)
    const got: string[] = []
    let code = 0
    ws.onmessage = (e) => got.push(String(e.data))
    ws.onclose = (e) => { code = e.code }
    await new Promise((r) => { ws.onopen = r })
    ws.send(`a ${token}`)
    return { ws, got, closed: () => code }
  }

  it('serves the pads and the keyboard, allowed to talk only to this computer', async () => {
    for (const path of ['/drums', '/keys']) {
      const r = await fetch(`http://${base}${path}`)
      expect(r.status).toBe(200)
      expect(r.headers.get('content-security-policy')).toContain(`connect-src 'self' ws://${base};`)
      expect(await r.text()).toContain('data-id="snare"')
    }
  })

  it('hears every touch in order, echoes the clock, and lets go when the phone leaves', async () => {
    const { token, device } = await pair({ play: true })
    expect(device.role).toBe('view') // playing is not controlling the stage
    server.setPlay({ keys: null, kit: 'Studio', latency: 40 })
    const { ws, got } = await line(token)
    await vi.waitFor(() => expect(got[0]).toBe('s{"keys":null,"kit":"Studio","latency":40}'))
    expect(server.status().devices[0]).toMatchObject({ plays: true, connected: true })
    ws.send('t 123')
    ws.send('h kick 127'); ws.send('n 60 127'); ws.send('nonsense'); ws.send('o 60')
    await vi.waitFor(() => expect(heard).toHaveLength(3))
    expect(heard.map((m) => m.event.kind)).toEqual(['hit', 'on', 'off'])
    expect(heard[0].from).toBe(device.id)
    expect(got[1]).toBe('t 123')
    // A longer message than a short frame holds.
    server.setPlay({ keys: { name: 'x'.repeat(300), scenes: ['Verse'], at: 0 }, kit: 'Studio', latency: 40 })
    await vi.waitFor(() => expect(got[2]).toContain('x'.repeat(300)))
    ws.close()
    await vi.waitFor(() => expect(heard.at(-1)!.event).toEqual({ kind: 'gone' }))
    expect(server.status().devices[0].connected).toBe(false)
  })

  it('takes nothing from a stranger or from a screen that was only given the chart', async () => {
    const stranger = await line('made-up')
    await vi.waitFor(() => expect(stranger.closed()).toBe(4401))
    const { token, device } = await pair({ screen: true })
    const chart = await line(token)
    chart.ws.send('h kick 100')
    await vi.waitFor(() => expect(chart.closed()).toBe(4403))
    expect(heard).toEqual([])
    // Scanned in a studio, the same phone plays too, and is not listed twice.
    expect((await pair({ play: true }, token)).token).toBe(token)
    expect(server.status().devices).toHaveLength(1)
    const now = await line(token)
    now.ws.send('h kick 100')
    await vi.waitFor(() => expect(heard[0]).toMatchObject({ from: device.id }))
  })

  it('cannot be let in without the code, even by a phone it knows', async () => {
    const { token } = await pair({ screen: true })
    const r = await fetch(`http://${base}/api/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ code: 'wrong', play: true }) })
    expect(r.status).toBe(403)
    expect(server.status().devices[0].plays).toBe(false)
  })

  it('cuts a removed phone off at once and lets its notes go', async () => {
    const { token, device } = await pair({ play: true })
    const { ws, closed } = await line(token)
    ws.send('n 60 100')
    await vi.waitFor(() => expect(heard).toHaveLength(1))
    server.forget(device.id)
    expect(heard.at(-1)!.event.kind).toBe('gone')
    await vi.waitFor(() => expect(closed()).toBe(4401))
  })

  it('thins a flood but never loses a key being let go', async () => {
    const { token } = await pair({ play: true })
    const { ws } = await line(token)
    for (let i = 0; i < 1500; i++) ws.send('h shaker 50')
    ws.send('o 60')
    await vi.waitFor(() => expect(heard.at(-1)!.event.kind).toBe('off'), 4000)
    expect(heard.length).toBeLessThan(1000)
  })

  it('refuses another site, and frames it did not ask for', async () => {
    const raw = (lines: string, then?: Buffer): Promise<string> => new Promise((done) => {
      const s = tcp(server.listeningPort, '127.0.0.1')
      let text = ''
      s.on('data', (d) => { if (!text && then) s.write(then); text += d.toString('latin1') })
      s.on('close', () => done(text))
      s.on('error', () => {})
      s.write(lines)
    })
    const ask = (origin: string): string => `GET /api/play HTTP/1.1\r\nHost: ${base}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nOrigin: ${origin}\r\n\r\n`
    expect(await raw(ask('http://elsewhere.example'))).toMatch(/^HTTP\/1.1 400/)
    const good = await raw(ask(`http://${base}`), Buffer.from([0x81, 0xff, 0, 0, 0, 0, 0, 0, 0, 0]))
    expect(good).toContain('Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=')
    expect(server.status().running).toBe(true)
  })

  it('lets go of the notes when a phone falls silent', async () => {
    const { token } = await pair({ play: true })
    const { ws } = await line(token)
    ws.send('n 60 100')
    await vi.waitFor(() => expect(heard.at(-1)!.event.kind).toBe('gone'), 6000)
  }, 8000)
})
