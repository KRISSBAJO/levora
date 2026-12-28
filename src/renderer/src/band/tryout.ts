/** Short examples of each musician, played through its own mixer channel. */
import { bassBar, styleFor } from '@shared/band/bass'
import { parseChord, parseChordLine } from '@shared/band/harmony'
import { keysBar, soundFor } from '@shared/band/keys'
import { organBar, organStyleFor } from '@shared/band/organ'
import { percussionBar } from '@shared/band/percussion'
import type { Musician } from '@shared/band/coordination'
import type { BandSettings } from '@shared/band/settings'
import type { AudioEngine } from '../audio/engine'

const BEAT = 60 / 84
const KICK = [{ step: 0, velocity: 0.95 }, { step: 6, velocity: 0.6 }, { step: 10, velocity: 0.8 }]
/** Held, building, then a fill and an ending. */
const partOf = (bar: number, bars: number) => (bar === bars - 1 ? 'ending' : bar === bars - 2 ? 'fill' : 'mainA')

/** Schedules the example and returns how long it lasts, in seconds. */
export function playExample(who: Musician, band: BandSettings, engine: AudioEngine): number {
  const t0 = engine.now() + 0.1
  if (who === 'bass') {
    const chords = parseChordLine('G | C | D | G')
    const style = styleFor(band.bass.style, 'worship')
    chords.forEach((_, bar) => {
      const notes = bassBar({
        chords, barIndex: bar, beatsPerBar: 4, stepsPerBeat: 4, swing: 0, kick: KICK, style, intensity: 3,
        part: bar === chords.length - 1 ? 'ending' : 'mainA', nextChord: chords[bar + 1]?.[0] ?? parseChord('G'), seed: bar
      })
      for (const n of notes) engine.playBass({ midi: n.midi, duration: n.length * BEAT, velocity: n.velocity, tone: n.tone, slideFrom: n.slideFrom }, t0 + (bar * 4 + n.at) * BEAT)
    })
    return chords.length * 4 * BEAT
  }
  if (who === 'keys') {
    const { keys } = band
    const chords = parseChordLine('G | Em | C | D | G')
    let prevVoicing: number[] = []
    let pushedIn = false
    chords.forEach((_, bar) => {
      const k = keysBar({
        chords, barIndex: bar, beatsPerBar: 4, sound: soundFor(keys.sound, 'worship'), padUnder: keys.padUnder, intensity: [1, 2, 3, 3, 4][bar],
        part: partOf(bar, chords.length), nextChord: chords[bar + 1]?.[0] ?? null, bassOn: band.bass.on, prevVoicing, pushedIn, seed: bar
      })
      prevVoicing = k.voicing
      pushedIn = k.pushed
      for (const n of k.notes) engine.playKeys({ midi: n.midi, duration: n.length * BEAT, velocity: n.velocity, voice: n.voice, swell: n.swell }, t0 + (bar * 4 + n.at) * BEAT)
    })
    return (chords.length * 4 + 1) * BEAT
  }
  if (who === 'organ') {
    const { organ } = band
    const chords = parseChordLine('Ab | Fm7 | Db Eb | Eb7 | Ab')
    const style = organStyleFor(organ.style, 'praise')
    let prevVoicing: number[] = []
    chords.forEach((_, bar) => {
      const o = organBar({
        chords, barIndex: bar, beatsPerBar: 4, style, intensity: [2, 3, 4, 4, 3][bar], part: partOf(bar, chords.length),
        nextChord: chords[bar + 1]?.[0] ?? null, bassOn: band.bass.on, prevVoicing, rotary: organ.rotary, seed: bar
      })
      prevVoicing = o.voicing
      engine.setRotary(o.rotary, t0 + bar * 4 * BEAT)
      for (const n of o.notes) engine.playOrgan({ midi: n.midi, duration: n.length * BEAT, velocity: n.velocity, drawbars: organ.drawbars, swell: n.swell }, t0 + (bar * 4 + n.at) * BEAT)
    })
    return (chords.length * 4 + 1) * BEAT
  }
  const { percussion } = band
  const parts = ['mainA', 'mainA', 'mainB', 'fill', 'ending'] as const
  parts.forEach((part, bar) => {
    const hits = percussionBar({
      barIndex: bar, beatsPerBar: 4, compound: false, swing: 0, ensemble: percussion.ensemble, drums: percussion.drums, levels: percussion.levels,
      intensity: [2, 3, 4, 4, 4][bar], part, seed: bar
    })
    for (const h of hits) engine.playPerc({ sound: h.sound, velocity: h.velocity, pitch: h.pitch, bend: h.bend }, t0 + (bar * 4 + h.at) * 0.6)
  })
  return (parts.length * 4 + 1) * 0.6
}
