/**
 * Standard MIDI File import for drum patterns.
 *
 * Reads format 0 and 1 files, takes the drum notes (channel 10 when the file
 * uses it, otherwise every channel), maps General MIDI drum notes to kit
 * pieces and snaps them to the groove's step grid.
 */
import type { InstrumentId } from './kit'
import { MAX_PART_BARS, stepsPerBar, type Groove, type Pattern, type Track } from './groove'
import { TIME_SIGNATURES, type TimeSignature } from './types'

export class MidiError extends Error {}

/** General MIDI percussion key map → Levora kit pieces. */
export const GM_DRUM_MAP: Record<number, InstrumentId> = {
  35: 'kick',
  36: 'kick',
  37: 'rim',
  38: 'snare',
  39: 'snare',
  40: 'snare',
  41: 'tomFloor',
  43: 'tomFloor',
  42: 'hatClosed',
  44: 'hatPedal',
  46: 'hatOpen',
  45: 'tomMid',
  47: 'tomMid',
  48: 'tomHigh',
  50: 'tomHigh',
  49: 'crash',
  52: 'crash2',
  57: 'crash2',
  51: 'ride',
  53: 'ride',
  59: 'ride',
  54: 'tambourine',
  55: 'splash',
  56: 'cowbell',
  69: 'shaker',
  70: 'shaker',
  82: 'shaker'
}

export interface MidiNote {
  tick: number
  channel: number
  note: number
  velocity: number
}

export interface MidiFile {
  format: number
  ticksPerQuarter: number
  notes: MidiNote[]
  timeSignature: TimeSignature | null
}

export interface MidiDetails {
  bpm?:number
  meter?:string
  words:{tick:number;text:string}[]
  notes:(MidiNote & {duration:number;track:number})[]
}
export function parseMidi(input: ArrayBuffer | Uint8Array, details?:MidiDetails): MidiFile {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const str = (at: number): string => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 14 || str(0) !== 'MThd') throw new MidiError('Not a MIDI file')
  const headerLength = view.getUint32(4)
  const format = view.getUint16(8)
  const trackCount = view.getUint16(10)
  const division = view.getUint16(12)
  if (format > 1) throw new MidiError('MIDI format 2 (independent patterns) is not supported; save as format 0 or 1')
  if (division & 0x8000) throw new MidiError('MIDI files timed in SMPTE frames are not supported')
  if (division === 0) throw new MidiError('MIDI file has no timing resolution')

  const notes: MidiNote[] = []
  let timeSignature: TimeSignature | null = null
  let pos = 8 + headerLength

  for (let tr = 0; tr < trackCount && pos + 8 <= bytes.length; tr++) {
    const id = str(pos)
    const length = view.getUint32(pos + 4)
    const start = pos + 8
    const end = Math.min(bytes.length, start + length)
    pos = start + length
    if (id !== 'MTrk') continue

    let p = start
    let tick = 0
    const active=new Map<number,MidiDetails['notes'][number]>()
    let status = 0
    const varLen = (): number => {
      let v = 0
      for (let i = 0; i < 4; i++) {
        if (p >= end) throw new MidiError('MIDI file is cut short')
        const b = bytes[p++]
        v = (v << 7) | (b & 0x7f)
        if (!(b & 0x80)) return v
      }
      throw new MidiError('MIDI file is damaged (bad length)')
    }

    while (p < end) {
      tick += varLen()
      if (p >= end) break
      let b = bytes[p]
      if (b & 0x80) {
        p++
        if (b < 0xf0) status = b
      } else {
        // Running status: reuse the previous status byte.
        if (!status) throw new MidiError('MIDI file is damaged (missing status)')
        b = status
      }
      if (b === 0xff) {
        const type = bytes[p++]
        const len = varLen()
        if(p+len>end)throw new MidiError('Incomplete MIDI event')
        if(details){
          if(type===0x58 && len>=2){
            const meter=bytes[p]+'/'+2**bytes[p+1]
            if(details.meter && meter!==details.meter)throw new MidiError('Split mixed meters before importing.')
            details.meter=meter
          }
          if(type===0x51 && len===3 && !details.bpm)details.bpm=60000000/(bytes[p]*65536+bytes[p+1]*256+bytes[p+2])
          if(type===5)details.words.push({tick,text:new TextDecoder().decode(bytes.subarray(p,p+len))})
        }
        if (type === 0x58 && len >= 2 && !timeSignature) {
          const sig = `${bytes[p]}/${2 ** bytes[p + 1]}` as TimeSignature
          if (TIME_SIGNATURES.includes(sig)) timeSignature = sig
        }
        p += len
        if (type === 0x2f) break
        continue
      }
      if (b === 0xf0 || b === 0xf7) {
        const size=varLen()
        p += size
        continue
      }
      const kind = b & 0xf0
      const channel = b & 0x0f
      const dataBytes = kind === 0xc0 || kind === 0xd0 ? 1 : 2
      const d1 = bytes[p]
      const d2 = bytes[p + 1]
      p += dataBytes
      if(p>end)throw new MidiError('Incomplete MIDI note')
      if(details && channel!==9 && (kind===0x80||kind===0x90)){
        const id=128*channel+d1,prev=active.get(id)
        if(prev)prev.duration=Math.max(1,tick-prev.tick)
        active.delete(id)
        if(kind===0x90 && d2>0){
          const note={tick,channel,note:d1,velocity:d2,duration:division,track:tr}
          active.set(id,note)
          details.notes.push(note)
        }
      }
      if (kind === 0x90 && d2 > 0) notes.push({ tick, channel, note: d1, velocity: d2 })
    }
  }
  notes.sort((a, b) => a.tick - b.tick)
  return { format, ticksPerQuarter: division, notes, timeSignature }
}

