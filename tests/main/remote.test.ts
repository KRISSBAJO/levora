import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RemoteServer, hashToken, lanAddresses, type DeviceStore } from '../../src/main/remote/remoteServer'
import { DeviceRepository } from '../../src/main/remote/deviceRepository'
import { LevoraDatabase } from '../../src/main/db/database'
import { MAX_PAIRING_FAILURES, cleanDeviceName, sanitizeRemote, type RemoteDevice, type RemoteRole, type RemoteState, type RemoteStatus } from '@shared/remote'
import type { HardwareAction } from '@shared/hardware'

class MemoryStore implements DeviceStore {
  rows: Array<Omit<RemoteDevice, 'connected'> & { tokenHash: string }> = []
  list() {
    return this.rows.map(({ tokenHash: _t, ...d }) => d)
  }
  findByTokenHash(hash: string) {
    const r = this.rows.find((x) => x.tokenHash === hash)
    if (!r) return null
    const { tokenHash: _t, ...d } = r
    return d
  }
  add(d: { id: string; name: string; role: RemoteRole; plays: boolean; tokenHash: string }) {
    this.rows.push({ ...d, pairedAt: new Date().toISOString(), lastSeen: new Date().toISOString() })
  }
  touch() {}
  setRole(id: string, role: RemoteRole) {
    const r = this.rows.find((x) => x.id === id)
    if (r) r.role = role
  }
  letPlay(id: string) {
    const r = this.rows.find((x) => x.id === id)
    if (r) r.plays = true
  }
  remove(id: string) {
    this.rows = this.rows.filter((x) => x.id !== id)
  }
}

const STATE: RemoteState = {
  transport: 'playing', bpm: 72, timeSignature: '4/4', bar: 3, beat: 2, beatsPerBar: 4, section: 'Verse', sectionBar: 3, sectionBars: 8,
  feel: 'worship', intensity: 2, repeat: false, locked: false, metronome: false, next: 'Chorus in 6 bars', song: 'Way Maker',
  calls: ['verse', 'tag'], called: '', pad: false, songIndex: 2, songCount: 5, nextSong: 'Imela', service: 'Sunday',
  chart: { key: 'G', chord: 'G', live: false, bars: [['G']], sections: ['Verse'], index: 0, next: 'Chorus', counting: true, barsLeft: 6, beatsLeft: 23, nextBars: [] }
}

let server: RemoteServer
let store: MemoryStore
let commands: Array<{ action: HardwareAction; device: string }>
let statuses: RemoteStatus[]
let role: RemoteRole
let base: string

beforeEach(async () => {
  store = new MemoryStore()
  commands = []
  statuses = []
  role = 'control'
  server = new RemoteServer({
    store,
    newDeviceRole: () => role,
    onCommand: (action, d) => commands.push({ action, device: d.name }),
    onStatus: (s) => statuses.push(s)
  })
  await server.start(0, '127.0.0.1')
  base = `http://127.0.0.1:${server.listeningPort}`
})
afterEach(async () => {
  await server.stop()
})

const post = (path: string, body: unknown, token?: string) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body)
  })

async function pairPhone(name = 'Leader'): Promise<string> {
  const code = server.openPairing().pairing!.code
  const r = await post('/api/pair', { code, name })
  expect(r.status).toBe(200)
  return ((await r.json()) as { token: string }).token
}

/** Reads server-sent events until `count` events of `type` arrived. */
async function readEvents(res: Response, type: string, count: number): Promise<unknown[]> {
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  const out: unknown[] = []
  while (out.length < count) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i)
      buf = buf.slice(i + 2)
      const ev = /^event: (.+)$/m.exec(block)?.[1]
      const data = /^data: (.+)$/m.exec(block)?.[1]
      if (ev === type && data) out.push(JSON.parse(data))
    }
  }
  await reader.cancel()
  return out
}

