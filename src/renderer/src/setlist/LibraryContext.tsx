import {africanSongs,repertoire} from '../live/repertoire'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Groove } from '@shared/groove'
import { songItem, type LibraryItem, type LibraryKind, type PerformanceRecord, type ServiceTemplate, type Setlist, type Song } from '@shared/setlist'
import { bridge } from '../bridge'
import { useSettings } from '../settings/SettingsContext'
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
  rehearsal: Rehearsal
  setRehearsal(r: Rehearsal): void
}

const Ctx = createContext<LibraryValue | null>(null)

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
  children
}: {
  controller: PerformanceController | null
  /** Read by the groove source on every downbeat. */
  songGroovesRef: { current: SongGrooves | null }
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
  const wanted = useMemo(() => {
    if (!slot?.song) return { key: 'free', song: null, grooves: null }
    const scale = rehearsal.on ? rehearsal.tempoPercent / 100 : 1
    const song = { ...slot.song, bpm: Math.round(slot.song.bpm * scale) }
    return { key: JSON.stringify([slot.songId,slot.grooves,song]), song, grooves: slot.grooves }
  }, [slot, rehearsal])
  const wantedRef = useRef(wanted)
  wantedRef.current = wanted
  const appliedKey = useRef<string | null>(null)

  const apply = useCallback(() => {
    if (!controller || controller.getState().transport !== 'stopped') return
    const w = wantedRef.current
    if (appliedKey.current === w.key) return
    appliedKey.current = w.key
    songGroovesRef.current = w.grooves
    controller.dispatch({ type: 'load-song', song: w.song })
  }, [controller, songGroovesRef])

  useEffect(() => {
    if (loaded) apply()
  }, [wanted, loaded, apply])

  // History, and anything changed while a song was playing, once the stage stops.
  const meta = useRef({ songId: '', title: '', setlistId: '', setlistName: '', rehearsal: false })
  meta.current = {
    songId: slot?.songId ?? '',
    title: slot?.song?.title ?? 'Free play',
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

  const value: LibraryValue = {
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
  const g = id ? all.get(id) : undefined
  return g && g.timeSignature === sig ? g : null
}
