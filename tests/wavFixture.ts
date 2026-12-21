/** Builds a small valid WAV file for tests. */
export function makeWav(opts: { frames?: number; rate?: number; channels?: number; bits?: 16 | 24; format?: number; seed?: number } = {}): Uint8Array {
  const frames = opts.frames ?? 4800
  const rate = opts.rate ?? 48000
  const channels = opts.channels ?? 1
  const bits = opts.bits ?? 16
  const format = opts.format ?? 1
  const bytesPer = bits / 8
  const dataBytes = frames * channels * bytesPer
  const buf = new ArrayBuffer(44 + dataBytes)
  const v = new DataView(buf)
  const str = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + dataBytes, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, format, true)
  v.setUint16(22, channels, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * channels * bytesPer, true)
  v.setUint16(32, channels * bytesPer, true)
  v.setUint16(34, bits, true)
  str(36, 'data')
  v.setUint32(40, dataBytes, true)
  const seed = opts.seed ?? 1
  for (let i = 0; i < frames * channels && bits === 16; i++) {
    v.setInt16(44 + i * 2, Math.round(Math.sin((i * seed) / 10) * 12000), true)
  }
  return new Uint8Array(buf)
}
