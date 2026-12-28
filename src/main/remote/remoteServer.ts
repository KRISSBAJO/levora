import { createHash, randomBytes, randomInt } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Socket } from 'node:net'
import { networkInterfaces } from 'node:os'
import type { HardwareAction } from '@shared/hardware'
import {
  MAX_PAIRING_FAILURES,
  MAX_REMOTE_DEVICES,
  MESSAGE_SECONDS,
  PAIRING_SECONDS,
  cleanDeviceName,
  cleanMessage,
  isRemoteAction,
  parsePlay,
  type PlayMessage,
  type PlayState,
  type RemoteDevice,
  type RemoteRole,
  type RemoteState,
  type RemoteStatus,
  type TeamMessage
} from '@shared/remote'
import icon from './assets/icon.png?inline'
import { BAND_MANIFEST, bandPage } from './bandPage'
import { playPage } from './playPage'
import { PlaySocket } from './playSocket'
import { REMOTE_ICON, REMOTE_MANIFEST, remotePage } from './remotePage'

/** Paired phones, kept by the app (the database in production, memory in tests). */
export interface DeviceStore {
  list(): Omit<RemoteDevice, 'connected'>[]
  findByTokenHash(hash: string): Omit<RemoteDevice, 'connected'> | null
  add(device: { id: string; name: string; role: RemoteRole; plays: boolean; tokenHash: string }): void
  touch(id: string, at: string): void
  setRole(id: string, role: RemoteRole): void
  /** Lets a phone play the drums and keys. */
  letPlay(id: string): void
  remove(id: string): void
}

export interface RemoteServerOptions {
  store: DeviceStore
  /** A paired phone with control asked for a stage action. */
  onCommand(action: HardwareAction, device: { id: string; name: string }): void
  /** A phone is playing the drums or keys. */
  onPlay?(message: PlayMessage): void
  /** Devices, pairing or the running state changed. */
  onStatus(status: RemoteStatus): void
  /** Role for a newly paired phone. */
  newDeviceRole(): RemoteRole
  now?(): number
}

const MAX_BODY = 4096
const HEARTBEAT_MS = 15000
const COMMANDS_PER_SECOND = 10
/** Ten fingers rolling as fast as they can stay well under this. */
const TOUCHES_PER_SECOND = 200
const MAX_PLAYERS = 40

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

/** Adapters made by other programs (virtual machines, VPNs), which no phone can reach. */
const VIRTUAL = /vethernet|virtual|vmware|vbox|wsl|docker|tailscale|zerotier|hamachi|loopback|tap|tun|vpn/i
/** The same, told by the card's maker: VirtualBox, VMware, Hyper-V. Windows often names those just "Ethernet 3". */
const VIRTUAL_MAC = /^(0a:00:27|00:50:56|00:0c:29|00:15:5d)/i

/** IPv4 addresses on this computer that phones on the same network can reach, the likeliest first. */
export function lanAddresses(nets = networkInterfaces()): string[] {
  const out: { address: string; rank: number }[] = []
  for (const [name, list] of Object.entries(nets)) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      const virtual = VIRTUAL.test(name) || VIRTUAL_MAC.test(a.mac) || a.address.startsWith('169.254.')
      // Ending in .1 it is the head of its own network, rarely one the tablets are on.
      out.push({ address: a.address, rank: (virtual ? 2 : 0) + (a.address.endsWith('.1') ? 1 : 0) })
    }
  }
  return out.sort((a, b) => a.rank - b.rank).map((a) => a.address)
}

/** Why a player's line was closed: it is not paired, or was never let play. */
const UNKNOWN = 4401
const NOT_A_PLAYER = 4403

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

interface Client {
  deviceId: string
  res: ServerResponse
}

/**
 * Serves the phone remote on the local network: the page, pairing with a
 * short code shown on the desktop, live stage state (server-sent events) and
 * commands. Phones hold a random token; only its hash is stored.
 */
export class RemoteServer {
  private server: Server | null = null
  private port = 0
  private error: string | null = null
  private pairing: { code: string; expiresAt: number } | null = null
  private failures = 0
  private clients = new Set<Client>()
  /** Phones being played, with who each one is once it has said so. */
  private players = new Map<PlaySocket, string>()
  private playState: PlayState | null = null
  private state: RemoteState | null = null
  private stateJson = 'null'
  private message: TeamMessage | null = null
  private messageTimer: ReturnType<typeof setTimeout> | null = null
  private messages = 0
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private recent = new Map<string, number[]>()
  private readonly now: () => number

  constructor(private readonly opts: RemoteServerOptions) {
    this.now = opts.now ?? Date.now
  }

  /* ---------- lifecycle ---------- */

