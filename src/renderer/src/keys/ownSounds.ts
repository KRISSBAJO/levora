/** The player's own recordings as keyboard sounds, kept in this app and handed to the audio engine. */
import { useSyncExternalStore } from 'react'
import { isOwn, type HandSound } from '@shared/band/handKeys'
import type { OwnSound } from '../audio/ownSound'
import type { HandPart } from '@shared/band/handPart'
import { libraryStore } from '../drum/libraryStore'
import { KEYS_STORE } from './store'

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
/** Heard before they are kept, in place of any kept under the same name. */
export const tryOwnSounds = (tried: readonly OwnSound[]): void => engine?.setOwnSounds([...tried, ...sounds.filter((s) => !tried.some((t) => t.id === s.id))])
export const tryOwnSound = (s: OwnSound | null): void => tryOwnSounds(s ? [s] : [])
export const getOwnSounds = (): readonly OwnSound[] => sounds

/** Keeps the recordings a pack brought. What is here already stays as it is. Returns what was new. */
export async function keepPackSounds(from: readonly OwnSound[]): Promise<string[]> {
  const fresh = from.filter((f) => !sounds.some((s) => s.id === f.id))
  const kept: string[] = []
  try {
    for (const s of fresh) {
      await store.set(s.id, s)
      kept.push(s.id)
    }
  } catch (err) {
    for (const id of kept) await store.delete(id).catch(() => undefined)
    throw err
  }
  if (fresh.length) set([...fresh, ...sounds])
  return kept
}
/** Takes a pack's recordings away, except any that `used` says are still played. */
export async function dropPackSounds(pack: string, used: (id: string) => boolean): Promise<void> {
  for (const s of sounds.filter((x) => x.pack === pack && !used(x.id))) await removeOwnSound(s.id)
}

/** Whether a keys scene, or a recorded part, plays this sound. */
export const soundInUse = (id: string, parts: readonly HandPart[]): boolean =>
  ((localStorage.getItem(KEYS_STORE) ?? '') + JSON.stringify(parts.map((p) => p.scenes))).includes(`"${id}"`)

export const ownName = (id: HandSound): string => sounds.find((s) => s.id === id)?.name ?? 'Missing sound'
export const useOwnSounds = (): OwnSound[] => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => sounds)
