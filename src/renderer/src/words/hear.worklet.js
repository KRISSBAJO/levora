/** Passes the microphone on, a tenth of a second at a time. It is never played. */
class Hear extends AudioWorkletProcessor {
  constructor() {
    super()
    this.room = new Float32Array(1600)
    this.at = 0
  }
  process([input]) {
    if (!input.length) return true
    for (let i = 0; i < input[0].length; i++) {
      let v = 0
      for (const c of input) v += c[i]
      this.room[this.at++] = v / input.length
      if (this.at === this.room.length) {
        this.port.postMessage(this.room)
        this.at = 0
      }
    }
    return true
  }
}
registerProcessor('hear', Hear)
