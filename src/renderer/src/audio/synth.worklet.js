/**
 * Levora's synth: every note is worked out as it is played, so it can be
 * shaped while it sounds. Two ways of making it: sines that bend each other
 * (glassy electric pianos and bells), and bright waves through a filter (pads,
 * brass, strings, leads and bass). The sounds are in shared/band/synthPatches.ts.
 *
 * Plain JavaScript, because it runs on the audio thread by itself.
 */
/** Samples between looking at envelopes, pitch and filters again. */
const STEP = 16
const TABLE = 4096
const SINE = new Float32Array(TABLE + 1)
for (let i = 0; i <= TABLE; i++) SINE[i] = Math.sin((2 * Math.PI * i) / TABLE)
/** Sine of a phase counted in turns. */
const sine = (turns) => {
  const x = (turns - Math.floor(turns)) * TABLE, i = x | 0
  return SINE[i] + (SINE[i + 1] - SINE[i]) * (x - i)
}
/** Rounds the corner of a bright wave, so it has nothing above what can be heard. */
const corner = (t, dt) => {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1 }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1 }
  return 0
}
const soft = (x) => (x > 3 ? 1 : x < -3 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x))
const hzOf = (midi) => 440 * 2 ** ((midi - 69) / 12)
export const PLAIN = { bright: 0.5, attack: 0.5, release: 0.5, glide: 0 }

export class Synth {
  constructor(rate, patch, shape = PLAIN) {
    this.rate = rate
    this.patch = patch
    this.shape = { ...PLAIN, ...shape }
    this.voices = []
    this.events = []
    /** Notes that have ended since last asked. */
    this.ended = []
    /** Keys down on a one-note instrument, oldest first. */
    this.stack = []
    this.last = null
    this.cents = 0
    this.time = 0
    this.random = 0x2f6e2b1
    this.wet = 0
    if (patch.chorus) {
      this.line = [new Float32Array(2048), new Float32Array(2048)]
      this.at = 0
    }
    this.hp = [0, 0, 0, 0]
    this.mix = [new Float32Array(STEP), new Float32Array(STEP)]
    if (patch.fm) {
      // Laid out flat for the innermost loop: the last place in `mod` is where heard sines send nothing.
      this.mod = new Float64Array(patch.fm.length + 1)
      this.to = Int32Array.from(patch.fm, (o) => o.to ?? patch.fm.length)
      this.toLeft = Float64Array.from(patch.fm, (o) => (o.to === undefined ? 1 - o.pan : 0))
      this.toRight = Float64Array.from(patch.fm, (o) => (o.to === undefined ? 1 + o.pan : 0))
      this.back = patch.fm.findIndex((o) => o.back)
    }
  }
  noise() {
    this.random ^= this.random << 13
    this.random ^= this.random >>> 17
    this.random ^= this.random << 5
    return this.random / 2147483648
  }

  /** `at` is a sample count on the audio clock. */
  push(e) {
    let i = this.events.length
    while (i && this.events[i - 1].at > e.at) i--
    this.events.splice(i, 0, e)
  }
  handle(e) {
    if (e.type === 'on') this.on(e.id, e.midi, e.velocity)
    else if (e.type === 'off') this.off(e.id)
    else if (e.type === 'damp') {
      const v = this.voices.find((v) => v.id === e.id)
      if (v) v.felt = e.lift < 1 ? Math.exp(-STEP / (0.085 * 60 ** e.lift * this.rate)) : 1
    } else if (e.type === 'cut') {
      // Taken back before it was heard, or stopped at once.
      this.events = this.events.filter((x) => x.id !== e.id)
      const v = this.voices.find((v) => v.id === e.id)
      if (this.patch.mono) this.off(e.id)
      if (v && v.id === e.id) v.cut = true
      else if (!v && !this.ended.includes(e.id)) this.ended.push(e.id)
    }
  }