export interface MidiImport {
  pattern: Pattern
  /** Notes placed on the grid. */
  placed: number
  /** Notes with no matching kit piece. */
  unmapped: number
  /** Notes past the longest pattern length. */
  truncated: number
  timeSignature: TimeSignature | null
}

/** Turns a MIDI file into a pattern on `groove`'s grid. */
export function midiToPattern(
  file: MidiFile,
  groove: Pick<Groove, 'timeSignature' | 'stepsPerBeat'>,
  maxBars = MAX_PART_BARS
): MidiImport {
  const perBar = stepsPerBar(groove)
  // The counted beat: a quarter note in 2/4, 3/4, 4/4; an eighth note in 6/8, 12/8.
  const beatTicks = groove.timeSignature.endsWith('/8') ? file.ticksPerQuarter / 2 : file.ticksPerQuarter
  const stepTicks = beatTicks / groove.stepsPerBeat
  const usesDrumChannel = file.notes.some((n) => n.channel === 9)
  const candidates = file.notes.filter((n) => !usesDrumChannel || n.channel === 9)

  let unmapped = 0
  let truncated = 0
  const placed: { step: number; instrument: InstrumentId; velocity: number }[] = []
  for (const n of candidates) {
    const instrument = GM_DRUM_MAP[n.note]
    if (!instrument) {
      unmapped++
      continue
    }
    const step = Math.round(n.tick / stepTicks)
    if (step >= perBar * maxBars) {
      truncated++
      continue
    }
    placed.push({ step, instrument, velocity: n.velocity / 127 })
  }
  if (placed.length === 0) {
    throw new MidiError(
      candidates.length === 0 ? 'The MIDI file has no notes' : 'None of the notes are General MIDI drum sounds'
    )
  }

  const last = Math.max(...placed.map((p) => p.step))
  const bars = Math.min(maxBars, Math.floor(last / perBar) + 1)
  const byInstrument = new Map<InstrumentId, number[]>()
  for (const p of placed) {
    const row = byInstrument.get(p.instrument) ?? new Array(perBar * bars).fill(0)
    row[p.step] = Math.max(row[p.step], Math.round(p.velocity * 100) / 100)
    byInstrument.set(p.instrument, row)
  }
  const tracks: Track[] = [...byInstrument].map(([instrument, steps]) => ({ instrument, minIntensity: 1, maxIntensity: 5, steps }))
  return { pattern: { bars, tracks }, placed: placed.length, unmapped, truncated, timeSignature: file.timeSignature }
}
