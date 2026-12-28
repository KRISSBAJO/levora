import type { PlayEvent, PlayMessage, PlayState } from '@shared/remote'
import type { AudioEngine } from '../audio/engine'
import { bridge } from '../bridge'

/**
 * Phones and iPads played as instruments. The drums sound from anywhere in
 * Levora; the keys belong to Keys Studio, which says when it is open.
 */
type Player = (event: PlayEvent, from: string) => void
let keys: Player | null = null
let drums: ((id: Extract<PlayEvent, { kind: 'hit' }>['id'], velocity: number) => void) | null = null
let state: PlayState = { keys: null, kit: '', latency: 0 }

export function tellPhones(patch: Partial<PlayState>): void {
  const next = { ...state, ...patch }
  if (JSON.stringify(next) === JSON.stringify(state)) return
  state = next
  bridge.publishPlay(state)
}

/** Keys Studio takes the notes while it is open. */
export function keysFromPhones(player: Player): () => void {
  keys = player
  return () => {
    if (keys !== player) return
    keys = null
    tellPhones({ keys: null })
  }
}

/** Drum Studio lights the piece that was hit; without it the engine plays alone. */
export function drumsFromPhones(player: NonNullable<typeof drums>): () => void {
  drums = player
  return () => {
    if (drums === player) drums = null
  }
}

export function connectPhones(engine: AudioEngine): () => void {
  const off = bridge.onRemotePlay(({ from, event }: PlayMessage) => {
    if (event.kind === 'hit') {
      if (drums) drums(event.id, event.velocity)
      else void engine.audition(event.id, event.velocity)
    } else keys?.(event, from)
  })
  const offStatus = engine.subscribe((s) => tellPhones({ kit: s.kitName, latency: s.outputLatencyMs + 5 }))
  const s = engine.getStatus()
  tellPhones({ kit: s.kitName, latency: s.outputLatencyMs + 5 })
  return () => {
    off()
    offStatus()
  }
}
