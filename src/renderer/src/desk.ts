/** Hands what this window keeps to a backup, and puts it back after a restore. See shared/desk. */
import { packSound, unpackSound, type OwnSound } from '@shared/band/ownSounds'
import { isDeskKey, readDesk, type DeskData } from '@shared/desk'
import type { HandPart } from '@shared/band/handPart'
import type { LevoraBridge } from '@shared/types'
import { libraryStore } from './drum/libraryStore'

const parts = libraryStore<HandPart>('parts')
const sounds = libraryStore<OwnSound>('sounds')
const deskKeys = (): string[] => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(isDeskKey).sort()

export async function gatherDesk(): Promise<string> {
  const data: DeskData = { local: Object.fromEntries(deskKeys().map((k) => [k, localStorage.getItem(k)!])), parts: await parts.all(), sounds: [] }
  for (const s of await sounds.all()) {
    // One that cannot be read must not cost the church the whole backup.
    try {
      data.sounds.push(packSound(s))
    } catch {
      continue
    }
    // Someone may be playing: never hold up their keys for long.
    await new Promise((r) => setTimeout(r))
  }
  return JSON.stringify(data)
}

/** Makes everything here as it was in the backup. Safe to run again if it was cut short. */
export async function applyDesk(text: string): Promise<void> {
  const desk = readDesk(text)
  const made = desk.sounds.map((s) => {
    const sound = unpackSound(s)
    if (!sound) throw new Error('A sound in this backup is damaged.')
    return sound
  })
  const theirs = desk.parts.filter((p): p is HandPart => typeof (p as HandPart | null)?.id === 'string')
  // New things first, so running out of room leaves the old ones in place.
  for (const s of made) await sounds.set(s.id, s)
  for (const p of theirs) await parts.set(p.id, p)
  for (const s of await sounds.all()) if (!made.some((m) => m.id === s.id)) await sounds.delete(s.id)
  for (const p of await parts.all()) if (!theirs.some((t) => t.id === p.id)) await parts.delete(p.id)
  for (const k of deskKeys()) if (!(k in desk.local)) localStorage.removeItem(k)
  for (const [k, v] of Object.entries(desk.local)) localStorage.setItem(k, v)
}

/** Before anything is drawn: finishes a restore, if Levora has just restarted for one. */
export async function openDesk(bridge: LevoraBridge): Promise<void> {
  bridge.onDeskWanted?.(gatherDesk)
  const waiting = await bridge.takeRestoredDesk?.()
  if (!waiting) return
  let problem = ''
  try {
    await applyDesk(waiting)
  } catch (err) {
    problem = (err as Error).message || 'Unknown error'
  }
  await bridge.restoredDeskDone?.(problem)
}
