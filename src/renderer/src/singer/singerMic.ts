/** The singer's own microphone, on its own audio device clock, stamped with the time the sound was made. */
import { EAR_RATE } from '@shared/ai/singer'
import worklet from './voice.worklet.js?url&no-inline'

/** What a microphone and its driver usually hold back when they do not say. */
const USUAL_LATENCY = 0.02
/** The two clocks drift a little: the quickest message of the last minutes counts, not of the last hours. */
const FORGET = 0.00001

/** Turns the microphone's clock into the app's: messages come late by chance, so the quickest one is right. */
export class ClockMatch {
  private offset = Infinity
  match(end: number, arrived: number): number {
    this.offset = Math.min(this.offset + FORGET, arrived - end)
    return end + this.offset
  }
}

const inWords = (err: unknown): string => {
  const e = err as DOMException
  if (e.name === 'NotAllowedError') return 'Levora was not allowed to use the microphone. Allow it in Windows Settings › Privacy › Microphone.'
  if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') return 'No microphone was found. Connect one, then try again.'
  return `Listening could not start: ${e.message}`
}

export class SingerMic {
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private token = 0

  constructor(private readonly hear: (block: Float32Array, end: number) => void, private readonly lost: (note: string) => void) {}

  /** True when it listens. A failure is told through `lost`. */
  async start(device: string): Promise<boolean> {
    this.stop()
    const token = ++this.token
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This system has no audio input.')
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: device ? { exact: device } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
      if (token !== this.token) {
        stream.getTracks().forEach((t) => t.stop())
        return false
      }
      this.stream = stream
      const track = stream.getAudioTracks()[0]
      track?.addEventListener('ended', () => {
        if (token !== this.token) return
        this.stop()
        this.lost('The microphone was disconnected. The band plays on.')
      })
      const held = (track?.getSettings?.() as { latency?: number } | undefined)?.latency || USUAL_LATENCY
      const ctx = (this.ctx = new AudioContext({ sampleRate: EAR_RATE, latencyHint: 'interactive' }))
      await ctx.audioWorklet.addModule(worklet)
      if (token !== this.token) return false
      const node = new AudioWorkletNode(ctx, 'voice', { numberOfOutputs: 0 })
      const clock = new ClockMatch()
      node.port.onmessage = ({ data }: MessageEvent<{ block: Float32Array; end: number }>) => {
        if (token === this.token) this.hear(data.block, clock.match(data.end, performance.now() / 1000) - held)
      }
      ctx.createMediaStreamSource(stream).connect(node)
      await ctx.resume()
      return token === this.token
    } catch (err) {
      if (token === this.token) {
        this.stop()
        this.lost(inWords(err))
      }
      return false
    }
  }
  stop(): void {
    this.token++
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close()
    this.ctx = this.stream = null
  }
}
