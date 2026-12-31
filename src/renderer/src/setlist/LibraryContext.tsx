import {africanSongs,repertoire} from '../live/repertoire'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Groove } from '@shared/groove'
import { songItem, type LibraryItem, type LibraryKind, type PerformanceRecord, type ServiceTemplate, type Setlist, type Song } from '@shared/setlist'
import { bridge } from '../bridge'
import { useSettings } from '../settings/SettingsContext'
import type { After } from '@shared/band/flow'
import { styleGroove, type StyleId } from '@shared/band/styles'
import { isFresh, type Moment } from '@shared/moment'
import { momentOf, placeKey } from '../live/moment'
import type { PerformanceController } from '../audio/performance'
import { setlistSlots, type SongGrooves, type StageSlot } from '../live/songStage'

export interface Rehearsal {
  on: boolean
  /** Practice tempo as a percentage of the song's tempo. */
  tempoPercent: number
}

export interface LibraryValue {
  songs: Song[]
  setlists: Setlist[]
  templates: ServiceTemplate[]
  history: PerformanceRecord[]
  loaded: boolean
  save<K extends LibraryKind>(kind: K, item: LibraryItem<K>): Promise<LibraryItem<K>>
  remove(kind: LibraryKind, id: string): Promise<void>
  refresh(): Promise<void>
  clearHistory(): Promise<void>
  /* ---------- the service on the Live Stage ---------- */
  stageSetlist: Setlist | null
  stageSlots: StageSlot[]
  stageIndex: number
  /** Loads a service (or none, for free play) at a slot. */
  setStage(setlistId: string, index?: number): void
  /** What happens when the song on stage ends. */
  after: After
  /** Changes it for this song, or for every song in the service. */
  setAfter(after: After, all?: boolean): void
  /** The next slot with a song in it, or null. */
  nextSlot: StageSlot | null
  rehearsal: Rehearsal
  setRehearsal(r: Rehearsal): void
  /** Levora died while the band was playing: where it was, until resumed or dismissed. */
  lost: Moment | null
  /** Picks the music up from a section, or brings back the held pad. */
  resume(section: number, how: 'play' | 'count-in' | 'pad'): void
  forget(): void
}

const Ctx = createContext<LibraryValue | null>(null)

interface Wanted {
  key: string
  song: StageSlot['song']
  grooves: SongGrooves | null
}
/** A slot as the stage will play it, at the practice tempo when rehearsing. */
function forStage(slot: StageSlot | null, rehearsal: Rehearsal): Wanted {
  if (!slot?.song) return { key: 'free', song: null, grooves: null }
  const scale = rehearsal.on ? rehearsal.tempoPercent / 100 : 1
  const song = { ...slot.song, bpm: Math.round(slot.song.bpm * scale) }
  return { key: JSON.stringify([slot.songId, slot.grooves, song]), song, grooves: slot.grooves }
}

/** Minimum played to count as a performance in the history. */
const MIN_SECONDS = 5

/**
 * Songs, setlists, templates and history, and the service on the Live
 * Stage: the current slot is loaded whenever the stage is stopped (never
 * mid-song), the song's own grooves are used, and each performance is
 * written to the history (not in rehearsal mode).
 */
