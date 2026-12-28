import { createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Socket } from 'node:net'

/** Nothing a phone sends while playing is longer than this. */
const MAX_FRAME = 1024
/** Phones speak every half second. One that falls silent has gone, and its notes must not hang. */
const SILENCE_MS = 4000

/**
 * The live line from one phone that is being played: a WebSocket, because a
 * web request for every touch would be too slow. Short text messages only.
 */
export class PlaySocket {
  private waiting: Buffer = Buffer.alloc(0)
  private over = false
  private readonly silence: ReturnType<typeof setTimeout>

  /** Answers the phone's request, or returns null when it is not one we take. */
  static accept(req: IncomingMessage, socket: Socket, head: Buffer, onText: (text: string, from: PlaySocket) => void, onClose: () => void): PlaySocket | null {
    socket.on('error', () => socket.destroy())
    const key = req.headers['sec-websocket-key']
    const origin = req.headers.origin
    let ours = true
    try {
      // Only our own page may open the line, not another site the phone has open.
      ours = !origin || new URL(origin).host === req.headers.host
    } catch {
      ours = false
    }
    if (!ours || typeof key !== 'string' || req.headers['sec-websocket-version'] !== '13' || req.headers.upgrade?.toLowerCase() !== 'websocket') {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
      return null
    }
    const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
    return new PlaySocket(socket, head, onText, onClose)
  }

  private constructor(
    private readonly socket: Socket,
    head: Buffer,
    private readonly onText: (text: string, from: PlaySocket) => void,
    private readonly onClose: () => void
  ) {
    // Every touch leaves at once instead of waiting to be sent with the next.
    socket.setNoDelay(true)
    socket.setTimeout(0)
    this.silence = setTimeout(() => this.finish(), SILENCE_MS)
    socket.on('data', (d: Buffer) => this.read(d))
    socket.on('close', () => this.finish())
    // After the caller has this object, so nothing arrives before it is ready.
    if (head.length) setImmediate(() => this.read(head))
  }

  private read(data: Buffer): void {
    if (this.over) return
    this.silence.refresh()
    this.waiting = this.waiting.length ? Buffer.concat([this.waiting, data]) : data
    while (!this.over && this.waiting.length >= 2) {
      const b = this.waiting
      const kind = b[0] & 0x0f
      let length = b[1] & 0x7f
      let at = 2
      if (length === 126) {
        if (b.length < 4) return
        length = b.readUInt16BE(2)
        at = 4
      }
      // Whole, masked, short: the only kind our page sends.
      if (!(b[0] & 0x80) || !(b[1] & 0x80) || length > MAX_FRAME) return this.close(1002)
      if (b.length < at + 4 + length) return
      const mask = b.subarray(at, at + 4)
      const body = Buffer.from(b.subarray(at + 4, at + 4 + length))
      for (let i = 0; i < length; i++) body[i] ^= mask[i & 3]
      this.waiting = b.subarray(at + 4 + length)
      if (kind === 1) this.onText(body.toString('utf8'), this)
      else if (kind === 8) this.close(1000)
      else if (kind === 9) this.frame(10, body)
      else if (kind !== 10) this.close(1003)
    }
  }

  private frame(kind: number, body: Buffer): void {
    if (this.over || !this.socket.writable) return
    const long = body.length > 125
    const head = Buffer.alloc(long ? 4 : 2)
    head[0] = 0x80 | kind
    head[1] = long ? 126 : body.length
    if (long) head.writeUInt16BE(body.length, 2)
    this.socket.write(Buffer.concat([head, body]))
  }

  send(text: string): void {
    this.frame(1, Buffer.from(text, 'utf8'))
  }

  close(code: number): void {
    const body = Buffer.alloc(2)
    body.writeUInt16BE(code)
    this.frame(8, body)
    this.socket.end()
    this.finish()
  }

  private finish(): void {
    if (this.over) return
    this.over = true
    clearTimeout(this.silence)
    // A moment for the goodbye to leave; then it is gone whatever the phone does.
    setTimeout(() => this.socket.destroy(), 200).unref()
    this.onClose()
  }
}
