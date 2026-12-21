import { createHash, randomBytes, randomInt } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import type { HardwareAction } from '@shared/hardware'
import {
  MAX_PAIRING_FAILURES,
  MAX_REMOTE_DEVICES,
  PAIRING_SECONDS,
  cleanDeviceName,
  isRemoteAction,
  type RemoteDevice,
  type RemoteRole,
  type RemoteState,
  type RemoteStatus
} from '@shared/remote'
import { REMOTE_ICON, REMOTE_MANIFEST, remotePage } from './remotePage'

/** Paired phones, kept by the app (the database in production, memory in tests). */
export interface DeviceStore {
  list(): Omit<RemoteDevice, 'connected'>[]
  findByTokenHash(hash: string): Omit<RemoteDevice, 'connected'> | null
  add(device: { id: string; name: string; role: RemoteRole; tokenHash: string }): void
  touch(id: string, at: string): void
  setRole(id: string, role: RemoteRole): void
  remove(id: string): void
}

export interface RemoteServerOptions {
  store: DeviceStore
  /** A paired phone with control asked for a stage action. */
  onCommand(action: HardwareAction, device: { id: string; name: string }): void
  /** Devices, pairing or the running state changed. */
  onStatus(status: RemoteStatus): void
  /** Role for a newly paired phone. */
  newDeviceRole(): RemoteRole
  now?(): number
}

const MAX_BODY = 4096
const HEARTBEAT_MS = 15000
const COMMANDS_PER_SECOND = 10

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

/** IPv4 addresses on this computer that phones on the same network can reach. */
export function lanAddresses(): string[] {
  const out: string[] = []
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) out.push(a.address)
  }
  return out
}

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
  private state: RemoteState | null = null
  private stateJson = 'null'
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
    this.pairing = null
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
    const connected = new Set([...this.clients].map((c) => c.deviceId))
    const port = this.listeningPort || this.port
    if (this.pairing && this.pairing.expiresAt <= this.now()) this.pairing = null
    return {
      supported: true,
      running: this.server !== null,
      port,
      urls: this.server ? lanAddresses().map((ip) => `http://${ip}:${port}`) : [],
      pairing: this.pairing,
      devices: this.opts.store.list().map((d) => ({ ...d, connected: connected.has(d.id) })),
      error: this.error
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
          return this.send(res, 200, remotePage(), 'text/html; charset=utf-8', {
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; manifest-src 'self'",
            'Cache-Control': 'no-store'
          })
        case 'GET /manifest.webmanifest':
          return this.send(res, 200, REMOTE_MANIFEST, 'application/manifest+json')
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
        default:
          throw new HttpError(404, 'Not found.')
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500
      if (!res.headersSent) this.json(res, status, { error: err instanceof HttpError ? err.message : 'Something went wrong.' })
      else res.end()
    }
  }

  private send(res: ServerResponse, status: number, body: string, type: string, headers: Record<string, string> = {}): void {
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
    if (this.opts.store.list().length >= MAX_REMOTE_DEVICES) {
      throw new HttpError(409, `Levora already has ${MAX_REMOTE_DEVICES} phones. Forget one on the computer first.`)
    }
    const token = randomBytes(32).toString('base64url')
    const device = {
      id: randomBytes(8).toString('hex'),
      name: cleanDeviceName(b.name),
      role: this.opts.newDeviceRole(),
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
    // A stuck button or a flood of taps must not swamp the stage.
    const t = this.now()
    const times = (this.recent.get(device.id) ?? []).filter((x) => t - x < 1000)
    if (times.length >= COMMANDS_PER_SECOND && b.action !== 'panic' && b.action !== 'stop') throw new HttpError(429, 'Too many presses.')
    times.push(t)
    this.recent.set(device.id, times)
    this.opts.store.touch(device.id, new Date(t).toISOString())
    this.opts.onCommand(b.action, { id: device.id, name: device.name })
    res.writeHead(204, { 'Cache-Control': 'no-store' })
    res.end()
  }

  /** For tests: the last state sent. */
  get currentState(): RemoteState | null {
    return this.state
  }
}
