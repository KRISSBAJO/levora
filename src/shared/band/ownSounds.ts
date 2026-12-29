/** A sound of the player's own, and how it is written into a file: a backup, or a pack to share. */
import { isOwn } from './handKeys'

/** One recording, ready to play. */
export interface OwnTake {
  /** Its own note, in semitones, with the part of one it is off by. */
  midi: number
  rate: number
  /** One or two channels. */
  data: Float32Array<ArrayBuffer>[]
}
export interface OwnSound {
  id: string
  name: string
  takes: OwnTake[]
  made: string
  /** The pack it came with. One made or changed here has none. */
  pack?: string
}
export interface PackedSound extends Omit<OwnSound, 'takes'> {
  takes: { midi: number; rate: number; data: { peak: number; pcm: string }[] }[]
}

export const MOST_TAKES = 12
/** The longest recording read from a file, seconds. */
const LONGEST = 13

export function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const all = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let out = ''
  // Whole groups of three, so the pieces join up.
  for (let i = 0; i < all.length; i += 24576) out += btoa(String.fromCharCode(...all.subarray(i, i + 24576)))
  return out
}
export function fromBase64(s: string): ArrayBuffer {
  const raw = atob(s)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out.buffer
}

/** 16 bits, scaled to its own peak: writing out what was read back gives the same again. */
export function packSound(s: OwnSound): PackedSound {
  return {
    ...s,
    takes: s.takes.map((t) => ({
      midi: t.midi,
      rate: t.rate,
      data: t.data.map((x) => {
        let peak = 0
        for (const v of x) peak = Math.max(peak, Math.abs(v))
        const pcm = new DataView(new ArrayBuffer(x.length * 2))
        if (peak) x.forEach((v, i) => pcm.setInt16(i * 2, Math.round((v / peak) * 32767), true))
        return { peak, pcm: toBase64(pcm.buffer) }
      })
    }))
  }
}

/** Reads a sound from a file, or null if anything about it is not right. */
export function unpackSound(input: unknown): OwnSound | null {
  try {
    const s = input as PackedSound
    if (!isOwn(s.id) || !Array.isArray(s.takes) || !s.takes.length || s.takes.length > MOST_TAKES) return null
    const takes = s.takes.map((t): OwnTake => {
      if (!(t.midi >= 0 && t.midi <= 127) || !(t.rate >= 8000 && t.rate <= 384000) || !(t.data.length === 1 || t.data.length === 2)) throw new Error()
      const data = t.data.map(({ peak, pcm }) => {
        const v = new DataView(fromBase64(pcm))
        const n = v.byteLength / 2
        if (!Number.isInteger(n) || n < 1 || n > t.rate * LONGEST || !(peak >= 0 && peak <= 64)) throw new Error()
        const out = new Float32Array(n)
        for (let i = 0; i < n; i++) out[i] = (v.getInt16(i * 2, true) / 32767) * peak
        return out
      })
      if (data.some((d) => d.length !== data[0].length)) throw new Error()
      return { midi: t.midi, rate: t.rate, data }
    })
    const text = (v: unknown, or: string): string => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : or)
    return { id: s.id, name: text(s.name, 'My sound'), made: text(s.made, new Date(0).toISOString()), takes, ...(typeof s.pack === 'string' && s.pack ? { pack: s.pack.slice(0, 60) } : {}) }
  } catch {
    return null
  }
}
