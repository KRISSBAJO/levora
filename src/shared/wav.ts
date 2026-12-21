/** Reads the header of a WAV file. Pure: works on bytes, in main or tests. */

export interface WavInfo {
  format: 'pcm' | 'float'
  channels: number
  sampleRate: number
  bitsPerSample: number
  dataBytes: number
  durationSeconds: number
}

export class WavError extends Error {}

const ascii = (v: DataView, at: number, len: number): string =>
  String.fromCharCode(...Array.from({ length: len }, (_, i) => v.getUint8(at + i)))

export function parseWav(bytes: Uint8Array): WavInfo {
  if (bytes.byteLength < 44) throw new WavError('The file is too small to be a WAV file.')
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (ascii(v, 0, 4) !== 'RIFF' || ascii(v, 8, 4) !== 'WAVE') {
    throw new WavError('Not a WAV file. Levora accepts .wav samples.')
  }

  let fmt: Omit<WavInfo, 'dataBytes' | 'durationSeconds'> | null = null
  let dataBytes = -1
  let at = 12
  while (at + 8 <= bytes.byteLength) {
    const id = ascii(v, at, 4)
    const size = v.getUint32(at + 4, true)
    const body = at + 8
    if (id === 'fmt ') {
      if (size < 16 || body + 16 > bytes.byteLength) throw new WavError('The WAV format block is damaged.')
      let code = v.getUint16(body, true)
      if (code === 0xfffe && size >= 40) code = v.getUint16(body + 24, true) // WAVE_FORMAT_EXTENSIBLE
      const channels = v.getUint16(body + 2, true)
      const sampleRate = v.getUint32(body + 4, true)
      const bitsPerSample = v.getUint16(body + 14, true)
      if (code !== 1 && code !== 3) throw new WavError('Compressed WAV files are not supported. Export as PCM WAV.')
      if (channels < 1 || channels > 8) throw new WavError(`Unsupported channel count: ${channels}.`)
      if (sampleRate < 8000 || sampleRate > 384000) throw new WavError(`Unsupported sample rate: ${sampleRate} Hz.`)
      if (![8, 16, 24, 32, 64].includes(bitsPerSample)) throw new WavError(`Unsupported bit depth: ${bitsPerSample}.`)
      fmt = { format: code === 3 ? 'float' : 'pcm', channels, sampleRate, bitsPerSample }
    } else if (id === 'data') {
      // Some writers leave the size at 0 or too large; trust the file length.
      dataBytes = Math.min(size, bytes.byteLength - body)
      if (fmt) break
    }
    at = body + size + (size % 2)
  }

  if (!fmt) throw new WavError('The WAV file has no format block.')
  if (dataBytes <= 0) throw new WavError('The WAV file contains no audio.')
  const frameBytes = (fmt.bitsPerSample / 8) * fmt.channels
  return { ...fmt, dataBytes, durationSeconds: dataBytes / frameBytes / fmt.sampleRate }
}
