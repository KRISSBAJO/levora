/**
 * A pack: drum kits, grooves and keys sounds under one cover, added or taken
 * away together. Pure data and rules, shared by the app and its storage.
 *
 * What a pack brings is saved as ordinary kits and grooves, with ids that say
 * which pack they came from. Anything the church has changed since is theirs:
 * it is never overwritten and never removed.
 */
import { isOwn } from '../band/handKeys'
import { readScene, type HandScene } from '../band/handPanel'
import { sanitizeGroove, type Groove } from '../groove'
import { isBuiltIn, sanitizeKit, type Kit } from '../kit'

export const MOODS = ['Prayer', 'Worship', 'High Praise', 'African', 'Christmas'] as const
export type Mood = (typeof MOODS)[number]
/** Pictures a pack can have on its cover. */
export const COVERS = 16

export interface PackSound {
  id: string
  name: string
  scene: HandScene
}
export interface Pack {
  id: string
  version: number
  name: string
  about: string
  mood: Mood
  cover: number
  maker: string
  /** What the keys and bass play while the pack is heard, one chord a bar. */
  chords: string
  kits: Kit[]
  grooves: Groove[]
  sounds: PackSound[]
  /** The maker's own recordings those sounds play. The recordings themselves are only in the file. */
  voices?: PackVoice[]
}
export interface PackVoice {
  id: string
  name: string
}

/** A pack on this computer: added from the store or a file, or made here. */
export interface PackRecord {
  id: string
  state: 'added' | 'made'
  /** The pack as it was added, so later changes to its parts can be told apart. */
  pack: Pack
  /** Recordings that came with it and were not here before. */
  brought: string[]
  at: string
}

export const PACK_PREFIX = 'pack:'
/** Packs that come with Levora. No file can claim one of these ids. */
export const STORE_PREFIX = 'levora-'
export const isFromPack = (id: string): boolean => id.startsWith(PACK_PREFIX)
export const partId = (pack: string, part: string): string => `${PACK_PREFIX}${pack}:${part}`

export const MOST = { kits: 8, grooves: 40, sounds: 24, voices: 24 } as const
export type Kind = 'bundle' | 'kits' | 'grooves' | 'keys'
export function kindOf(p: Pick<Pack, 'kits' | 'grooves' | 'sounds'>): Kind {
  const has = [p.kits.length > 0, p.grooves.length > 0, p.sounds.length > 0]
  if (has.filter(Boolean).length !== 1) return 'bundle'
  return has[0] ? 'kits' : has[1] ? 'grooves' : 'keys'
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const text = (v: unknown, most: number, or = ''): string => (typeof v === 'string' && v.trim() ? v.trim().slice(0, most) : or)
const list = (v: unknown, most: number): unknown[] => (Array.isArray(v) ? v.slice(0, most) : [])
const slug = (v: unknown): string => (typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(v) ? v : '')

/** Validates an untrusted pack. Every part gets an id of this pack, whatever the file says. */
export function sanitizePack(input: unknown): Pack {
  const s = obj(input)
  const id = slug(s.id)
  if (!id) throw new Error('This pack has no id.')
  const pack: Pack = {
    id,
    version: Number.isInteger(s.version) && (s.version as number) > 0 ? (s.version as number) : 1,
    name: text(s.name, 60, 'Untitled pack'),
    about: text(s.about, 200),
    mood: MOODS.includes(s.mood as Mood) ? (s.mood as Mood) : 'Worship',
    cover: Number.isInteger(s.cover) && (s.cover as number) >= 0 && (s.cover as number) < COVERS ? (s.cover as number) : 0,
    maker: text(s.maker, 60),
    chords: text(s.chords, 200, 'G | Em | C | D'),
    kits: [],
    grooves: [],
    sounds: []
  }
  const used = new Set<string>()
  // A part keeps its own short name if it has a sensible one, so a newer version of a pack lines up with the old.
  const name = (raw: unknown, kind: string, n: number): string => {
    const own = slug(String(raw ?? '').split(':').pop())
    let part = own || `${kind}-${n + 1}`
    while (used.has(part)) part = `${kind}-${n + 1}-${used.size}`
    used.add(part)
    return partId(id, part)
  }
  list(s.kits, MOST.kits).forEach((k, n) => {
    const { updatedAt: _, ...kit } = sanitizeKit({ ...obj(k), id: name(obj(k).id, 'kit', n) })
    pack.kits.push(kit)
  })
  list(s.grooves, MOST.grooves).forEach((g, n) => {
    const { updatedAt: _, ...groove } = sanitizeGroove({ ...obj(g), id: name(obj(g).id, 'groove', n) })
    pack.grooves.push(groove)
  })
  const voices = new Map<string, PackVoice>()
  for (const v of list(s.voices, MOST.voices)) {
    const own = obj(v).id
    if (isOwn(own)) voices.set(own, { id: own, name: text(obj(v).name, 40, 'My sound') })
  }
  list(s.sounds, MOST.sounds).forEach((x, n) => {
    const read = readScene(obj(x).scene)
    // A layer with a recording that is not in the pack would be silent.
    const scene = read && { ...read, layers: read.layers.map((l) => (l && isOwn(l.sound) && !voices.has(l.sound) ? null : l)) }
    if (!scene || !scene.layers.some(Boolean)) return
    const title = text(obj(x).name, 40, `Sound ${n + 1}`)
    pack.sounds.push({ id: name(obj(x).id, 'sound', n), name: title, scene: { ...scene, name: title } })
  })
  const played = new Set<string>(pack.sounds.flatMap((x) => x.scene.layers.flatMap((l) => (l ? [l.sound] : []))))
  const needed = [...voices.values()].filter((v) => played.has(v.id))
  if (needed.length) pack.voices = needed
  return pack
}

export function sanitizeRecord(input: unknown): PackRecord {
  const s = obj(input)
  const pack = sanitizePack(s.pack)
  return {
    id: pack.id,
    state: s.state === 'made' ? 'made' : 'added',
    pack,
    brought: list(s.brought, 2000).filter((x): x is string => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x)),
    at: text(s.at, 40, new Date(0).toISOString())
  }
}

