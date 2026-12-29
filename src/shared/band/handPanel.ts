/**
 * The Keys Studio performance panel: eight layers of sound, where on the
 * keyboard each one plays, and the scenes that hold them. Pure data.
 */
import { HAND_SOUNDS, isOwn, type HandSound } from './handKeys'
import { SHAPES, madeShape, type Shape } from './synthPatches'
import { ALL_STOPS, madeStops } from './stops'
import { MOVES, PATTERNS, type MoveId, type PatternId } from './handPlay'

export const LAYERS = 8
export type Zone = 'all' | 'low' | 'high'

export interface HandLayer extends Shape {
  sound: HandSound
  /** 0–1. */
  level: number
  /** The whole keyboard, or only below or above the split. */
  zone: Zone
  octave: -1 | 0 | 1
  /** Comes in as the big knob is turned up. */
  rise: boolean
  /** Effects, 0–1 each: reverb, echo in time with the song, stereo width, and analogue-style warmth. */
  space: number
  echo: number
  width: number
  warmth: number
  move: MoveId
  /** Plays the held keys in time by itself. */
  pattern: PatternId
  /** The organ's ranks that are on, a bit for each. */
  stops: number
}
export const EFFECTS = ['space', 'echo', 'width', 'warmth'] as const
export type Effect = (typeof EFFECTS)[number]

export type SceneId = 'prayer' | 'verse' | 'chorus' | 'finish'
export const SCENES: { id: SceneId; name: string }[] = [
  { id: 'prayer', name: 'Prayer' },
  { id: 'verse', name: 'Verse' },
  { id: 'chorus', name: 'Chorus' },
  { id: 'finish', name: 'Big Finish' }
]

export interface HandScene {
  layers: (HandLayer | null)[]
  /** 0 soft and warm, 1 full and bright. */
  knob: number
  /** The ready-made or saved sound it came from. */
  name?: string
}

export type Touch = 'light' | 'medium' | 'firm'
export const TOUCHES: { id: Touch; name: string; about: string }[] = [
  { id: 'light', name: 'Light', about: 'Loud notes come easily' },
  { id: 'medium', name: 'Medium', about: 'Just as your keyboard sends it' },
  { id: 'firm', name: 'Firm', about: 'More room to play softly' }
]
/** A key's velocity (0–1) as the chosen touch hears it. */
export const touched = (velocity: number, touch: Touch): number => velocity ** (touch === 'light' ? 0.62 : touch === 'firm' ? 1.5 : 1)

/** Four scenes, and the one that is open. */
export interface SceneBank {
  scenes: Record<SceneId, HandScene>
  scene: SceneId
}
export interface MySound {
  id: string
  name: string
  scene: HandScene
}

/** As far as the tuning pins turn, up or down. */
export const MOST_TUNE = 50

export interface HandPanel extends SceneBank {
  /** Sounds the player has saved. */
  mine: MySound[]
  /** Songs with scenes of their own, by title. Turning one off keeps what was made. */
  songs: Record<string, SceneBank & { on: boolean }>
  /** The lowest key of the right hand. */
  split: number
  /** 0–1.5, beside the band. */
  level: number
  /** The key chosen for one-finger chords, or null to use the song's. */
  tonic: number | null
  /** One-finger chords keep sounding until the next. */
  ring: boolean
  /** How hard a keyboard has to be played. */
  touch: Touch
  /** How much the concert grand's strings sing along, and how much of its keys and pedal is heard, 0–1. */
  strings: number
  noise: number
  /** The whole instrument higher or lower than A 440, in hundredths of a semitone. */
  tune: number
  /** The keyboard's own faders and knobs, and what its knobs turn. */
  controls: Controls
  /** Which set of ready-made sounds this was last brought up to: 2 has the concert grand. */
  made: 2
}