  on(id, midi, velocity) {
    const p = this.patch
    if (p.mono) {
      this.stack.push({ id, midi, velocity })
      const v = this.voices.find((v) => !v.cut)
      if (v) {
        // The same voice goes on to the new note. Struck afresh only if it had been let go.
        if (!this.stack.some((k) => k.id === v.id)) this.ended.push(v.id)
        v.id = id
        v.target = midi
        if (!v.down) Object.assign(v, { down: true, velocity, amp: { ...v.amp, stage: 0 }, env: { ...v.env, stage: 0 }, felt: 1 })
        this.last = midi
        return
      }
    }
    const most = p.mono ? 2 : p.fm ? 18 : 12
    const live = this.voices.filter((v) => !v.cut)
    if (live.length >= most) {
      const v = live.find((v) => !v.down) ?? live[0]
      v.cut = true
    }
    const from = this.shape.glide > 0.01 && this.last !== null && !p.mono ? this.last : midi
    const v = { id, midi, target: midi, pitch: from, velocity, down: true, cut: false, fade: 1, felt: 1, held: 1, age: 0, drift: (this.noise() * (p.drift ?? 0)) / 100, amp: { stage: 0, level: 0 }, env: { stage: 0, level: 0 } }
    if (p.fm) {
      v.phase = new Float64Array(p.fm.length)
      v.level = new Float32Array(p.fm.length)
      v.stage = new Uint8Array(p.fm.length)
      v.gain = new Float32Array(p.fm.length)
      v.back = 0
    } else {
      v.phase = Float64Array.from(p.waves, () => Math.abs(this.noise()))
      v.poles = new Float64Array(8)
      v.loud = 0
      v.wide = Math.abs(this.noise())
    }
    this.voices.push(v)
    this.last = midi
  }
  off(id) {
    if (this.patch.mono) {
      const i = this.stack.findIndex((k) => k.id === id)
      if (i < 0) return
      this.stack.splice(i, 1)
      const v = this.voices.find((v) => v.id === id && !v.cut)
      if (!v) { this.ended.push(id); return }
      const back = this.stack.at(-1)
      if (back) {
        this.ended.push(id)
        v.id = back.id
        v.target = this.last = back.midi
      } else v.down = false
      return
    }
    const v = this.voices.find((v) => v.id === id)
    if (v) v.down = false
  }

  /** Writes the next samples; `frame` is where they are on the audio clock. */
  process(left, right, frame) {
    left.fill(0)
    right.fill(0)
    let at = 0
    while (at < left.length) {
      while (this.events.length && this.events[0].at <= frame + at) this.handle(this.events.shift())
      const next = this.events.length ? Math.max(1, Math.ceil(this.events[0].at - frame) - at) : STEP
      const n = Math.min(STEP, left.length - at, next)
      if (this.voices.length || this.wet > 0) this.render(left, right, at, n)
      at += n
    }
  }

  render(left, right, at, n) {
    const [l, r] = this.mix
    l.fill(0)
    r.fill(0)
    this.time += n / this.rate
    const p = this.patch
    for (const v of this.voices) {
      v.age += n / this.rate
      const glide = this.shape.glide
      v.pitch = glide > 0.01 ? v.target + (v.pitch - v.target) * Math.exp(-n / (0.32 * glide * glide * this.rate)) : v.target
      if (v.felt < 1) v.held *= v.felt ** (n / STEP)
      const sung = p.vibrato ? p.vibrato.cents * Math.min(1, Math.max(0, (v.age - p.vibrato.after) / 0.5)) * Math.sin(2 * Math.PI * p.vibrato.rate * this.time) : 0
      const hz = hzOf(v.pitch + v.drift + (this.cents + sung) / 100)
      const alive = p.fm ? this.bent(v, hz, l, r, n) : this.filtered(v, hz, l, r, n)
      if (v.cut) v.fade -= n / (0.004 * this.rate)
      if (!alive || v.fade <= 0 || v.held < 1e-4) v.over = true
    }
    if (this.voices.some((v) => v.over)) {
      for (const v of this.voices) if (v.over && !this.stack.some((k) => k.id === v.id)) this.ended.push(v.id)
      this.voices = this.voices.filter((v) => !v.over)
      this.wet = 0.1
    }
    this.finish(left, right, at, n)
  }

  attackOf(a) {
    const s = this.shape.attack
    return Math.max(0.0012, a * 8 ** ((s - 0.5) * 2) + Math.max(0, s - 0.5) ** 2 * 2.6)
  }
  releaseOf(t) {
    const s = this.shape.release
    return t * 10 ** ((s - 0.5) * 1.6) + Math.max(0, s - 0.5) ** 2 * 3
  }

