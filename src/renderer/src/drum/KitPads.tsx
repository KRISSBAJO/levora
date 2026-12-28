import { useState, type DragEvent, type PointerEvent } from 'react'
import { DRUM_COLOURS, DRUM_PICTURES } from '@shared/drumPictures'
import { INSTRUMENTS, type InstrumentId, type Kit } from '@shared/kit'

/** Keys that play each piece in the Drum Studio. */
export const PLAY_KEYS: Record<InstrumentId, string> = {
  hatClosed: 'Q',
  hatOpen: 'W',
  hatPedal: 'A',
  snare: 'S',
  rim: 'D',
  kick: 'X',
  tomHigh: 'F',
  tomMid: 'G',
  tomFloor: 'H',
  crash: 'E',
  splash: 'R',
  crash2: 'T',
  ride: 'Y',
  cowbell: 'J',
  tambourine: 'K',
  shaker: 'L'
}

export const NAME = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.name])) as Record<InstrumentId, string>
/** Short enough for a pad. */
const SHORT: Partial<Record<InstrumentId, string>> = {
  rim: 'Rim', hatClosed: 'Closed hat', hatOpen: 'Open hat', hatPedal: 'Hat pedal', tomMid: 'Mid tom'
}
const ORDER: InstrumentId[] = [
  'kick', 'snare', 'rim', 'tomHigh', 'tomMid', 'tomFloor', 'hatClosed', 'hatOpen',
  'hatPedal', 'crash', 'crash2', 'ride', 'splash', 'cowbell', 'tambourine', 'shaker'
]

interface Props {
  kit: Kit
  selected: InstrumentId
  /** Pieces that were just hit, for the flash. */
  hits: Partial<Record<InstrumentId, number>>
  onHit(id: InstrumentId, velocity: number): void
  onDrop(id: InstrumentId, e: DragEvent): void
}

/** Every piece of the kit as a picture: tap to hear and choose it, drop WAV files on it to change its sound. */
export function KitPads({ kit, selected, hits, onHit, onDrop }: Props) {
  const [over, setOver] = useState<InstrumentId | null>(null)
  return (
    <div className="ds-pads" role="group" aria-label="Drum kit">
      {ORDER.map((id) => {
        const own = kit.instruments[id].layers.reduce((n, l) => n + l.samples.length, 0)
        return (
          <button
            key={id}
            type="button"
            aria-label={`${NAME[id]}, ${own ? `${own} sound${own === 1 ? '' : 's'} of your own` : 'built-in sound'}`}
            title={`${NAME[id]} (key ${PLAY_KEYS[id]})`}
            aria-pressed={selected === id}
            data-hit={hits[id] !== undefined}
            data-over={over === id}
            // On the way down, so it answers like a drum. Enter and Space arrive as a click with no pointer.
            onPointerDown={(e) => e.button === 0 && onHit(id, velocityFrom(e))}
            onClick={(e) => e.detail === 0 && onHit(id, 0.85)}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'copy'
              setOver(id)
            }}
            onDragLeave={() => setOver((d) => (d === id ? null : d))}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              onDrop(id, e)
            }}
          >
            <DrumPicture id={id} />
            <span>{SHORT[id] ?? NAME[id]}</span>
            <kbd aria-hidden="true">{PLAY_KEYS[id]}</kbd>
            {own > 0 && <i aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}

/** Louder in the middle of a pad, softer at the edge. */
function velocityFrom(e: PointerEvent<HTMLElement>): number {
  const r = e.currentTarget.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return 0.85
  const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2)
  const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2)
  return Math.round((1 - Math.min(1, Math.hypot(dx, dy)) * 0.5) * 100) / 100
}

/* ---------- pictures, in the colours of the 3D kit ---------- */

export function DrumPicture({ id }: { id: InstrumentId }) {
  return <svg viewBox="0 0 80 60" aria-hidden="true" className="drum-picture" dangerouslySetInnerHTML={{ __html: DRUM_PICTURES[id] }} />
}

/** The colours the pictures share. Once per page. */
export function PictureColours() {
  return <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }} dangerouslySetInnerHTML={{ __html: DRUM_COLOURS }} />
}