describe('phone remote server', () => {
  it('serves the phone page with a strict content policy', async () => {
    const r = await fetch(base + '/')
    expect(r.status).toBe(200)
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'")
    const html = await r.text()
    expect(html).toContain('Levora Remote')
    expect(html).not.toMatch(/https?:\/\/(?!127)/) // nothing loaded from the internet
    expect((await fetch(base + '/manifest.webmanifest')).status).toBe(200)
    expect((await fetch(base + '/nope')).status).toBe(404)
  })

  it('pairs a phone with the code shown on the desktop; only a hash of its token is kept', async () => {
    expect((await post('/api/pair', { code: '123456' })).status).toBe(403) // pairing not open
    const token = await pairPhone('  Pastor <b>John</b>  ')
    expect(store.rows).toHaveLength(1)
    expect(store.rows[0].tokenHash).toBe(hashToken(token))
    expect(JSON.stringify(store.rows)).not.toContain(token)
    expect(store.rows[0].name).toBe('Pastor bJohn/b')
    const me = await fetch(base + '/api/me', { headers: { Authorization: `Bearer ${token}` } })
    expect(await me.json()).toMatchObject({ name: 'Pastor bJohn/b', role: 'control' })
    expect((await fetch(base + '/api/me')).status).toBe(401)
    expect((await fetch(base + '/api/me', { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401)
  })

  it('serves the band page, and a screen that joins from it can only watch', async () => {
    const page = await fetch(base + '/band')
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(await page.text()).toContain('Levora Band')
    const code = server.openPairing().pairing!.code
    const { token, device } = (await (await post('/api/pair', { code, name: 'Bass', screen: true })).json()) as { token: string; device: { role: string } }
    expect(device.role).toBe('view') // although new phones may control
    expect((await post('/api/command', { action: 'stop' }, token)).status).toBe(403)
    expect((await post('/api/message', { text: 'Hi' }, token)).status).toBe(403)
  })

  it('puts a message on every screen, says who has seen it, and takes it away', async () => {
    const token = await pairPhone('Leader')
    const events = await fetch(`${base}/api/events?token=${token}`)
    server.say('  Softer\n')
    expect(server.status().message).toMatchObject({ text: 'Softer', from: '', seen: [] })
    const id = server.status().message!.id
    expect((await post('/api/seen', { id }, token)).status).toBe(204)
    await post('/api/seen', { id }, token)
    expect(server.status().message!.seen).toEqual(['Leader'])
    expect((await post('/api/message', { text: 'x'.repeat(200) }, token)).status).toBe(204)
    expect(server.status().message).toMatchObject({ from: 'Leader', text: 'x'.repeat(60) })
    expect((await post('/api/seen', { id }, token)).status).toBe(204) // an old one no longer counts
    expect(server.status().message!.seen).toEqual([])
    server.say('')
    expect(await readEvents(events, 'message', 4)).toEqual([null, { id, text: 'Softer', from: '', left: expect.any(Number) }, { id: id + 1, text: 'x'.repeat(60), from: 'Leader', left: expect.any(Number) }, null])
    expect((await post('/api/message', { text: 'Hi' })).status).toBe(401)
  })

  it('offers the network a tablet can most likely reach first', () => {
    const v4 = (address: string, mac = '') => [{ address, family: 'IPv4' as const, internal: false, netmask: '', mac, cidr: null }]
    expect(lanAddresses({ 'Ethernet 3': v4('192.168.56.1', '0a:00:27:00:00:0c'), 'vEthernet (WSL)': v4('172.26.64.9'), Hotspot: v4('192.168.137.1'), 'Wi-Fi': v4('10.0.0.54') })).toEqual(['10.0.0.54', '192.168.137.1', '172.26.64.9', '192.168.56.1'])
  })

  it('closes pairing after too many wrong codes, and when the code expires', async () => {
    const code = server.openPairing().pairing!.code
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < MAX_PAIRING_FAILURES - 1; i++) expect((await post('/api/pair', { code: wrong })).status).toBe(403)
    const last = await post('/api/pair', { code: wrong })
    expect(((await last.json()) as { error: string }).error).toMatch(/Too many wrong codes/)
    expect((await post('/api/pair', { code })).status).toBe(403) // even the right code: pairing is closed
    expect(server.status().pairing).toBeNull()

    let now = 1_000_000
    const timed = new RemoteServer({ store, newDeviceRole: () => 'control', onCommand: () => {}, onStatus: () => {}, now: () => now })
    await timed.start(0, '127.0.0.1')
    const c = timed.openPairing().pairing!.code
    now += 301_000
    const r = await fetch(`http://127.0.0.1:${timed.listeningPort}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: c })
    })
    expect(r.status).toBe(403)
    await timed.stop()
  })

  it('runs commands from phones that may control, refuses the rest', async () => {
    const token = await pairPhone('Leader')
    expect((await post('/api/command', { action: 'fill' }, token)).status).toBe(204)
    expect((await post('/api/command', { action: 'self-destruct' }, token)).status).toBe(400)
    expect((await post('/api/command', { action: 'fill' })).status).toBe(401)
    const text = await fetch(base + '/api/command', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: 'action=fill' })
    expect(text.status).toBe(415) // only JSON (blocks simple cross-site form posts)
    expect(commands).toEqual([{ action: 'fill', device: 'Leader' }])

    role = 'view'
    const viewer = await pairPhone('Bass')
    const refused = await post('/api/command', { action: 'stop' }, viewer)
    expect(refused.status).toBe(403)
    server.setRole(store.rows[1].id, 'control')
    expect((await post('/api/command', { action: 'stop' }, viewer)).status).toBe(204)
  })

  it('limits a flood of presses, but never Stop or Panic', async () => {
    const token = await pairPhone()
    const codes = []
    for (let i = 0; i < 12; i++) codes.push((await post('/api/command', { action: 'tap' }, token)).status)
    expect(codes.filter((c) => c === 429)).toHaveLength(2)
    expect((await post('/api/command', { action: 'panic' }, token)).status).toBe(204)
    expect((await post('/api/command', { action: 'stop' }, token)).status).toBe(204)
  })

  it('streams the stage to phones and shows who is connected', async () => {
    const token = await pairPhone('Leader')
    server.setState(STATE)
    const res = await fetch(`${base}/api/events?token=${encodeURIComponent(token)}`)
    expect(res.headers.get('content-type')).toBe('text/event-stream')
    const pending = readEvents(res, 'state', 2)
    await new Promise((r) => setTimeout(r, 50))
    expect(server.status().devices[0].connected).toBe(true)
    server.setState({ ...STATE, beat: 3 })
    const states = (await pending) as RemoteState[]
    expect(states.map((s) => s.beat)).toEqual([2, 3])
    expect((await fetch(`${base}/api/events?token=nope`)).status).toBe(401)
  })

  it('forgetting a phone cuts it off at once', async () => {
    const token = await pairPhone('Old phone')
    const res = await fetch(`${base}/api/events?token=${encodeURIComponent(token)}`)
    const revoked = readEvents(res, 'revoked', 1)
    await new Promise((r) => setTimeout(r, 50))
    server.forget(store.rows[0].id)
    expect(await revoked).toHaveLength(1)
    expect((await post('/api/command', { action: 'play' }, token)).status).toBe(401)
    expect(statuses.at(-1)!.devices).toEqual([])
  })

  it('reports a busy port in words, then starts on another', async () => {
    const other = new RemoteServer({ store, newDeviceRole: () => 'control', onCommand: () => {}, onStatus: () => {} })
    await other.start(server.listeningPort, '127.0.0.1')
    expect(other.status()).toMatchObject({ running: false })
    expect(other.status().error).toMatch(/already in use/)
    await other.start(0, '127.0.0.1')
    expect(other.status()).toMatchObject({ running: true, error: null })
    await other.stop()
  })
})

describe('paired phones in the database', () => {
  let dir: string
  let db: LevoraDatabase
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'levora-remote-'))
    db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
  })
  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('keeps phones across a restart and changes their role', async () => {
    const repo = new DeviceRepository(db)
    repo.add({ id: 'a', name: 'Leader', plays: false, role: 'control', tokenHash: hashToken('secret') })
    repo.setRole('a', 'view')
    expect(() => repo.setRole('a', 'admin' as RemoteRole)).toThrow()
    db.close()
    db = (await LevoraDatabase.open(join(dir, 'levora.db'))).db
    const again = new DeviceRepository(db)
    expect(again.findByTokenHash(hashToken('secret'))).toMatchObject({ id: 'a', name: 'Leader', role: 'view' })
    again.remove('a')
    expect(again.list()).toEqual([])
  })
})

describe('remote settings', () => {
  it('is off by default and keeps ports in range', () => {
    expect(sanitizeRemote(undefined)).toEqual({ enabled: false, port: 7710, newDeviceRole: 'control' })
    expect(sanitizeRemote({ enabled: true, port: 80, newDeviceRole: 'admin' })).toEqual({ enabled: true, port: 7710, newDeviceRole: 'control' })
    expect(cleanDeviceName('')).toBe('Phone')
    expect(cleanDeviceName('x'.repeat(99))).toHaveLength(40)
  })
})
