/** Plays Levora's own instruments (see signatureRender.ts) on the audio clock. */
import { isSustained, type SignatureVoice } from '@shared/band/signature'
import type { KeysVoiceHandle } from './keysVoice'
import { LOOP, RATE } from './signatureRender'

export interface SignatureNoteSpec {
  voice: SignatureVoice
  midi: number
  /** Seconds. */
  duration: number
  velocity: number
}
export type SignatureBank = Partial<Record<SignatureVoice, { midi: number; buffer: AudioBuffer }[]>>

/** Fills the bank from a worker. A note asked for before it is ready is left out, never waited for. */
export function loadSignature(bank: SignatureBank, onReady: () => void): void {
  if (typeof Worker === 'undefined' || typeof AudioBuffer === 'undefined') return
  try {
    const worker = new Worker(new URL('./signature.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<'done' | { voice: SignatureVoice; pitch: number; data: Float32Array<ArrayBuffer> }>) => {
      if (data === 'done') return onReady()
      const buffer = new AudioBuffer({ length: data.data.length, sampleRate: RATE })
      buffer.copyToChannel(data.data, 0)
      ;(bank[data.voice] ??= []).push({ midi: data.pitch, buffer })
    }
    worker.onerror = () => worker.terminate()
  } catch { /* The rest of the band plays without them. */ }
}

const LEVEL: Record<SignatureVoice, number> = {
  logDrum: 0.45, balafon: 0.38, kalimba: 0.35, kora: 0.38, choirAh: 0.2, choirOoh: 0.21, glass: 0.1,
  clap: 0.5, stomp: 0.72, uduLow: 0.5, uduTap: 0.2, rise: 0.2, boom: 0.6
}
const PAN: Partial<Record<SignatureVoice, number>> = { balafon: 0.38, kalimba: -0.3, kora: -0.36, uduLow: 0.12, uduTap: 0.25 }
const takes = new Map<SignatureVoice, number>()

export function playSignatureNote(ctx: BaseAudioContext, dest: AudioNode, n: SignatureNoteSpec, start: number, bank: SignatureBank): KeysVoiceHandle | null {
  const notes = bank[n.voice]
  if (!notes?.length) return null
  const turn = takes.get(n.voice) ?? 0
  takes.set(n.voice, turn + 1)
  const take = n.midi ? notes.reduce((a, b) => (Math.abs(b.midi - n.midi) < Math.abs(a.midi - n.midi) ? b : a)) : notes[turn % notes.length]
  const rate = n.midi ? 2 ** ((n.midi - take.midi) / 12) : 1
  const held = isSustained(n.voice)
  const v = Math.max(0.02, Math.min(1, n.velocity))
  const peak = LEVEL[n.voice] * v ** 1.4
  const gain = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  // Played softly, everything is a little darker.
  filter.frequency.value = n.midi ? 2200 + 9500 * v * v : 14000
  filter.connect(gain).connect(dest)
  const nodes: AudioNode[] = [gain, filter]
  const sources: AudioBufferSourceNode[] = []
  const add = (pan: number, offset: number, at: number): void => {
    const src = ctx.createBufferSource()
    src.buffer = take.buffer
    src.playbackRate.value = rate
    src.loop = held
    const panner = ctx.createStereoPanner()
    panner.pan.value = pan
    src.connect(panner).connect(filter)
    src.start(at, offset)
    sources.push(src)
    nodes.push(panner)
  }
  const natural = take.buffer.duration / rate
  let releaseAt = start + n.duration
  let end: number
  if (held) {
    // Two halves of the choir, sung apart: wide, with no delay to blur the words over it.
    add(-0.62, (turn * 0.37) % LOOP, start)
    add(0.62, (turn * 0.37 + LOOP / 2) % LOOP, start)
    const attack = n.duration < 0.8 ? 0.035 : 0.22
    const release = n.duration < 0.8 ? 0.16 : 0.55
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(peak, start + attack)
    releaseAt = Math.max(releaseAt, start + attack)
    gain.gain.setTargetAtTime(0, releaseAt, release / 4)
    end = releaseAt + release * 1.6
  } else if (n.voice === 'rise') {
    // Whatever the tempo, the swell peaks exactly where the bar ends.
    const wait = Math.max(0, n.duration - natural)
    add(0, Math.max(0, natural - n.duration), start + wait)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(peak, start + wait + 0.15)
    end = releaseAt
  } else {
    add(PAN[n.voice] ?? 0, 0, start)
    gain.gain.setValueAtTime(peak, start)
    // Strings and tines ring on past the key, as they would; the log drum is damped to stay out of the kick's way.
    end = start + (n.voice === 'logDrum' ? Math.min(natural, n.duration + 0.12) : natural)
    if (n.voice === 'logDrum') gain.gain.setTargetAtTime(0, start + n.duration, 0.03)
  }
  for (const s of sources) s.stop(end)
  let ended: (() => void) | null = null
  sources[0].onended = () => {
    for (const s of sources) s.disconnect()
    for (const node of nodes) node.disconnect()
    ended?.()
  }
  return {
    gain,
    get end() { return end },
    set end(t) { end = t },
    get releaseAt() { return releaseAt },
    set releaseAt(t) { releaseAt = t },
    stop(when) {
      try { for (const s of sources) s.stop(when) } catch { /* already stopped */ }
    },
    onEnded(cb) { ended = cb },
    extend(until) {
      if (!held || until <= releaseAt) return
      gain.gain.cancelScheduledValues(releaseAt)
      gain.gain.setValueAtTime(peak, releaseAt)
      gain.gain.setTargetAtTime(0, until, 0.14)
      releaseAt = until
      end = until + 0.9
      for (const s of sources) s.stop(end)
    }
  }
}
