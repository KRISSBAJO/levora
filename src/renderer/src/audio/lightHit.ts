/**
 * What makes a hit light to play. A full band has dozens ringing at once, so
 * what they can share or have ready is not worked out again for each of them.
 */

const fitted = new WeakMap<AudioBuffer, AudioBuffer>()
/**
 * The recording at the sound card's own rate. A buffer source does this same
 * straight-line reading between samples for every hit; here it is done once.
 */
export function fit(ctx: BaseAudioContext, buffer: AudioBuffer): AudioBuffer {
  if (buffer.sampleRate === ctx.sampleRate) return buffer
  const kept = fitted.get(buffer)
  if (kept?.sampleRate === ctx.sampleRate) return kept
  const step = buffer.sampleRate / ctx.sampleRate
  const made = ctx.createBuffer(buffer.numberOfChannels, Math.ceil(buffer.length / step), ctx.sampleRate)
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const from = buffer.getChannelData(ch)
    const to = made.getChannelData(ch)
    for (let i = 0; i < to.length; i++) {
      const at = i * step
      const k = Math.floor(at)
      const a = from[k] ?? 0
      to[i] = a + ((from[k + 1] ?? a) - a) * (at - k)
    }
  }
  fitted.set(buffer, made)
  return made
}

/** The nearest whole sample, at most a hundredth of a millisecond away: only from there is a recording simply copied out. */
export const onSample = (ctx: BaseAudioContext, time: number): number => Math.round(time * ctx.sampleRate) / ctx.sampleRate

/** More places than any kit has; only someone sliding a pan about gets past it. */
const MOST_PLACES = 32
const places = new WeakMap<AudioNode, Map<number, StereoPannerNode>>()
/** One place in the stereo picture, shared by every hit that comes from there. */
export function placeAt(ctx: BaseAudioContext, dest: AudioNode, pan: number): StereoPannerNode {
  let at = places.get(dest)
  if (!at || at.size >= MOST_PLACES && !at.has(pan)) places.set(dest, (at = new Map()))
  let panner = at.get(pan)
  if (!panner) {
    panner = ctx.createStereoPanner()
    panner.pan.value = pan
    panner.connect(dest)
    at.set(pan, panner)
  }
  return panner
}