export function LibraryProvider({
  controller,
  songGroovesRef,
  onStyle,
  children
}: {
  controller: PerformanceController | null
  /** Read by the groove source on every downbeat. */
  songGroovesRef: { current: SongGrooves | null }
  /** Told whenever a song takes the stage: the style its band plays, or null for the stage's own band. */
  onStyle?: (style: StyleId | null) => void
  children: ReactNode
}) {
  const { settings, update } = useSettings()
  const [songs, setSongs] = useState<Song[]>([])
  const [setlists, setSetlists] = useState<Setlist[]>([])
  const [templates, setTemplates] = useState<ServiceTemplate[]>([])
  const [history, setHistory] = useState<PerformanceRecord[]>([])
  const [loaded, setLoaded] = useState(false)
  const [rehearsal, setRehearsal] = useState<Rehearsal>({ on: false, tempoPercent: 100 })

  const refresh = useCallback(async () => {
    const [a, b, c, d] = await Promise.all([
      bridge.listLibrary('song'),
      bridge.listLibrary('setlist'),
      bridge.listLibrary('template'),
      bridge.listPerformances()
    ])
    setSongs(a)
    setSetlists(b)
    setTemplates(c)
    setHistory(d)
    setLoaded(true)
  }, [])

  useEffect(() => {
    void refresh().catch(() => setLoaded(true))
  }, [refresh])

  const save = useCallback(async <K extends LibraryKind>(kind: K, item: LibraryItem<K>) => {
    const saved = await bridge.saveLibrary(kind, item)
    const put = <T extends { id: string }>(list: T[]): T[] =>
      list.some((x) => x.id === saved.id) ? list.map((x) => (x.id === saved.id ? (saved as unknown as T) : x)) : [...list, saved as unknown as T]
    if (kind === 'song') setSongs(put)
    else if (kind === 'setlist') setSetlists(put)
    else setTemplates(put)
    return saved
  }, [])

  const remove = useCallback(async (kind: LibraryKind, id: string) => {
    await bridge.deleteLibrary(kind, id)
    const drop = <T extends { id: string }>(list: T[]): T[] => list.filter((x) => x.id !== id)
    if (kind === 'song') setSongs(drop)
    else if (kind === 'setlist') setSetlists(drop)
    else setTemplates(drop)
  }, [])

  const clearHistory = useCallback(async () => {
    await bridge.clearPerformances()
    setHistory([])
  }, [])

  /* ---------- the stage ---------- */

  // 'song:<id>' puts one song on the stage on its own (rehearsing a song).
  const stageId = settings?.stageSetlistId ?? ''
  const starter = africanSongs.find(entry => 'starter:'+entry.song.id === stageId)?.song ?? repertoire.find(entry => 'starter:'+entry.song.id === stageId)?.song
  const single = starter ?? (stageId.startsWith('song:') ? songs.find((s) => s.id === stageId.slice(5)) : undefined)
  const stageSetlist = useMemo<Setlist | null>(
    () =>
      single
        ? { id: stageId, name: `Song: ${single.title}`, date: '', notes: '', items: [songItem(single.id)] }
        : (setlists.find((s) => s.id === stageId) ?? null),
    [single, setlists, stageId]
  )
  const stageSlots = useMemo(() => (stageSetlist ? setlistSlots(stageSetlist, starter ? [starter] : songs) : []), [stageSetlist, songs, starter])
  const stageIndex = Math.min(settings?.stageSetlistIndex ?? 0, Math.max(0, stageSlots.length - 1))
  const slot = stageSlots[stageIndex] ?? null

  const setStage = useCallback(
    (setlistId: string, index = 0) => void update({ stageSetlistId: setlistId, stageSetlistIndex: index }),
    [update]
  )

  // What the stage should hold now; applied whenever it is stopped.
  const wanted = useMemo(() => forStage(slot, rehearsal), [slot, rehearsal])
  const wantedRef = useRef(wanted)
  // While a song that followed on by itself is becoming the current one, the old one must not be put back.
  const moving = useRef<{ index: number; wanted: Wanted } | null>(null)
  if (moving.current?.index === stageIndex) moving.current = null
  wantedRef.current = moving.current?.wanted ?? wanted
  const appliedKey = useRef<string | null>(null)

  const apply = useCallback(() => {
    if (!controller || controller.getState().transport !== 'stopped') return
    const w = wantedRef.current
    if (appliedKey.current === w.key) return
    appliedKey.current = w.key
    songGroovesRef.current = w.grooves
    onStyle?.(w.grooves?.style ?? null)
    controller.dispatch({ type: 'load-song', song: w.song })
  }, [controller, songGroovesRef, onStyle])

  useEffect(() => {
    if (loaded) apply()
  }, [wanted, loaded, apply])

  /* ---------- from one song to the next ---------- */

  // A single song, or free play, has no saved service to keep this in.
  const [loose, setLoose] = useState<After>('stop')
  const saved = !!stageSetlist && !single
  const after = saved ? (slot?.after ?? 'stop') : loose
  const setAfter = useCallback((to: After, all = false) => {
    if (!stageSetlist || single) return setLoose(to)
    void save('setlist', { ...stageSetlist, items: stageSetlist.items.map((x, i) => (all || i === stageIndex ? { ...x, after: to } : x)) })
  }, [stageSetlist, single, stageIndex, save])
  const nextIndex = stageSlots.findIndex((s, i) => i > stageIndex && !!s.song)
  const nextSlot = stageSlots[nextIndex] ?? null
  const following = useMemo(() => forStage(nextSlot, rehearsal), [nextSlot, rehearsal])
  useEffect(() => {
    controller?.dispatch({ type: 'onward', onward: { after, song: following.song } })
  }, [controller, after, following, stageIndex])
  const followRef = useRef({ nextIndex, nextSlot, following, id: '', setStage })
  followRef.current = { nextIndex, nextSlot, following, id: stageSetlist?.id ?? '', setStage }
  useEffect(() => controller?.onFollow((when) => {
    const f = followRef.current
    if (!f.nextSlot) return
    if (when === 'ready') {
      // Its grooves are needed for the very next bar.
      songGroovesRef.current = f.following.grooves
      onStyle?.(f.following.grooves?.style ?? null)
      appliedKey.current = f.following.key
    } else {
      moving.current = { index: f.nextIndex, wanted: f.following }
      wantedRef.current = f.following
      meta.current = { ...meta.current, songId: f.nextSlot.songId, title: f.nextSlot.song?.title ?? '' }
      f.setStage(f.id, f.nextIndex)
    }
  }), [controller, songGroovesRef, onStyle])

  // History, and anything changed while a song was playing, once the stage stops.
  const meta = useRef({ songId: '', title: '', setlistId: '', setlistName: '', rehearsal: false })
  const shown = moving.current ? stageSlots[moving.current.index] : slot
  meta.current = {
    songId: shown?.songId ?? '',
    title: shown?.song?.title ?? 'Free play',
    setlistId: stageSetlist?.id ?? '',
    setlistName: stageSetlist?.name ?? '',
    rehearsal: rehearsal.on
  }
  useEffect(() => {
    if (!controller) return
    let started: { at: number; iso: string; bpm: number; meta: typeof meta.current } | null = null
    let bars = 0
    return controller.subscribe(() => {
      const s = controller.getSnapshot()
      if (s.transport === 'playing' && !started) {
        started = { at: performance.now(), iso: new Date().toISOString(), bpm: s.bpm, meta: { ...meta.current } }
        bars = 0
      }
      if (s.transport === 'playing') bars = Math.max(bars, s.bar)
      if (s.transport === 'stopped' && started) {
        const seconds = (performance.now() - started.at) / 1000
        const m = started.meta
        if (!m.rehearsal && seconds >= MIN_SECONDS) {
          const record: PerformanceRecord = {
            id: crypto.randomUUID(),
            songId: m.songId,
            title: m.title,
            setlistId: m.setlistId,
            setlistName: m.setlistName,
            startedAt: started.iso,
            seconds: Math.round(seconds),
            bars,
            bpm: started.bpm,
            endedBy: controller.lastStop ?? 'ending'
          }
          setHistory((h) => [record, ...h])
          void bridge.addPerformance(record).catch(() => undefined)
        }
        started = null
        apply()
      }
    })
  }, [controller, apply])

  /* ---------- coming back after a crash ---------- */

  const [lost, setLost] = useState<Moment | null>(null)
  const place = useRef({ setlistId: '', slot: 0, rehearsal: null as number | null })
  place.current = { setlistId: stageId, slot: moving.current?.index ?? stageIndex, rehearsal: rehearsal.on ? rehearsal.tempoPercent : null }
  useEffect(() => {
    if (!controller) return
    let gone = false
    void bridge
      .getMoment()
      .then((m) => {
        if (!m) return
        if (!isFresh(m)) return bridge.saveMoment(null)
        // Already playing again: the operator did not wait to be asked.
        if (!gone && controller.getState().transport === 'stopped') setLost(m)
        return
      })
      .catch(() => undefined)
    let last = ''
    const off = controller.subscribe(() => {
      const s = controller.getSnapshot()
      const key = placeKey(s)
      if (key === last) return
      last = key
      if (key) setLost(null)
      void bridge.saveMoment(momentOf(s, place.current)).catch(() => undefined)
    })
    return () => {
      gone = true
      off()
    }
  }, [controller])

  const forget = useCallback(() => {
    setLost(null)
    void bridge.saveMoment(null).catch(() => undefined)
  }, [])
  const back = useRef<{ m: Moment; section: number; how: 'play' | 'count-in' | 'pad' } | null>(null)
  const [, retry] = useState(0)
  const resume = useCallback((section: number, how: 'play' | 'count-in' | 'pad') => {
    if (!lost) return
    back.current = { m: lost, section, how }
    setLost(null)
    if (lost.rehearsal !== null) setRehearsal({ on: true, tempoPercent: lost.rehearsal })
    if (stageId !== lost.setlistId || stageIndex !== lost.slot) setStage(lost.setlistId, lost.slot)
    retry((n) => n + 1)
  }, [lost, stageId, stageIndex, setStage])
  // Runs after the stage has been given its song (above), once it is the right one.
  useEffect(() => {
    const b = back.current
    if (!b || !controller || !loaded || stageId !== b.m.setlistId) return
    if (stageIndex !== Math.min(b.m.slot, Math.max(0, stageSlots.length - 1))) return
    if (b.m.rehearsal !== null && !rehearsal.on) return
    back.current = null
    if (b.how === 'pad') return controller.dispatch({ type: 'pad', key: b.m.pad ?? undefined })
    const same = b.section === b.m.section
    controller.dispatch({
      type: 'resume', index: b.section, bpm: b.m.bpm, shift: b.m.shift,
      ...(same ? { feel: b.m.feel, intensity: b.m.intensity, repeat: b.m.repeat } : {})
    })
    controller.dispatch({ type: b.how })
  })

  const value: LibraryValue = {
    lost,
    resume,
    forget,
    songs,
    setlists,
    templates,
    history,
    loaded,
    save,
    remove,
    refresh,
    clearHistory,
    stageSetlist,
    stageSlots,
    stageIndex,
    setStage,
    after,
    setAfter,
    nextSlot,
    rehearsal,
    setRehearsal
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLibrary(): LibraryValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useLibrary needs LibraryProvider')
  return v
}

/** The groove a song asks for, if it exists and fits the meter. */
export function songGroove(
  grooves: SongGrooves | null,
  feel: 'worship' | 'praise',
  sig: Groove['timeSignature'],
  all: Map<string, Groove>
): Groove | null {
  const id = grooves?.[feel]
  const g = id ? all.get(id) : grooves?.style ? styleGroove(grooves.style) : undefined
  return g && g.feel === (id ? g.feel : feel) && g.timeSignature === sig ? g : null
}