/** A fader or knob on a MIDI keyboard. */
export interface Control {
  channel: number
  number: number
}
export interface Controls {
  faders: Control[]
  knobs: Control[]
  turns: Turns
}
export type Turns = 'bright' | 'space' | 'echo'
export const TURNS: { id: Turns; name: string }[] = [{ id: 'bright', name: 'Bright' }, { id: 'space', name: 'Space' }, { id: 'echo', name: 'Echo' }]

export const newLayer = (sound: HandSound, more: Partial<HandLayer> = {}): HandLayer => ({ sound, level: 0.8, zone: 'all', octave: 0, rise: false, space: 0, echo: 0, width: 0, warmth: 0, move: 'still', pattern: 'hold', stops: madeStops(sound), ...madeShape(sound), ...more })

export function freshScene(id: SceneId): HandScene {
  const made = asMade(id)
  return { ...made, layers: Array.from({ length: LAYERS }, (_, i) => made.layers[i] ?? null) }
}
function asMade(id: SceneId): HandScene {
  switch (id) {
    case 'prayer':
      return { knob: 0.35, layers: [newLayer('pad', { level: 0.85, space: 0.5, width: 0.4 }), newLayer('concert', { level: 0.55, space: 0.45 }), newLayer('softChoir', { level: 0.6, rise: true, space: 0.5 }), null] }
    case 'verse':
      return { knob: 0.5, layers: [newLayer('concert', { level: 0.9, space: 0.25 }), newLayer('pad', { level: 0.5, rise: true, space: 0.35 }), null, null] }
    case 'chorus':
      return { knob: 0.7, layers: [newLayer('concert', { level: 0.95, space: 0.2 }), newLayer('strings', { level: 0.65, space: 0.35 }), newLayer('organ', { level: 0.5, rise: true, space: 0.2 }), null] }
    case 'finish':
      return { knob: 0.9, layers: [newLayer('concert', { level: 1, space: 0.25 }), newLayer('choir', { level: 0.7, space: 0.4 }), newLayer('brass', { level: 0.6, zone: 'high', rise: true, space: 0.3 }), newLayer('sub', { level: 0.7, zone: 'low' })] }
  }
}

export const freshPanel = (): HandPanel => ({
  scenes: { prayer: freshScene('prayer'), verse: freshScene('verse'), chorus: freshScene('chorus'), finish: freshScene('finish') },
  scene: 'verse',
  mine: [],
  songs: {},
  split: 60,
  level: 1,
  tune: 0,
  tonic: null,
  ring: false,
  touch: 'medium',
  strings: 0.5,
  noise: 0.5,
  controls: { faders: [], knobs: [], turns: 'bright' },
  made: 2
})

const within = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && v >= lo && v <= hi ? v : or)
const isSound = (v: unknown): v is HandSound => isOwn(v) || HAND_SOUNDS.some((s) => s.id === v)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

function readLayer(input: unknown): HandLayer | null {
  const l = obj(input)
  if (!isSound(l.sound)) return null
  const made = madeShape(l.sound)
  return {
    sound: l.sound,
    level: within(l.level, 0, 1, 0.8),
    zone: l.zone === 'low' || l.zone === 'high' ? l.zone : 'all',
    octave: l.octave === -1 || l.octave === 1 ? l.octave : 0,
    rise: l.rise === true,
    space: within(l.space, 0, 1, 0),
    echo: within(l.echo, 0, 1, 0),
    width: within(l.width, 0, 1, 0),
    warmth: within(l.warmth, 0, 1, 0),
    move: MOVES.some((m) => m.id === l.move) ? (l.move as MoveId) : 'still',
    pattern: PATTERNS.some((p) => p.id === l.pattern) ? (l.pattern as PatternId) : 'hold',
    stops: Number.isInteger(l.stops) ? within(l.stops, 0, ALL_STOPS, madeStops(l.sound)) : madeStops(l.sound),
    ...(Object.fromEntries(SHAPES.map((s) => [s, within(l[s], 0, 1, made[s])])) as unknown as Shape)
  }
}