  async start(port: number, host = '0.0.0.0'): Promise<void> {
    if (this.server && this.port === port) return
    await this.stop()
    const server = createServer((req, res) => void this.handle(req, res))
    server.on('upgrade', (req, socket, head) => this.play(req, socket as Socket, head))
    this.server = server
    this.port = port
    await new Promise<void>((resolve) => {
      server.once('error', (err: NodeJS.ErrnoException) => {
        this.error =
          err.code === 'EADDRINUSE'
            ? `Port ${port} is already in use on this computer. Choose another port.`
            : `The phone remote could not start: ${err.message}`
        this.server = null
        resolve()
      })
      server.listen(port, host, () => {
        this.error = null
        resolve()
      })
    })
    if (this.server) {
      this.heartbeat = setInterval(() => this.broadcast(': keep-alive\n\n'), HEARTBEAT_MS)
    }
    this.emit()
  }

  async stop(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.heartbeat = null
    for (const c of this.clients) c.res.end()
    this.clients.clear()
    for (const p of [...this.players.keys()]) p.close(1001)
    this.pairing = null
    this.clearMessage()
    const server = this.server
    this.server = null
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()))
    this.emit()
  }

  /** The port actually listened on (useful with port 0 in tests). */
  get listeningPort(): number {
    const a = this.server?.address()
    return a && typeof a === 'object' ? a.port : 0
  }

  status(): RemoteStatus {
    const connected = new Set([...[...this.clients].map((c) => c.deviceId), ...this.players.values()])
    const port = this.listeningPort || this.port
    if (this.pairing && this.pairing.expiresAt <= this.now()) this.pairing = null
    return {
      supported: true,
      running: this.server !== null,
      port,
      urls: this.server ? lanAddresses().map((ip) => `http://${ip}:${port}`) : [],
      pairing: this.pairing,
      devices: this.opts.store.list().map((d) => ({ ...d, connected: connected.has(d.id) })),
      error: this.error,
      message: this.message
    }
  }

  private emit(): void {
    this.opts.onStatus(this.status())
  }

  /* ---------- pairing and devices ---------- */

  /** Shows a new six-digit code for PAIRING_SECONDS. Several phones can use it. */
  openPairing(): RemoteStatus {
    if (!this.server) throw new Error('Turn on the phone remote first.')
    this.pairing = { code: String(randomInt(0, 1_000_000)).padStart(6, '0'), expiresAt: this.now() + PAIRING_SECONDS * 1000 }
    this.failures = 0
    this.emit()
    return this.status()
  }

  closePairing(): void {
    this.pairing = null
    this.emit()
  }

  setRole(id: string, role: RemoteRole): void {
    this.opts.store.setRole(id, role)
    this.emit()
  }

  /** Forgets a phone and closes its live connection at once. */
  forget(id: string): void {
    this.opts.store.remove(id)
    for (const c of [...this.clients]) {
      if (c.deviceId === id) {
        c.res.write('event: revoked\ndata: {}\n\n')
        c.res.end()
        this.clients.delete(c)
      }
    }
    for (const [p, who] of [...this.players]) if (who === id) p.close(UNKNOWN)
    this.emit()
  }

  /* ---------- state ---------- */

  setState(state: RemoteState): void {
    const json = JSON.stringify(state)
    if (json === this.stateJson) return
    this.state = state
    this.stateJson = json
    this.broadcast(`event: state\ndata: ${json}\n\n`)
  }

  /* ---------- playing ---------- */

  setPlay(state: PlayState): void {
    this.playState = state
    for (const [p, who] of this.players) if (who) p.send(`s${JSON.stringify(state)}`)
  }

  private play(req: IncomingMessage, socket: Socket, head: Buffer): void {
    if (req.url !== '/api/play' || this.players.size >= MAX_PLAYERS) {
      socket.on('error', () => {})
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      return
    }
    let second = 0
    let touches = 0
    let ended = false
    const player = PlaySocket.accept(
      req,
      socket,
      head,
      (text, from) => {
        const who = this.players.get(from)
        if (!who) return this.join(text, from)
        // Sent straight back, so the phone can tell how long the way is.
        if (text.startsWith('t')) return from.send(text.slice(0, 24))
        const event = parsePlay(text)
        if (!event) return
        const t = Math.floor(this.now() / 1000)
        if (t !== second) {
          second = t
          touches = 0
        }
        // A flood is thinned, but a key let go is always heard.
        if (++touches > TOUCHES_PER_SECOND && event.kind !== 'off' && event.kind !== 'pedal') return
        this.opts.onPlay?.({ from: who, event })
      },
      () => {
        ended = true
        const who = player && this.players.get(player)
        if (player) this.players.delete(player)
        if (!who) return
        this.opts.onPlay?.({ from: who, event: { kind: 'gone' } })
        this.emit()
      }
    )
    if (player && !ended) this.players.set(player, '')
  }

  /** The first thing a phone says is who it is. */
  private join(text: string, from: PlaySocket): void {
    const device = text.startsWith('a ') ? this.opts.store.findByTokenHash(hashToken(text.slice(2))) : null
    if (!device) return from.close(UNKNOWN)
    if (!device.plays) return from.close(NOT_A_PLAYER)
    this.players.set(from, device.id)
    this.opts.store.touch(device.id, new Date(this.now()).toISOString())
    from.send(`s${JSON.stringify(this.playState)}`)
    this.emit()
  }

  /* ---------- messages ---------- */

  /** Shows a few words on every screen; empty text takes them away. */
  say(input: unknown, from = ''): void {
    const text = cleanMessage(input)
    this.clearMessage()
    if (text && this.server) {
      this.message = { id: ++this.messages, text, from, until: this.now() + MESSAGE_SECONDS * 1000, seen: [] }
      this.messageTimer = setTimeout(() => this.say(''), MESSAGE_SECONDS * 1000)
    }
    this.broadcast(this.messageEvent())
    this.emit()
  }

  private clearMessage(): void {
    if (this.messageTimer) clearTimeout(this.messageTimer)
    this.messageTimer = null
    this.message = null
  }

  /** Sent with the time it has left, because a tablet's clock may be wrong. */
  private messageEvent(): string {
    const m = this.message
    return `event: message\ndata: ${JSON.stringify(m && { id: m.id, text: m.text, from: m.from, left: m.until - this.now() })}\n\n`
  }

  private broadcast(chunk: string): void {
    for (const c of this.clients) c.res.write(chunk)
  }

  /* ---------- HTTP ---------- */

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? '/', 'http://remote')
      const route = `${req.method} ${url.pathname}`
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      switch (route) {
        case 'GET /':
        case 'GET /band':
          return this.send(res, 200, url.pathname === '/band' ? bandPage() : remotePage(), 'text/html; charset=utf-8', {
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src data:; manifest-src 'self'",
            'Cache-Control': 'no-store'
          })
        case 'GET /drums':
        case 'GET /keys': {
          // Older iPhones do not count the live line as part of 'self'.
          const host = /^[\w.:[\]-]+$/.test(req.headers.host ?? '') ? ` ws://${req.headers.host}` : ''
          return this.send(res, 200, playPage(), 'text/html; charset=utf-8', {
            'Content-Security-Policy': `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'${host}; img-src 'self' data:; font-src data:`,
            'Cache-Control': 'no-store'
          })
        }
        case 'GET /manifest.webmanifest':
          return this.send(res, 200, REMOTE_MANIFEST, 'application/manifest+json')
        case 'GET /band.webmanifest':
          return this.send(res, 200, BAND_MANIFEST, 'application/manifest+json')
        case 'GET /icon.png':
          return this.send(res, 200, Buffer.from(icon.slice(icon.indexOf(',') + 1), 'base64'), 'image/png')
        case 'GET /icon.svg':
          return this.send(res, 200, REMOTE_ICON, 'image/svg+xml')
        case 'POST /api/pair':
          return await this.pair(req, res)
        case 'GET /api/me': {
          const d = this.auth(req, url)
          return this.json(res, 200, { id: d.id, name: d.name, role: d.role })
        }
        case 'GET /api/state':
          this.auth(req, url)
          return this.send(res, 200, this.stateJson, 'application/json')
        case 'GET /api/events':
          return this.events(req, res, url)
        case 'POST /api/command':
          return await this.command(req, res, url)
        case 'POST /api/message': {
          const d = this.auth(req, url)
          const b = await this.body(req)
          if (d.role !== 'control') throw new HttpError(403, 'This screen can watch but not send. Change it on the Levora computer.')
          this.limit(d.id)
          this.say(b.text, d.name)
          return this.done(res)
        }
        case 'POST /api/seen': {
          const d = this.auth(req, url)
          const b = await this.body(req)
          const m = this.message
          if (m && m.id === b.id && !m.seen.includes(d.name)) {
            this.message = { ...m, seen: [...m.seen, d.name] }
            this.emit()
          }
          return this.done(res)
        }
        default:
          throw new HttpError(404, 'Not found.')
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500
      if (!res.headersSent) this.json(res, status, { error: err instanceof HttpError ? err.message : 'Something went wrong.' })
      else res.end()
    }
  }

  private send(res: ServerResponse, status: number, body: string | Buffer, type: string, headers: Record<string, string> = {}): void {
    res.writeHead(status, { 'Content-Type': type, ...headers })
    res.end(body)
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    this.send(res, status, JSON.stringify(body), 'application/json', { 'Cache-Control': 'no-store' })
  }

  private async body(req: IncomingMessage): Promise<Record<string, unknown>> {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpError(415, 'Send JSON.')
    let size = 0
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      size += (chunk as Buffer).length
      if (size > MAX_BODY) throw new HttpError(413, 'Too large.')
      chunks.push(chunk as Buffer)
    }
    try {
      const v = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
    } catch {
      /* falls through */
    }
    throw new HttpError(400, 'Bad request.')
  }

  /** The phone's token: Authorization header, or ?token= for EventSource (which cannot send headers). */
  private auth(req: IncomingMessage, url: URL): Omit<RemoteDevice, 'connected'> {
    const header = req.headers.authorization ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : (url.searchParams.get('token') ?? '')
    const device = token ? this.opts.store.findByTokenHash(hashToken(token)) : null
    if (!device) throw new HttpError(401, 'This phone is not paired. Pair it again from Levora.')
    return device
  }

  private async pair(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const b = await this.body(req)
    const p = this.pairing
    if (!p || p.expiresAt <= this.now()) {
      this.pairing = null
      throw new HttpError(403, 'Pairing is closed. On the Levora computer, press “Pair a phone” for a new code.')
    }
    if (String(b.code ?? '').trim() !== p.code) {
      this.failures++
      if (this.failures >= MAX_PAIRING_FAILURES) {
        this.pairing = null
        this.emit()
        throw new HttpError(403, 'Too many wrong codes. Pairing is closed; show a new code on the Levora computer.')
      }
      throw new HttpError(403, 'That code is not right. Check the code on the Levora computer.')
    }
    // A phone the band already uses starts to play as well, and stays what it was.
    if (b.play === true && req.headers.authorization) {
      const known = this.opts.store.findByTokenHash(hashToken(req.headers.authorization.replace(/^Bearer /, '')))
      if (known) {
        this.opts.store.letPlay(known.id)
        this.emit()
        return this.json(res, 200, { token: req.headers.authorization.replace(/^Bearer /, ''), device: { id: known.id, name: known.name, role: known.role } })
      }
    }
    if (this.opts.store.list().length >= MAX_REMOTE_DEVICES) {
      throw new HttpError(409, `Levora already has ${MAX_REMOTE_DEVICES} phones. Forget one on the computer first.`)
    }
    const token = randomBytes(32).toString('base64url')
    const device = {
      id: randomBytes(8).toString('hex'),
      name: cleanDeviceName(b.name),
      // A musician's screen reads the chart; only the operator can let it do more.
      role: b.screen === true || b.play === true ? ('view' as const) : this.opts.newDeviceRole(),
      plays: b.play === true,
      tokenHash: hashToken(token)
    }
    this.opts.store.add(device)
    this.emit()
    this.json(res, 200, { token, device: { id: device.id, name: device.name, role: device.role } })
  }

  private events(req: IncomingMessage, res: ServerResponse, url: URL): void {
    const device = this.auth(req, url)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    })
    res.write(`retry: 1500\nevent: hello\ndata: ${JSON.stringify({ name: device.name, role: device.role })}\n\n`)
    res.write(`event: state\ndata: ${this.stateJson}\n\n`)
    res.write(this.messageEvent())
    const client: Client = { deviceId: device.id, res }
    this.clients.add(client)
    this.opts.store.touch(device.id, new Date(this.now()).toISOString())
    this.emit()
    req.on('close', () => {
      this.clients.delete(client)
      this.emit()
    })
  }

  private async command(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const device = this.auth(req, url)
    const b = await this.body(req)
    if (device.role !== 'control') throw new HttpError(403, 'This phone can watch but not control. Change it on the Levora computer.')
    if (!isRemoteAction(b.action)) throw new HttpError(400, 'Unknown action.')
    this.limit(device.id, b.action === 'panic' || b.action === 'stop')
    this.opts.store.touch(device.id, new Date(this.now()).toISOString())
    this.opts.onCommand(b.action, { id: device.id, name: device.name })
    this.done(res)
  }

  /** A stuck button or a flood of taps must not swamp the stage. */
  private limit(id: string, always = false): void {
    const t = this.now()
    const times = (this.recent.get(id) ?? []).filter((x) => t - x < 1000)
    if (times.length >= COMMANDS_PER_SECOND && !always) throw new HttpError(429, 'Too many presses.')
    times.push(t)
    this.recent.set(id, times)
  }

  private done(res: ServerResponse): void {
    res.writeHead(204, { 'Cache-Control': 'no-store' })
    res.end()
  }

  /** For tests: the last state sent. */
  get currentState(): RemoteState | null {
    return this.state
  }
}
