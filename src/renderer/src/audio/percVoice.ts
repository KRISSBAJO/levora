/**
 * The hand drums, synthesized (no recorded samples yet): congas, bongos,
 * djembe, shekere and the talking drum. A struck skin is a sine whose pitch
 * drops as it settles, plus a burst of noise for the hand; the talking drum
 * glides its pitch as the player squeezes the strings.
 */
import type { PercSound } from '@shared/band/percussion'

export interface PercHitSpec {
  sound: PercSound
  velocity: number
  pitch?: number
  bend?: number
}

export interface PercVoiceHandle {
  gain: GainNode
  end: number
  stop(when: number): void
  onEnded(cb: () => void): void
}

interface Recipe {
  /** Skin tone, Hz (0 = none). */
  hz: number
  /** How far the pitch starts above where it settles (ratio). */
  drop: number
  decay: number
  /** Noise level and band, for slaps and shakers. */
  noise: number
  noiseHz: number
  noiseDecay: number
  level: number
  pan: number
}

const RECIPES: Record<PercSound, Recipe> = {
  congaOpen: { hz: 262, drop: 1.15, decay: 0.28, noise: 0.15, noiseHz: 1500, noiseDecay: 0.02, level: 0.5, pan: -0.35 },
  congaSlap: { hz: 330, drop: 1.1, decay: 0.07, noise: 0.7, noiseHz: 2200, noiseDecay: 0.05, level: 0.5, pan: -0.35 },
  congaMute: { hz: 250, drop: 1.05, decay: 0.04, noise: 0.25, noiseHz: 1200, noiseDecay: 0.015, level: 0.35, pan: -0.35 },
  tumba: { hz: 185, drop: 1.18, decay: 0.34, noise: 0.12, noiseHz: 1200, noiseDecay: 0.02, level: 0.55, pan: -0.5 },
  bongoHigh: { hz: 520, drop: 1.12, decay: 0.09, noise: 0.3, noiseHz: 3000, noiseDecay: 0.015, level: 0.4, pan: 0.4 },
  bongoLow: { hz: 370, drop: 1.12, decay: 0.12, noise: 0.25, noiseHz: 2500, noiseDecay: 0.015, level: 0.42, pan: 0.4 },
  shekere: { hz: 0, drop: 1, decay: 0, noise: 1, noiseHz: 6500, noiseDecay: 0.06, level: 0.28, pan: 0.5 },
  djembeBass: { hz: 78, drop: 1.4, decay: 0.3, noise: 0.08, noiseHz: 800, noiseDecay: 0.02, level: 0.8, pan: -0.15 },
  djembeTone: { hz: 300, drop: 1.12, decay: 0.16, noise: 0.18, noiseHz: 1800, noiseDecay: 0.02, level: 0.48, pan: -0.15 },
  djembeSlap: { hz: 420, drop: 1.08, decay: 0.06, noise: 0.85, noiseHz: 3200, noiseDecay: 0.05, level: 0.5, pan: -0.15 },
  talking: { hz: 0, drop: 1.05, decay: 0.32, noise: 0.12, noiseHz: 1800, noiseDecay: 0.015, level: 0.55, pan: 0.15 }
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>()
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseBuffers.get(ctx)
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate)
    const d = b.getChannelData(0)
    for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1
    noiseBuffers.set(ctx, b)
  }
  return b
}

export function playPercHit(ctx: BaseAudioContext, dest: AudioNode, hit: PercHitSpec, start: number): PercVoiceHandle {
  const r = RECIPES[hit.sound]
  const v = Math.max(0.05, Math.min(1, hit.velocity))
  const peak = r.level * v * v
  const out = ctx.createGain()
  out.gain.value = 1
  const panner = ctx.createStereoPanner()
  panner.pan.value = r.pan
  out.connect(panner).connect(dest)
  const sources: AudioScheduledSourceNode[] = []
  const nodes: AudioNode[] = [out, panner]
  let end = start + 0.05

  const hz = hit.sound === 'talking' ? 110 + 170 * (hit.pitch ?? 0.5) : r.hz
  if (hz > 0) {
    const osc = ctx.createOscillator()
    osc.type = hit.sound === 'talking' || hit.sound === 'djembeBass' ? 'sine' : 'triangle'
    osc.frequency.setValueAtTime(hz * r.drop, start)
    osc.frequency.exponentialRampToValueAtTime(hz, start + 0.03)
    if (hit.bend) osc.frequency.exponentialRampToValueAtTime(hz * Math.pow(2, hit.bend / 12), start + 0.03 + Math.min(0.25, r.decay * 0.8))
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, start)
    g.gain.linearRampToValueAtTime(peak, start + 0.002)
    g.gain.setTargetAtTime(0, start + 0.004, r.decay / 3)
    osc.connect(g).connect(out)
    osc.start(start)
    end = Math.max(end, start + r.decay * 1.6 + 0.02)
    sources.push(osc)
    nodes.push(g)
  }
  if (r.noise > 0) {
    const src = ctx.createBufferSource()
    src.buffer = noise(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = hit.sound === 'shekere' ? 'highpass' : 'bandpass'
    bp.frequency.value = r.noiseHz
    bp.Q.value = hit.sound === 'shekere' ? 0.7 : 1.2
    const g = ctx.createGain()
    const level = peak * r.noise
    g.gain.setValueAtTime(0, start)
    // A shekere's beads swish in rather than click.
    g.gain.linearRampToValueAtTime(level, start + (hit.sound === 'shekere' ? 0.012 : 0.001))
    g.gain.setTargetAtTime(0, start + (hit.sound === 'shekere' ? 0.015 : 0.002), r.noiseDecay / 3)
    src.connect(bp).connect(g).connect(out)
    src.start(start, Math.random() * 0.1)
    end = Math.max(end, start + r.noiseDecay * 1.6 + 0.02)
    sources.push(src)
    nodes.push(bp, g)
  }
  for (const s of sources) s.stop(end)
  let ended: (() => void) | null = null
  sources[0].onended = () => {
    for (const s of sources) s.disconnect()
    for (const n of nodes) n.disconnect()
    ended?.()
  }
  return {
    gain: out,
    end,
    stop(when) {
      try {
        for (const s of sources) s.stop(when)
      } catch {
        /* already stopped */
      }
    },
    onEnded(cb) {
      ended = cb
    }
  }
}
