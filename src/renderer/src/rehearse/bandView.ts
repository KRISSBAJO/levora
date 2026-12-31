/**
 * Where everyone stands in the rehearsal room, as a share of its width: shared
 * by the 3D picture and by the buttons that lie over it.
 */
import type { BandNote } from '../audio/engine'

export type PlayerId = BandNote['who']
export const PLACES: { id: PlayerId; name: string; at: number }[] = [
  { id: 'organ', name: 'Organ', at: 0.085 },
  { id: 'keys', name: 'Keys', at: 0.215 },
  { id: 'bass', name: 'Bass', at: 0.318 },
  { id: 'guitar', name: 'Guitar', at: 0.682 },
  { id: 'sax', name: 'Sax', at: 0.768 },
  { id: 'trumpet', name: 'Trumpet', at: 0.86 },
  { id: 'percussion', name: 'Percussion', at: 0.95 }
]
