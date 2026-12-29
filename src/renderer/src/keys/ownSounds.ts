/** The player's own recordings as keyboard sounds, kept in this app and handed to the audio engine. */
import { useSyncExternalStore } from 'react'
import { isOwn, type HandSound } from '@shared/band/handKeys'
import type { OwnSound } from '../audio/ownSound'
import { libraryStore } from '../drum/libraryStore'

export const MOST_OWN = 48
const store = libraryStore<OwnSound>('sounds')
let sounds: OwnSound[] = []
let engine: { setOwnSounds(s: readonly OwnSound[]): void } | null = null
const listeners = new Set<() => void>()
function set(next: OwnSound[]): void {
  sounds = next
  engine?.setOwnSounds(next)
  for (const l of listeners) l()
}
const good = (s: OwnSound): boolean => isOwn(s?.id) && typeof s.name === 'string' && Array.isArray(s.takes) && s.takes.length > 0 && s.takes.every((t) => Number.isFinite(t.midi) && t.rate > 0 && t.data?.[0]?.length > 0)

export async function loadOwnSounds(to: NonNullable<typeof engine>): Promise<void> {
  engine = to
  try {
    set((await store.all()).filter(good).sort((a, b) => b.made.localeCompare(a.made)))
  } catch {
    /* Nothing kept can be read; new ones still play until the app closes. */
  }
}
/** Keeps a sound, and plays it from the next key. */
export async function keepOwnSound(s: OwnSound): Promise<void> {
  await store.set(s.id, s)
  set([s, ...sounds.filter((x) => x.id !== s.id)])
}
export async function removeOwnSound(id: string): Promise<void> {
  await store.delete(id)
  set(sounds.filter((s) => s.id !== id))
}
/** Heard before it is kept. */
export const tryOwnSound = (s: OwnSound | null): void => engine?.setOwnSounds(s ? [s, ...sounds] : sounds)

export const ownName = (id: HandSound): string => sounds.find((s) => s.id === id)?.name ?? 'Missing sound'
export const useOwnSounds = (): OwnSound[] => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => sounds)
