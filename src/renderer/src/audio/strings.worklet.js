/**
 * The strings of a grand piano that are free to ring: all of them while the
 * pedal is down, and those of the keys being held. What is played sets them
 * humming, and each stops as its damper comes back down.
 *
 * Plain JavaScript, because it runs on the audio thread by itself.
 */
export const LOWEST = 21
export const HIGHEST = 108
/** From here up a grand has no dampers. */
export const UNDAMPED = 89

export class Strings {
  constructor(rate) {
    this.rate = rate
    this.count = HIGHEST - LOWEST + 1
    /** Keys held on each string: a string is free while there is one. */
    this.held = new Uint8Array(this.count)
    this.lift = 0
    /** How free each string is now, following its damper smoothly. */
    this.free = new Float32Array(this.count)
    this.ringing = new Uint8Array(this.count)
    this.quiet = true
    this.first = new Uint16Array(this.count + 1)
    const cos = [], sin = [], gain = [], time = [], left = [], right = []
    for (let s = 0; s < this.count; s++) {
      this.first[s] = cos.length
      const midi = s + LOWEST
      const hz = 440 * 2 ** ((midi - 69) / 12)
      const most = midi < 48 ? 5 : midi < 60 ? 4 : midi < 76 ? 2 : 1
      const pan = Math.max(-0.7, Math.min(0.7, (midi - 62) / 44))
      for (let n = 1; n <= most; n++) {
        const f = hz * n * Math.sqrt(1 + 0.0004 * n * n)
        if (f > 6000) break
        const w = (2 * Math.PI * f) / rate
        cos.push(Math.cos(w))
        sin.push(Math.sin(w))
        // Low strings ring for seconds, high ones are gone at once.
        const t = Math.max(0.2, 1.8 * 2 ** ((48 - midi) / 24)) / n ** 0.5
        time.push(Math.min(3.2, t))
        // Measured against the recordings: under the note while it sounds, and there when it has gone.
        gain.push(((n % 2 ? 1 : -1) * 0.00001) / n ** 0.6)
        left.push(Math.sqrt((1 - pan * (n % 2 ? 1 : -0.6)) / 2))
        right.push(Math.sqrt((1 + pan * (n % 2 ? 1 : -0.6)) / 2))
      }
    }
    this.first[this.count] = cos.length
    for (const [k, v] of Object.entries({ cos, sin, gain, time, left, right })) this[k] = Float32Array.from(v)
    this.re = new Float32Array(cos.length)
    this.im = new Float32Array(cos.length)
  }

  key(midi, down) {
    const s = midi - LOWEST
    if (s < 0 || s >= this.count) return
    this.held[s] = Math.max(0, Math.min(255, this.held[s] + (down ? 1 : -1)))
  }
  /** Every damper down, now. */
  still() {
    this.held.fill(0)
    this.free.fill(0)
    this.ringing.fill(0)
    this.re.fill(0)
    this.im.fill(0)
    this.lift = 0
  }

  /** Adds nothing of what comes in: only what the strings give back. */
  process(input, left, right) {
    const n = left.length
    left.fill(0)
    right.fill(0)
    let heard = 0
    if (input) for (let i = 0; i < n; i++) heard = Math.max(heard, Math.abs(input[i]))
    const played = heard > 1e-6
    if (!played && this.quiet) return
    // About 25 ms for a damper to land or leave.
    const step = 1 - Math.exp(-n / (0.025 * this.rate))
    this.quiet = true
    for (let s = 0; s < this.count; s++) {
      const want = this.held[s] || s + LOWEST >= UNDAMPED ? 1 : this.lift
      const free = (this.free[s] += (want - this.free[s]) * step)
      if (!this.ringing[s] && !(played && free > 0.01)) continue
      let loud = 0
      for (let m = this.first[s]; m < this.first[s + 1]; m++) {
        // Felt on the string: from its own long ring down to a few hundredths of a second.
        const r = Math.exp(-1 / (0.045 * (this.time[m] / 0.045) ** free * this.rate))
        const c = this.cos[m] * r, q = this.sin[m] * r, g = this.gain[m] * free, gl = this.left[m], gr = this.right[m]
        let re = this.re[m], im = this.im[m]
        for (let i = 0; i < n; i++) {
          const next = re * c - im * q + (played ? input[i] * g : 0)
          im = re * q + im * c
          re = next
          left[i] += re * gl
          right[i] += re * gr
        }
        this.re[m] = re
        this.im[m] = im
        loud += Math.abs(re) + Math.abs(im)
      }
      if (loud < 2e-6 && !played) {
        this.ringing[s] = 0
        for (let m = this.first[s]; m < this.first[s + 1]; m++) this.re[m] = this.im[m] = 0
      } else {
        this.ringing[s] = 1
        this.quiet = false
      }
    }
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('levora-strings', class extends AudioWorkletProcessor {
    constructor() {
      super()
      this.strings = new Strings(sampleRate)
      this.over = false
      this.port.onmessage = ({ data }) => {
        if (data.end) this.over = true
        else if (data.lift !== undefined) this.strings.lift = data.lift
        else this.strings.key(data.key, data.down)
      }
    }
    process(inputs, outputs) {
      const [left, right] = outputs[0]
      this.strings.process(inputs[0][0], left, right)
      return !this.over
    }
  })
}