export function readScene(input: unknown, knob = 0.6): HandScene | null {
  const s = obj(input)
  if (!Array.isArray(s.layers)) return null
  const rows = s.layers as unknown[]
  const name = title(s.name)
  return { knob: within(s.knob, 0, 1, knob), layers: Array.from({ length: LAYERS }, (_, i) => readLayer(rows[i])), ...(name ? { name } : {}) }
}
const title = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 40) : '')

function readBank(s: Record<string, unknown>): SceneBank {
  const fresh = freshPanel()
  const saved = obj(s.scenes)
  for (const { id } of SCENES) fresh.scenes[id] = readScene(saved[id], fresh.scenes[id].knob) ?? fresh.scenes[id]
  return { scenes: fresh.scenes, scene: SCENES.some((x) => x.id === s.scene) ? (s.scene as SceneId) : fresh.scene }
}

function readControls(input: unknown): Controls {
  const c = obj(input)
  const row = (v: unknown): Control[] => (Array.isArray(v) ? (v as unknown[]) : []).slice(0, LAYERS).flatMap((x) => {
    const { channel, number } = obj(x)
    return Number.isInteger(channel) && Number.isInteger(number) && within(channel, 1, 16, 0) && within(number, 0, 127, -1) >= 0 ? [{ channel: channel as number, number: number as number }] : []
  })
  return { faders: row(c.faders), knobs: row(c.knobs), turns: TURNS.find((t) => t.id === c.turns)?.id ?? 'bright' }
}

/**
 * A fader that is not where the screen says does nothing until it is moved
 * past that point, so a sound never jumps when a scene changes.
 */
export class Pickup {
  private at = new Map<string, { was: number; caught: boolean; set: number; when: number }>()
  /** Where to put the value, or null while the fader is still on its way there. */
  move(id: string, to: number, now: number, when: number): number | null {
    const k = this.at.get(id)
    const holding = !!k?.caught && (Math.abs(k.set - now) < 0.02 || when - k.when < 400)
    const caught = holding || Math.abs(to - now) < 0.05 || (!!k && (k.was - now) * (to - now) < 0)
    this.at.set(id, { was: to, caught, set: caught ? to : now, when })
    return caught ? to : null
  }
  /** Where a fader is that has not caught up yet. */
  waiting(id: string): number | null {
    const k = this.at.get(id)
    return k && !k.caught ? k.was : null
  }
}

export const MOST_MINE = 60
const MOST_SONGS = 200

/** Reads a saved panel. Anything missing or damaged falls back to how it came. */
export function readPanel(input: unknown): HandPanel {
  const s = obj(input)
  const out = freshPanel()
  out.level = within(s.level, 0, 1.5, 1)
  out.tonic = Number.isInteger(s.tonic) && (s.tonic as number) >= 0 && (s.tonic as number) < 12 ? (s.tonic as number) : null
  out.ring = s.ring === true
  out.touch = TOUCHES.find((t) => t.id === s.touch)?.id ?? 'medium'
  out.strings = within(s.strings, 0, 1, 0.5)
  out.noise = within(s.noise, 0, 1, 0.5)
  out.tune = Math.round(within(s.tune, -MOST_TUNE, MOST_TUNE, 0))
  out.controls = readControls(s.controls)
  out.split = Number.isInteger(s.split) ? within(s.split, 40, 84, 60) : 60
  Object.assign(out, readBank(s))
  for (const m of Array.isArray(s.mine) ? (s.mine as unknown[]) : []) {
    const { id, name, scene } = obj(m)
    const read = readScene(scene)
    if (typeof id === 'string' && title(name) && read && out.mine.length < MOST_MINE && !out.mine.some((x) => x.id === id)) out.mine.push({ id, name: title(name), scene: read })
  }
  // Object.entries, and a plain check of the name, so nothing odd in the file can reach the prototype.
  for (const [song, bank] of Object.entries(obj(s.songs)).slice(-MOST_SONGS)) if (song && song !== '__proto__') out.songs[song] = { ...readBank(obj(bank)), on: obj(bank).on === true }
  // From before there were layers: one sound, with a pad or strings under it.
  if (!s.scenes && isSound(s.sound)) {
    out.scenes.verse = { knob: 0.7, layers: [newLayer(s.sound, { level: 1 }), isSound(s.under) ? newLayer(s.under, { level: 0.6 }) : null, ...Array.from({ length: LAYERS - 2 }, () => null)] }
  }
  return out
}

