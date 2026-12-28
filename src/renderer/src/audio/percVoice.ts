/**
 * Recorded Nigerian talking drum plus synthesized percussion: congas, bongos,
 * djembe, shekere and the talking drum. A struck skin is a sine whose pitch
 * drops as it settles, plus a burst of noise for the hand; the talking drum
 * glides its pitch as the player squeezes the strings.
 */
import type { StudioBank } from './studioBank'
import {drumIndex,layerFor} from './studioBank'
const takes=new WeakMap<BaseAudioContext,Map<string,number>>()
import type { PercSound } from '@shared/band/percussion'
import { ajayiHits } from './ajayiHits'

const recorded = new WeakMap<BaseAudioContext, AudioBuffer[]>()
export function prepareTalkingDrum(ctx: BaseAudioContext): AudioBuffer[] {
  const existing = recorded.get(ctx)
  if (existing) return existing
  const bank = ajayiHits.map(encoded => {
    const bytes = atob(encoded)
    const buffer = ctx.createBuffer(1, bytes.length / 2, 24000)
    const data = buffer.getChannelData(0)
    for (let i=0; i<data.length; i++) {
      const raw = bytes.charCodeAt(2*i) | (bytes.charCodeAt(2*i+1)<<8)
      data[i] = (raw >= 32768 ? raw - 65536 : raw) / 32768
    }
    return buffer
  })
  recorded.set(ctx,bank)
  return bank
}

