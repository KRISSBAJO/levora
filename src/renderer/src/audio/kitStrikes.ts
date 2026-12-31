import type { InstrumentId } from '@shared/kit'
import type { AudioEngine } from './engine'

/** The 3D kit's pieces, and the drum each one plays when tapped. */
export const kitVoices: Record<string, InstrumentId> = {
  kick:'kick', snare:'snare', high:'tomHigh', mid:'tomMid', floor:'tomFloor',
  hat:'hatClosed', ride:'ride', crash:'crash', splash:'splash'
}
const pieces: Record<string,string> = {
  ...Object.fromEntries(Object.entries(kitVoices).map(([key,id]) => [id,key])),
  hatPedal:'hat', hatOpen:'hat', crash2:'crash', rim:'snare'
}

/** The 3D piece a drum belongs to, if the kit shows it. */
export const pieceOf = (id: InstrumentId): string | undefined => pieces[id]

/**
 * Reports each drum the moment it is heard, not when it was scheduled. Panic and Stop cancel
 * what is waiting. `ahead` hears of it early, so a stick can be on its way.
 */
export function followKit(engine: Pick<AudioEngine,'onDrumHit'>, strike: (piece: string, strength: number, open: boolean) => void, silence: () => void,
  ahead?: (piece: string, delay: number) => void): () => void {
  const pending = new Set<number>()
  const clear = () => {
    pending.forEach(id => window.clearTimeout(id))
    pending.clear()
    silence()
  }
  const release = engine.onDrumHit((id, delay, strength) => {
    if (!id) return clear()
    const piece = pieces[id]
    if (!piece) return
    ahead?.(piece, delay)
    const timer = window.setTimeout(() => { pending.delete(timer); strike(piece, strength, id === 'hatOpen') }, delay)
    pending.add(timer)
  })
  return () => { release(); clear() }
}
