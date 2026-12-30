import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fit, onSample, placeAt } from '../../src/renderer/src/audio/lightHit'
import { MixerGraph } from '../../src/renderer/src/audio/mixerGraph'
import { DEFAULT_ROUTING, defaultMixer } from '../../src/shared/mixer'

/** Remembers what is joined to what, which is all these tests ask. */
class Node {
  to: Node[] = []
  ends: { v: number; at: number }[] = []
  constructor(readonly kind: string) {}
  connect(n: Node): Node {
    if (!this.to.includes(n)) this.to.push(n)
    return n
  }
  disconnect(n?: Node): void {
    if (n && !this.to.includes(n)) throw new Error('not connected')
    this.to = n ? this.to.filter((x) => x !== n) : []
  }
}
function fakeContext() {
  const make = (kind: string) => (): unknown => {
    const node = new Node(kind)
    const params = new Map<string, unknown>()
    return new Proxy(node, {
      get(t, k) {
        if (k in t || typeof k === 'symbol') return Reflect.get(t, k)
        if (['gain', 'pan', 'frequency', 'Q', 'threshold', 'ratio', 'knee', 'attack', 'release', 'delayTime'].includes(k)) {
          if (!params.has(k)) params.set(k, { value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} })
          return params.get(k)
        }
        return undefined
      }
    })
  }
  const ctx: Record<string, unknown> = { currentTime: 0, sampleRate: 48000, destination: Object.assign(new Node('out'), { maxChannelCount: 4 }) }
  for (const k of ['Gain', 'Analyser', 'DynamicsCompressor', 'WaveShaper', 'Convolver', 'BiquadFilter', 'Delay', 'StereoPanner', 'ChannelSplitter', 'ChannelMerger']) ctx['create' + k] = make(k)
  ctx.createBuffer = (ch: number, length: number, sampleRate: number) => {
    const data = Array.from({ length: ch }, () => new Float32Array(length))
    return { numberOfChannels: ch, length, sampleRate, getChannelData: (c: number) => data[c] }
  }
  return ctx as unknown as AudioContext
}
const reach = (from: unknown, kind: string): number => {
  const seen = new Set<Node>()
  const go = (n: Node): void => {
    if (seen.has(n)) return
    seen.add(n)
    n.to.forEach(go)
  }
  go(from as Node)
  return [...seen].filter((n) => n.kind === kind).length
}

describe('light hits', () => {
  it('reads a recording at the sound card’s rate once, along straight lines', () => {
    const ctx = fakeContext()
    const b = ctx.createBuffer(1, 4, 32000)
    b.getChannelData(0).set([0, 3, 6, 0])
    const f = fit(ctx, b)
    expect(f.sampleRate).toBe(48000)
    expect([...f.getChannelData(0)].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 2, 4, 6, 2, 0])
    expect(fit(ctx, b)).toBe(f)
    expect(fit(ctx, f)).toBe(f)
  })

  it('starts on a sample, never more than half a one away', () => {
    const ctx = fakeContext()
    for (const t of [0, 0.05, 1.2345678, 7200.0001234]) {
      const at = onSample(ctx, t)
      expect(Math.abs(at - t)).toBeLessThanOrEqual(0.5 / 48000 + 1e-9)
      expect(at * 48000).toBeCloseTo(Math.round(at * 48000), 5)
    }
  })

  it('shares one place between hits from the same side, and forgets them when there are too many', () => {
    const ctx = fakeContext()
    const dest = ctx.createGain()
    expect(placeAt(ctx, dest, 0.3)).toBe(placeAt(ctx, dest, 0.3))
    expect(placeAt(ctx, dest, 0.3)).not.toBe(placeAt(ctx, dest, -0.3))
    expect(placeAt(ctx, dest, 0.3)).not.toBe(placeAt(ctx, ctx.createGain(), 0.3))
    const first = placeAt(ctx, dest, 0.3)
    for (let i = 0; i < 40; i++) placeAt(ctx, dest, i / 100 + 0.5)
    expect(placeAt(ctx, dest, 0.3)).not.toBe(first)
  })
})

describe('the mixer leaves out what changes nothing', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const graphs = (): MixerGraph => new MixerGraph(fakeContext(), { master: 1, click: 1 })

  it('has no tone controls or compressor on a flat channel, and brings them in when used', () => {
    const g = graphs()
    const toms = g.strips.toms
    expect(reach(toms.input, 'BiquadFilter')).toBe(1) // the room's own tone
    expect(toms.shaped as unknown as Node).toMatchObject({ to: [toms.compDry] })
    const m = defaultMixer()
    m.channels.toms.eq.low = 4
    m.channels.toms.comp.on = true
    g.applyMixer(m)
    vi.advanceTimersByTime(1000)
    expect(reach(toms.input, 'BiquadFilter')).toBe(2)
    expect((toms.input as unknown as Node).to).toHaveLength(1)
    expect((toms.shaped as unknown as Node).to).toContain(toms.comp)
  })

  it('lets a compressor go once it has faded, unless it is wanted again', () => {
    const g = graphs()
    const joined = (): boolean => (g.strips.kick.shaped as unknown as Node).to.includes(g.strips.kick.comp as unknown as Node)
    const put = (on: boolean): void => {
      const m = defaultMixer()
      m.channels.kick.comp.on = on
      g.applyMixer(m)
    }
    expect(joined()).toBe(true)
    put(false)
    vi.advanceTimersByTime(400)
    expect(joined()).toBe(true)
    put(true)
    put(false)
    vi.advanceTimersByTime(400)
    expect(joined()).toBe(true)
    vi.advanceTimersByTime(200)
    expect(joined()).toBe(false)
    put(true)
    expect(joined()).toBe(true)
  })

  it('works out the musicians’ mix only when it has an output', () => {
    const g = graphs()
    const heard = (): number => reach(g.click, 'DynamicsCompressor')
    const alone = heard()
    g.applyRouting({ ...DEFAULT_ROUTING, mode: 'split' })
    expect(g.plan.monitor.length).toBeGreaterThan(0)
    expect(heard()).toBe(alone + 1)
  })
})