/**
 * Moves scenes saved before the concert grand over to it, once, where their
 * layers are exactly as they came. Anything the player changed, or saved under
 * a name of their own, is left as it is.
 */
export function bringUpToDate(p: HandPanel, saved: unknown, ready: HandScene[]): HandPanel {
  if (obj(saved).made === 2) return p
  const before = (s: HandScene, more: Partial<HandLayer> = {}): string => JSON.stringify(s.layers.map((l) => l && { ...l, sound: l.sound === 'concert' ? 'piano' : l.sound, ...more }))
  const came = SCENES.map((s) => freshScene(s.id))
  // The first four scenes also came without reverb at one time.
  const asMade = new Map([...came.map((s) => [before(s, { space: 0, width: 0 }), s.layers] as const), ...[...came, ...ready].map((s) => [before(s), s.layers] as const)])
  const bank = <T extends SceneBank>(b: T): T => ({ ...b, scenes: Object.fromEntries(Object.entries(b.scenes).map(([id, s]) => [id, { ...s, layers: asMade.get(JSON.stringify(s.layers)) ?? s.layers }])) as T['scenes'] })
  return { ...bank(p), songs: Object.fromEntries(Object.entries(p.songs).map(([song, b]) => [song, bank(b)])) }
}

/** The scenes in use: the song's own if it has them, or the player's usual ones. */
export const bankFor = (p: HandPanel, song: string): SceneBank => (hasOwn(p, song) ? p.songs[song] : p)
export const hasOwn = (p: HandPanel, song: string): boolean => !!song && Object.hasOwn(p.songs, song) && p.songs[song].on

/** Changes the scenes in use, leaving the others alone. */
export function withBank(p: HandPanel, song: string, edit: (b: SceneBank) => Partial<SceneBank>): HandPanel {
  if (!hasOwn(p, song)) return { ...p, ...edit(p) }
  return { ...p, songs: { ...p.songs, [song]: { ...p.songs[song], ...edit(p.songs[song]) } } }
}

/** Gives a song its own scenes, starting from the ones in use, or goes back to the usual ones. */
export function ownScenes(p: HandPanel, song: string, on: boolean): HandPanel {
  const was = Object.hasOwn(p.songs, song) ? p.songs[song] : { scenes: p.scenes, scene: p.scene }
  return { ...p, songs: { ...p.songs, [song]: { ...was, on } } }
}

/** How loud each layer is with the knob where it is. Empty layers are 0. */
export function layerLevels(scene: HandScene): number[] {
  const up = Math.max(0, Math.min(1, (scene.knob - 0.15) / 0.7))
  return scene.layers.map((l) => (l ? l.level * (l.rise ? up : 1) : 0))
}

/** What one key sounds. `hand` is given for chords, whose hands need not meet at the split. */
export function soundsFor(scene: HandScene, split: number, midi: number, hand?: 'low' | 'high'): { layer: number; sound: HandSound; midi: number }[] {
  const side = hand ?? (midi < split ? 'low' : 'high')
  return scene.layers.flatMap((l, layer) => (l && l.level > 0 && (l.zone === 'all' || l.zone === side) ? [{ layer, sound: l.sound, midi: midi + 12 * l.octave }] : []))
}