/* ---------- adding and removing ---------- */

export interface Shelf {
  kits: Kit[]
  grooves: Groove[]
}
const plain = (v: object): string => JSON.stringify({ ...v, updatedAt: undefined })
const sameKit = (a: Kit, b: Kit): boolean => plain(sanitizeKit(a)) === plain(sanitizeKit(b))
const sameGroove = (a: Groove, b: Groove): boolean => plain(sanitizeGroove(a)) === plain(sanitizeGroove(b))

/** Parts of a pack that are here but no longer as the pack brought them. */
export function changedParts(pack: Pack, have: Shelf): string[] {
  return [
    ...pack.kits.filter((k) => have.kits.some((h) => h.id === k.id && !sameKit(h, k))).map((k) => k.id),
    ...pack.grooves.filter((g) => have.grooves.some((h) => h.id === g.id && !sameGroove(h, g))).map((g) => g.id)
  ]
}
/** Parts of a pack that are not here. */
export const missingParts = (pack: Pack, have: Shelf): string[] => {
  const here = new Set([...have.kits, ...have.grooves].map((x) => x.id))
  return [...pack.kits, ...pack.grooves].map((x) => x.id).filter((id) => !here.has(id))
}

/** What to save to add a pack, or bring it up to date from `old`. */
export function planAdd(pack: Pack, have: Shelf, old: Pack | null): Shelf & { drop: Shelf; kept: string[] } {
  // Theirs: here already, and not simply what the earlier version brought.
  const kept = changedParts(old ?? pack, have).concat(old ? changedParts(pack, have).filter((id) => ![...old.kits, ...old.grooves].some((x) => x.id === id)) : [])
  const now = new Set([...pack.kits, ...pack.grooves].map((x) => x.id))
  const gone = old ? planRemove(old, have) : { kits: [], grooves: [] }
  return {
    kits: pack.kits.filter((k) => !kept.includes(k.id)),
    grooves: pack.grooves.filter((g) => !kept.includes(g.id)),
    drop: { kits: gone.kits.filter((k) => !now.has(k.id)), grooves: gone.grooves.filter((g) => !now.has(g.id)) },
    kept
  }
}

/** What to delete to take a pack away. Changed parts stay. */
export function planRemove(pack: Pack, have: Shelf): Shelf & { kept: string[] } {
  const kept = changedParts(pack, have)
  const missing = missingParts(pack, have)
  const goes = (x: { id: string }): boolean => !kept.includes(x.id) && !missing.includes(x.id)
  return { kits: pack.kits.filter(goes), grooves: pack.grooves.filter(goes), kept }
}

/** Kits and grooves made here: not Levora's own, nor exactly as a pack brought them. */
export function ownWork(have: Shelf, records: PackRecord[]): Shelf {
  const added = records.filter((r) => r.state === 'added')
  const kits = added.flatMap((r) => r.pack.kits)
  const grooves = added.flatMap((r) => r.pack.grooves)
  return {
    kits: have.kits.filter((k) => !isBuiltIn(k) && !kits.some((p) => p.id === k.id && sameKit(p, k))),
    grooves: have.grooves.filter((g) => !g.id.startsWith('builtin:') && !grooves.some((p) => p.id === g.id && sameGroove(p, g)))
  }
}