export interface PercHitSpec {
  synthetic?: boolean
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
  dundun: {hz:96,drop:1.09,decay:.42,noise:.17,noiseHz:1050,noiseDecay:.024,level:.59,pan:-.23},
  bataLow: {hz:142,drop:1.32,decay:.21,noise:.23,noiseHz:860,noiseDecay:.029,level:.48,pan:.27},
  bataSlap: {hz:364,drop:1.13,decay:.084,noise:.7,noiseHz:2600,noiseDecay:.034,level:.39,pan:.27},
  agogoHigh: {hz:872,drop:1.004,decay:.23,noise:.18,noiseHz:4300,noiseDecay:.009,level:.25,pan:-.43},
  agogoLow: {hz:614,drop:1.006,decay:.27,noise:.2,noiseHz:3500,noiseDecay:.01,level:.26,pan:-.43},
  ogeneOpen: {hz:396,drop:1.016,decay:.48,noise:.35,noiseHz:2500,noiseDecay:.022,level:.3,pan:.38},
  ogeneMute: {hz:452,drop:1.024,decay:.093,noise:.54,noiseHz:2700,noiseDecay:.013,level:.29,pan:.38},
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
  talking: { hz: 0, drop: 1.05, decay: 0.32, noise: 0.56, noiseHz: 2450, noiseDecay: 0.021, level: 0.62, pan: 0.08 }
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

export function playPercHit(ctx: BaseAudioContext, dest: AudioNode, hit: PercHitSpec, start: number, bank?: StudioBank): PercVoiceHandle {
  const r = RECIPES[hit.sound]
  const v = Math.max(0.05, Math.min(1, hit.velocity))
  const peak = r.level * v * v
  const out = ctx.createGain()
  out.gain.value = 1
  const panner = ctx.createStereoPanner()
  panner.pan.value = r.pan
  out.connect(panner).connect(dest)
  const hits=bank?.[hit.sound==='shekere'?'shaker':hit.sound]
  if(hits?.length && !hit.synthetic){
    let counts=takes.get(ctx)
    if(!counts)takes.set(ctx,counts=new Map())
    const key=hit.sound+layerFor(hits.length,v)
    const i=counts.get(key)??0
    counts.set(key,i+1)
    const src=ctx.createBufferSource()
    src.buffer=hits[drumIndex(hits.length,v,i)].buffer
    out.gain.value=r.level*v**1.45*(hit.sound==='shekere'?.7:1)
    src.connect(out)
    src.start(start)
    return {gain:out,end:start+src.buffer.duration,stop:when=>src.stop(when),
      onEnded(cb){src.onended=()=>{src.disconnect();out.disconnect();panner.disconnect();cb()}}}
  }
  const sources: AudioScheduledSourceNode[] = []
  const nodes: AudioNode[] = [out, panner]
  let end = start + 0.05

  const hz = hit.sound === 'talking' ? 110 + 170 * (hit.pitch ?? 0.5)
    : hit.sound === 'dundun' ? 78 + 93 * (hit.pitch ?? .5) : r.hz
  // Inharmonic modes give the bells a metallic attack with a shorter, brighter tail.
  const modes = hit.sound.startsWith('agogo') ? [2.57,4.18,6.32] :
    hit.sound.startsWith('ogene') ? [1.49,2.83,5.21] : []
  modes.forEach((ratio,index) => {
    const partial = ctx.createOscillator()
    const gain = ctx.createGain()
    partial.frequency.value = hz * ratio
    gain.gain.setValueAtTime(peak * [.62,.35,.17][index],start)
    gain.gain.setTargetAtTime(0,start+.001,r.decay/(4+index*3))
    partial.connect(gain).connect(out)
    partial.start(start)
    sources.push(partial)
    nodes.push(gain)
  })
  const sampled = hit.sound === 'talking' && !hit.synthetic
  if (sampled) {
    const bank = prepareTalkingDrum(ctx)
    const pitch = hit.pitch ?? .5
    const bend = hit.bend ?? 0
    const options = bend >= 3 ? [5,6,7] : bend <= -3 ? [8,9] :
      pitch < .38 ? [0,1] : pitch < .72 ? [2,3] : [4]
    const source = ctx.createBufferSource()
    source.buffer = bank[options[Math.floor(Math.random()*options.length)]]
    const rate = Math.pow(2,(pitch-.5)*.42)
    source.playbackRate.setValueAtTime(rate,start)
    if (bend) source.playbackRate.exponentialRampToValueAtTime(rate*Math.pow(2,bend/30),start+.085)
    out.gain.value = .81*v
    source.connect(out)
    source.start(start)
    sources.push(source)
    end = start + source.buffer.duration / Math.min(rate,rate*Math.pow(2,bend/30)) + .01
  } else if (hit.sound === 'talking') {
    // Coupled heads share the pressure gesture. Higher modes decay before the body.
    const pitch = hit.pitch ?? .5
    const fundamental = 158 * Math.pow(2, pitch * 1.28) * (.99 + Math.random()*.02)
    const bend = hit.bend ?? 0
    const glide = bend > 0 ? .087 : .115
    const sustain = bend ? .42 : .18 + .08*v
    for (const [ratio,weight,duration] of [[1,.82,1],[1.54,.26,.41],[2.03,.39,.58],[2.68,.23,.22],[4.1,.16,.12],[6.6,.09,.07]]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const f = fundamental * ratio
      const target = f * Math.pow(2,bend/12)
      osc.frequency.setValueAtTime(f*(1.09+.09*v),start)
      osc.frequency.exponentialRampToValueAtTime(f,start+.012)
      osc.frequency.exponentialRampToValueAtTime(f*Math.pow(2,bend*.16/12),start+.032)
      osc.frequency.exponentialRampToValueAtTime(target,start+glide)
      osc.frequency.exponentialRampToValueAtTime(target*.96,start+glide+.095)
      gain.gain.setValueAtTime(0,start)
      gain.gain.linearRampToValueAtTime(peak*weight,start+.001)
      gain.gain.setTargetAtTime(0,start+.004,sustain*duration/3)
      osc.connect(gain).connect(out)
      osc.start(start)
      sources.push(osc)
      nodes.push(gain)
    }
    end=start+sustain*1.7
  } else if (hz > 0) {
    const osc = ctx.createOscillator()
    osc.type = modes.length || hit.sound === 'dundun' || hit.sound === 'djembeBass' ? 'sine' : 'triangle'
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
  if (!sampled && r.noise > 0) {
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
