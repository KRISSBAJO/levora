/**
 * A small drum kit synthesised in code. It is a stand-in so the engine can be
 * heard and tested before Phase 3 brings recorded, licensed samples. It is
 * generated once at startup, so it needs no files and works fully offline.
 */
export const DRUM_SOUNDS = [
  'kick',
  'snare',
  'rim',
  'hatClosed',
  'hatOpen',
  'ride',
  'crash',
  'tomHigh',
  'tomMid',
  'tomFloor',
  'click',
  'clickAccent'
] as const

export type DrumSound = (typeof DRUM_SOUNDS)[number]

/** Sounds that cut each other off (a closed hi-hat stops an open one). */
export const CHOKE_GROUP: Partial<Record<DrumSound, string>> = { hatOpen: 'hihat', hatClosed: 'hihat' }

export type MakeBuffer = (channels: number, length: number, sampleRate: number) => {
  getChannelData(ch: number): Float32Array
}

/** Deterministic noise, so the kit sounds identical on every start. */
function noise(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) / 0xffffffff) * 2 - 1
  }
}

type Render = (t: number, i: number, rand: () => number, state: { lp: number; hp: number; prev: number }) => number

interface Recipe {
  seconds: number
  render: Render
}

const TAU = Math.PI * 2

function sweep(f0: number, f1: number, rate: number) {
  // Phase of an exponentially falling pitch: integral of f(t) = f1 + (f0 - f1) e^(-rate t).
  return (t: number): number => TAU * (f1 * t + ((f0 - f1) / rate) * (1 - Math.exp(-rate * t)))
}

function tom(f0: number, f1: number): Recipe {
  const phase = sweep(f0, f1, 18)
  return {
    seconds: 0.6,
    render: (t, _i, rand) => Math.sin(phase(t)) * Math.exp(-t * 7) * 0.9 + rand() * 0.05 * Math.exp(-t * 40)
  }
}

/** High-passed noise: crude but cheap metallic content for cymbals. */
function metallic(decay: number, brightness: number): Render {
  return (t, _i, rand, st) => {
    const n = rand()
    const hp = n - st.prev
    st.prev = n
    const ring = Math.sin(TAU * 3200 * t) * 0.15 + Math.sin(TAU * 5400 * t) * 0.1
    return (hp * brightness + ring * (1 - brightness)) * Math.exp(-t * decay)
  }
}

const RECIPES: Record<DrumSound, Recipe> = {
  kick: (() => {
    const phase = sweep(150, 46, 22)
    return {
      seconds: 0.55,
      render: (t, _i, rand) =>
        Math.sin(phase(t)) * Math.exp(-t * 6) * 1.0 + rand() * 0.25 * Math.exp(-t * 300)
    }
  })(),
  snare: {
    seconds: 0.35,
    render: (t, _i, rand, st) => {
      st.lp += (rand() - st.lp) * 0.55
      const body = Math.sin(TAU * 185 * t) * Math.exp(-t * 28) * 0.55
      return body + st.lp * 1.1 * Math.exp(-t * 14)
    }
  },
  rim: {
    seconds: 0.08,
    render: (t, _i, rand) =>
      (Math.sin(TAU * 1700 * t) * 0.6 + Math.sin(TAU * 820 * t) * 0.4 + rand() * 0.2) * Math.exp(-t * 70)
  },
  hatClosed: { seconds: 0.09, render: metallic(55, 0.85) },
  hatOpen: { seconds: 0.6, render: metallic(6, 0.8) },
  ride: {
    seconds: 1.6,
    render: (t, i, rand, st) =>
      metallic(2.6, 0.45)(t, i, rand, st) * 0.7 + Math.sin(TAU * 620 * t) * 0.18 * Math.exp(-t * 3)
  },
  crash: { seconds: 2.6, render: metallic(1.6, 0.9) },
  tomHigh: tom(260, 190),
  tomMid: tom(200, 140),
  tomFloor: tom(140, 92),
  click: { seconds: 0.035, render: (t) => Math.sin(TAU * 1000 * t) * Math.exp(-t * 120) },
  clickAccent: { seconds: 0.04, render: (t) => Math.sin(TAU * 1600 * t) * Math.exp(-t * 110) }
}

/** Renders one sound into a buffer made by `make` (AudioContext.createBuffer). */
export function renderSound<B extends ReturnType<MakeBuffer>>(
  sound: DrumSound,
  sampleRate: number,
  make: (channels: number, length: number, sampleRate: number) => B
): B {
  const recipe = RECIPES[sound]
  const length = Math.max(1, Math.round(recipe.seconds * sampleRate))
  const buffer = make(1, length, sampleRate)
  const data = buffer.getChannelData(0)
  const rand = noise(DRUM_SOUNDS.indexOf(sound) * 7919 + 17)
  const st = { lp: 0, hp: 0, prev: 0 }
  let peak = 0
  for (let i = 0; i < length; i++) {
    const v = recipe.render(i / sampleRate, i, rand, st)
    data[i] = v
    peak = Math.max(peak, Math.abs(v))
  }
  // Normalise, and fade the last 5 ms so no sound ends with a click.
  const gain = peak > 0 ? 0.9 / peak : 1
  const fade = Math.min(length, Math.round(sampleRate * 0.005))
  for (let i = 0; i < length; i++) {
    const tail = i >= length - fade ? (length - i) / fade : 1
    data[i] *= gain * tail
  }
  return buffer
}
