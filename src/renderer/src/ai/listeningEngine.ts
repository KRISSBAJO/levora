/**
 * Live input for the AI drummer: a microphone or a keyboard's line output,
 * through its own audio context so it can never disturb playback. The input
 * is analysed only, never sent to the speakers (no feedback).
 */
import { ListeningAnalyzer, type ListenEvent, type ListenSnapshot } from '@shared/ai/listen'
import { ChordFollower, chromaFromSpectrum, type HeardChord, type KeyEstimate } from '@shared/band/coordination'
import type { InputChannel } from '@shared/ai/settings'
import { createTickSource, type TickSource } from '../audio/timer'

export interface InputDevice {
  id: string
  label: string
}

export type ListenStatus =
  | { state: 'off' }
  | { state: 'starting' }
  | { state: 'listening'; label: string }
  | { state: 'error'; message: string }

export async function listInputs(): Promise<InputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const all = await navigator.mediaDevices.enumerateDevices()
  return all
    .filter((d) => d.kind === 'audioinput')
    .map((d, i) => ({ id: d.deviceId, label: d.label || (d.deviceId === 'default' ? 'Default input' : `Input ${i + 1}`) }))
}

export class ListeningEngine {
  readonly analyzer = new ListeningAnalyzer()
  private ctx: AudioContext | null = null
  private stream: MediaStream | null = null
  private analyser: AnalyserNode | null = null
  private ticks: TickSource | null = null
  private time: Float32Array<ArrayBuffer> | null = null
  private freq: Float32Array<ArrayBuffer> | null = null
  private mags: Float32Array | null = null
  private status: ListenStatus = { state: 'off' }
  private snap: ListenSnapshot = this.analyzer.snapshot()
  private listeners = new Set<() => void>()
  private eventListeners = new Set<(e: ListenEvent) => void>()
  private lastEmit = 0
  private token = 0
  /** Chords and key heard on the input, for a band that follows a live player (Phase 11E). */
  readonly chords = new ChordFollower()
  private chordListeners = new Set<(c: HeardChord) => void>()

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getStatus = (): ListenStatus => this.status
  getSnapshot = (): ListenSnapshot => this.snap
  onEvent(l: (e: ListenEvent) => void): () => void {
    this.eventListeners.add(l)
    return () => this.eventListeners.delete(l)
  }
  /** Called when the input settles on a new chord. */
  onChord(l: (c: HeardChord) => void): () => void {
    this.chordListeners.add(l)
    return () => this.chordListeners.delete(l)
  }
  getHeard = (): { chord: HeardChord | null; key: KeyEstimate | null } => ({ chord: this.chords.current, key: this.chords.key() })

  private emit(): void {
    for (const l of this.listeners) l()
  }

  async start(deviceId: string, channel: InputChannel): Promise<void> {
    await this.stop()
    const token = ++this.token
    this.status = { state: 'starting' }
    this.emit()
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This system has no audio input.')
      // Raw signal: echo cancellation, noise suppression and auto gain would hide the dynamics.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: channel === 'mix' ? undefined : { ideal: 2 }
        }
      })
      if (token !== this.token) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const ctx = new AudioContext({ latencyHint: 'interactive' })
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 2048
      analyser.smoothingTimeConstant = 0
      if (channel === 'mix') src.connect(analyser)
      else {
        const split = ctx.createChannelSplitter(2)
        src.connect(split)
        split.connect(analyser, channel === 'left' ? 0 : 1)
      }
      this.ctx = ctx
      this.stream = stream
      this.analyser = analyser
      this.time = new Float32Array(analyser.fftSize)
      this.freq = new Float32Array(analyser.frequencyBinCount)
      this.mags = new Float32Array(analyser.frequencyBinCount)
      this.analyzer.reset()
      this.chords.reset()
      const label = stream.getAudioTracks()[0]?.label || 'Input'
      this.status = { state: 'listening', label }
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        this.status = { state: 'error', message: `${label} was disconnected.` }
        void this.stop(true)
      })
      this.ticks = createTickSource(20)
      this.ticks.start(() => this.poll())
      this.emit()
    } catch (err) {
      const e = err as DOMException
      const message =
        e.name === 'NotAllowedError'
          ? 'Levora was not allowed to use the microphone. Allow it in Windows Settings › Privacy › Microphone.'
          : e.name === 'NotFoundError' || e.name === 'OverconstrainedError'
            ? 'That input is not connected. Choose another.'
            : `Listening could not start: ${e.message}`
      this.status = { state: 'error', message }
      this.emit()
    }
  }

  private poll(): void {
    const a = this.analyser
    if (!a || !this.time || !this.freq || !this.mags) return
    a.getFloatTimeDomainData(this.time)
    let sum = 0
    for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i]
    a.getFloatFrequencyData(this.freq)
    for (let i = 0; i < this.freq.length; i++) this.mags[i] = Number.isFinite(this.freq[i]) ? 10 ** (this.freq[i] / 20) : 0
    const events = this.analyzer.process({ time: performance.now() / 1000, rms: Math.sqrt(sum / this.time.length), spectrum: this.mags })
    for (const e of events) for (const l of this.eventListeners) l(e)
    const sampleRate = this.ctx?.sampleRate ?? 48000
    const changed = this.chords.process(chromaFromSpectrum(this.mags, sampleRate), performance.now() / 1000, this.analyzer.snapshot().active)
    if (changed) for (const l of this.chordListeners) l(changed)
    // The screen needs ~15 updates a second, not 50.
    const now = performance.now()
    if (now - this.lastEmit > 66 || events.length || changed) {
      this.lastEmit = now
      this.snap = this.analyzer.snapshot()
      this.emit()
    }
  }

  async stop(keepStatus = false): Promise<void> {
    this.token++
    this.ticks?.stop()
    this.ticks?.close?.()
    this.ticks = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.analyser = null
    const ctx = this.ctx
    this.ctx = null
    if (ctx) await ctx.close().catch(() => undefined)
    if (!keepStatus) this.status = { state: 'off' }
    this.snap = this.analyzer.snapshot()
    this.emit()
  }
}