  /** Sines bending each other. */
  bent(v, hz, l, r, n) {
    const ops = this.patch.fm
    const bend = 2 ** ((this.shape.bright - 0.5) * 2.6)
    // High notes are bent less, or they would turn harsh.
    const calm = Math.min(1, (1400 / hz) ** 0.7)
    const long = 2 ** ((60 - v.target) / 26)
    let heard = 0
    const from = v.from ?? (v.from = new Float32Array(ops.length))
    const step = v.step ?? (v.step = new Float32Array(ops.length))
    const turn = v.turn ?? (v.turn = new Float64Array(ops.length))
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i], out = o.to === undefined
      if (!v.down) v.level[i] *= Math.exp(-n / (this.releaseOf(o.r) * this.rate))
      else if (v.stage[i] === 0) {
        v.level[i] += n / (this.attackOf(o.a) * this.rate)
        if (v.level[i] >= 1) { v.level[i] = 1; v.stage[i] = 1 }
      } else {
        const s = o.s ?? 0
        v.level[i] = s + (v.level[i] - s) * Math.exp(-n / (o.d * long * this.rate))
      }
      const loud = out ? v.velocity ** 1.35 : (1 - (o.hard ?? 0.7)) + (o.hard ?? 0.7) * v.velocity ** 1.6 * 1.45
      const now = v.level[i] * o.level * loud * (out ? v.held * Math.max(0, v.fade) : bend * calm / (2 * Math.PI))
      from[i] = v.gain[i]
      step[i] = (now - v.gain[i]) / n
      v.gain[i] = now
      turn[i] = (hz * o.ratio * 2 ** ((o.cents ?? 0) / 1200)) / this.rate
      // Nothing above what the rate can carry.
      if (turn[i] > 0.42) { from[i] = 0; step[i] = 0 }
      if (out) heard = Math.max(heard, now)
    }
    // Whatever bends another sine comes after it in the list, so going backwards has it ready.
    const { mod, to, toLeft, toRight, back } = this, phase = v.phase, top = ops.length - 1
    const again = back < 0 ? 0 : ops[back].back
    for (let k = 0; k < n; k++) {
      let a = 0, b = 0
      for (let i = top; i >= 0; i--) {
        let t = phase[i] + turn[i]
        if (t >= 1) t -= 1
        phase[i] = t
        t += mod[i]
        if (i === back) t += v.back * again
        const x = (t + 8) * TABLE, j = x | 0, c = j & (TABLE - 1)
        const y = (SINE[c] + (SINE[c + 1] - SINE[c]) * (x - j)) * (from[i] + step[i] * k)
        mod[i] = 0
        if (i === back) v.back = y
        mod[to[i]] += y
        a += y * toLeft[i]
        b += y * toRight[i]
      }
      l[k] += a
      r[k] += b
    }
    return heard > 1e-4 || v.age < 0.05 || (v.down && v.stage[0] === 0)
  }

  /** One envelope: up, down to where it stays, and away. */
  walk(e, t, down, n) {
    if (!down) e.level *= Math.exp(-n / (this.releaseOf(t.r) * this.rate))
    else if (e.stage === 0) {
      e.level += ((1.2 - e.level) * (1 - Math.exp(-n / (this.attackOf(t.a) * 0.56 * this.rate))))
      if (e.level >= 1) { e.level = 1; e.stage = 1 }
    } else e.level = t.s + (e.level - t.s) * Math.exp(-n / (t.d * this.rate))
    return e.level
  }

  /** Bright waves through a filter that opens and closes. */
  filtered(v, hz, l, r, n) {
    const p = this.patch
    const amp = this.walk(v.amp, p.amp, v.down, n) * (0.45 + 0.55 * v.velocity) * Math.max(0, v.fade) * v.held
    const env = this.walk(v.env, p.env, v.down, n)
    const sway = p.sway ? Math.sin(2 * Math.PI * (p.sway.rate * this.time + v.wide)) * p.sway.octaves : 0
    const open = Math.log2(p.cutoff) + (v.pitch - 60) / 12 * p.track + env * p.env.octaves + (v.velocity - 0.6) * p.touch + (this.shape.bright - 0.5) * 4.4 + sway
    const f = Math.min(0.42 * this.rate, Math.max(40, 2 ** open))
    const g = Math.tan((Math.PI * f) / this.rate), G = g / (1 + g), G2 = G * G, G3 = G2 * G, G4 = G2 * G2
    const q = p.peak, fix = 1 / (1 + q * G4), up = 1 + q * 0.5
    const step = (amp - v.loud) / n
    const s = v.poles, waves = p.waves, phase = v.phase
    const width = 0.5 + (p.swim ? Math.sin(2 * Math.PI * (0.37 * this.time + v.wide)) * p.swim : 0)
    const turn = v.turn ?? (v.turn = new Float64Array(waves.length))
    for (let i = 0; i < waves.length; i++) turn[i] = Math.min(0.45, (hz * 2 ** ((waves[i].cents ?? 0) / 1200 + (waves[i].octave ?? 0))) / this.rate)
    for (let k = 0; k < n; k++) {
      let a = 0, b = 0
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i], dt = turn[i]
        let t = phase[i] + dt
        if (t >= 1) t -= 1
        phase[i] = t
        let y
        if (w.wave === 'saw') y = t + t - 1 - corner(t, dt)
        else if (w.wave === 'pulse') {
          let u = t + width
          if (u >= 1) u -= 1
          y = t + t - corner(t, dt) - (u + u - corner(u, dt)) + (width + width - 1)
        } else y = sine(t)
        y *= w.level
        a += y * (1 - w.pan)
        b += y * (1 + w.pan)
      }
      if (p.air) {
        const x = this.noise() * p.air
        a += x
        b -= x
      }
      const loud = v.loud + step * k
      for (let c = 0; c < 2; c++) {
        const z = c * 4
        const S = (G3 * s[z] + G2 * s[z + 1] + G * s[z + 2] + s[z + 3]) / (1 + g)
        let x = soft(((c ? b : a) * up * p.drive - q * S) * fix)
        for (let j = 0; j < 4; j++) {
          const d = (x - s[z + j]) * G
          x = d + s[z + j]
          s[z + j] = x + d
        }
        if (c) r[k] += x * loud
        else l[k] += x * loud
      }
    }
    v.loud = amp
    return v.down || amp > 1e-4
  }

  /** Takes off the mud, spreads it, and sets how loud the whole sound is. */
  finish(left, right, at, n) {
    const p = this.patch, [l, r] = this.mix, h = this.hp
    const c = 1 - Math.exp((-2 * Math.PI * (p.low ?? 20)) / this.rate)
    let peak = 0
    for (let k = 0; k < n; k++) {
      h[0] += (l[k] - h[0]) * c
      h[1] += (r[k] - h[1]) * c
      let a = (l[k] - h[0]) * p.level, b = (r[k] - h[1]) * p.level
      if (p.chorus) {
        const [x, y] = this.line, i = (this.at = (this.at + 1) & 2047)
        x[i] = a
        y[i] = b
        const t = this.time - (n - k) / this.rate
        const read = (line, phase, rate) => {
          const d = this.rate * (0.0075 + 0.0026 * sine(t * rate + phase)), w = d | 0, u = d - w
          return line[(i - w) & 2047] * (1 - u) + line[(i - w - 1) & 2047] * u
        }
        a += p.chorus * (read(y, 0, 0.53) - 0.5 * read(x, 0.25, 0.81))
        b += p.chorus * (read(x, 0.5, 0.53) - 0.5 * read(y, 0.75, 0.81))
      }
      left[at + k] = a
      right[at + k] = b
      peak = Math.max(peak, Math.abs(a), Math.abs(b))
    }
    if (!this.voices.length) this.wet = peak > 1e-6 ? this.wet : this.wet - n / this.rate
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('levora-synth', class extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [{ name: 'cents', defaultValue: 0, automationRate: 'k-rate' }]
    }
    constructor({ processorOptions }) {
      super()
      this.synth = new Synth(sampleRate, processorOptions.patch, processorOptions.shape)
      this.over = false
      this.port.onmessage = ({ data }) => {
        if (data.end) this.over = true
        else if (data.shape) Object.assign(this.synth.shape, data.shape)
        else this.synth.push({ ...data, at: Math.round(data.time * sampleRate) })
      }
    }
    process(_, outputs, { cents }) {
      this.synth.cents = cents[0]
      this.synth.process(outputs[0][0], outputs[0][1], currentFrame)
      if (this.synth.ended.length) {
        this.port.postMessage(this.synth.ended)
        this.synth.ended = []
      }
      return !this.over
    }
  })
}
