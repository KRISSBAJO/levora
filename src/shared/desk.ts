/**
 * What Levora's window keeps for itself, apart from the library: recorded
 * parts, the player's own sounds, Keys Studio scenes, edited words, screen
 * looks and band drafts. A backup carries it beside the library.
 */
import type { PackedSound } from './band/ownSounds'

export interface DeskData {
  /** Small things kept by name. */
  local: Record<string, string>
  parts: unknown[]
  sounds: PackedSound[]
}
export interface DeskCounts {
  parts: number
  sounds: number
  scenes: number
}

/** Local sign-in profiles hold password hashes, so they never go into a file. The rest is the browser preview's own library. */
const LEFT_OUT = ['levora.operator.', 'levora.settings', 'levora.library', 'levora.customGrooves', 'levora.history', 'levora.moment']
export const isDeskKey = (key: string): boolean => /^levora[.-]/.test(key) && !LEFT_OUT.some((k) => key.startsWith(k))

/** Reads a desk out of a backup. Throws if it is not whole. */
export function readDesk(text: string): DeskData {
  const d = JSON.parse(text) as Partial<DeskData> | null
  if (!d || typeof d.local !== 'object' || !d.local || !Array.isArray(d.parts) || !Array.isArray(d.sounds)) throw new Error('The backup file is damaged.')
  const local = Object.fromEntries(Object.entries(d.local).filter(([k, v]) => isDeskKey(k) && typeof v === 'string'))
  return { local, parts: d.parts, sounds: d.sounds }
}

export function countDesk(d: DeskData): DeskCounts {
  let scenes = 0
  try {
    const { mine } = JSON.parse(d.local['levora.keysStudio'] ?? '{}')
    if (Array.isArray(mine)) scenes = mine.length
  } catch {
    /* counted as none */
  }
  return { parts: d.parts.length, sounds: d.sounds.length, scenes }
}
