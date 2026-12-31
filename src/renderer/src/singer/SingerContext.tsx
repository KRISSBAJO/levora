/** Follow the Singer for the whole app: it goes on listening while the operator changes page. */
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { SungNote } from '@shared/ai/singer'
import type { Tune } from '@shared/ai/songFinder'
import { usePerformance } from '../audio/PerformanceContext'
import { repertoire } from '../live/repertoire'
import { useLibrary } from '../setlist/LibraryContext'
import { useSettings } from '../settings/SettingsContext'
import { Follower } from '../words/follower'
import { allSheets, readToday } from '../words/sheets'
import { DEFAULT_CHOICES, SingerDesk, type SingerChoices, type SingerState } from './singerDesk'
import { SingerMic } from './singerMic'
import { stageTunes } from './tunes'

export interface SingerPrefs extends SingerChoices {
  /** Finds the church's own songs by their words. */
  words: boolean
  device: string
}
const PREFS = 'levora.singer.v1'
const DEFAULTS: SingerPrefs = { ...DEFAULT_CHOICES, words: true, device: '' }
function readPrefs(): SingerPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Partial<SingerPrefs>
    const on = (k: 'auto' | 'beat' | 'energy' | 'words'): boolean => (typeof v[k] === 'boolean' ? v[k] : DEFAULTS[k])
    return { auto: on('auto'), beat: on('beat'), energy: on('energy'), words: on('words'), device: typeof v.device === 'string' ? v.device : '' }
  } catch {
    return DEFAULTS
  }
}

export interface SingerValue {
  desk: SingerDesk
  prefs: SingerPrefs
  choose(p: Partial<SingerPrefs>): void
  starting: boolean
  /** Why it is not listening, when it should be. */
  note: string
  listen(): void
  quiet(): void
  notes(): readonly SungNote[]
}
const Ctx = createContext<SingerValue | null>(null)

export function SingerProvider({ children }: { children: ReactNode }) {
  const perf = usePerformance()
  const lib = useLibrary()
  const { settings, update } = useSettings()
  const [prefs, setPrefs] = useState(readPrefs)
  const [starting, setStarting] = useState(false)
  const [note, setNote] = useState('')
  const now = useRef({ perf, lib, settings, update, prefs })
  now.current = { perf, lib, settings, update, prefs }

  const controller = perf?.controller
  const engine = perf?.engine
  const [parts, setParts] = useState<{ desk: SingerDesk; mic: SingerMic; words: Follower } | null>(null)
  useEffect(() => {
    if (!controller || !engine) return
    /** The band's own key, to go back to after the song. */
    let was: number | null = null
    /** The song on the stage came from the singer, not from the operator. */
    let mine = false
    const setKey = (transpose: number): void => {
      const { perf: p, settings: s, update: save } = now.current
      const band = p?.stageBand ?? s?.band
      if (!band || band.transpose === transpose) return
      if (p?.adjustStageBand) p.adjustStageBand({ ...band, transpose })
      else void save({ band: { ...band, transpose } })
    }
    const desk = new SingerDesk({
      controller,
      output: engine,
      clock: () => performance.now() / 1000,
      tunes: stageTunes,
      putOn: (tune, asked) => {
        const { lib: l } = now.current
        const on = l.stageSetlist
        if (on && !/^(starter|song):/.test(on.id)) {
          const slot = tune ? l.stageSlots.findIndex((s) => s.song?.title === tune.title) : -1
          if (slot >= 0) {
            l.setStage(on.id, slot)
            return true
          }
          if (!asked) return false
        }
        l.setStage(tune ? 'starter:' + tune.song.id : '')
        mine = !!tune
        return true
      },
      transpose: (n) => {
        was ??= controller.band.settings.transpose
        setKey(n)
      }
    })
    /** After the song everything is as the operator left it. */
    const settle = (): void => {
      const { stage } = desk.getState()
      if ((stage !== 'waiting' && stage !== 'off') || controller.getState().transport !== 'stopped') return
      if (was !== null) {
        const back = was
        was = null
        setKey(back)
      }
      if (mine && stage === 'waiting') now.current.lib.setStage('')
      mine = false
    }
    const mic = new SingerMic(
      (block, end) => desk.hear(block, end),
      (why) => {
        desk.stop()
        words.stop()
        setStarting(false)
        setNote(why)
      }
    )
    const words = new Follower(() => {}, () => {}, (_, found) => {
      if (!found || controller.getState().transport !== 'stopped') return
      const { lib: l } = now.current
      desk.named(found.title)
      // One of the church's own songs, with its chords: on the stage with it.
      const own = l.songs.find((s) => s.title === found.title)
      const at = l.stageSetlist
      if (!own || desk.getState().stage !== 'learning' || controller.getState().songTitle === own.title) return
      if (at && !/^(starter|song):/.test(at.id)) {
        const slot = l.stageSlots.findIndex((s) => s.song?.title === own.title)
        if (slot >= 0) l.setStage(at.id, slot)
        return
      }
      l.setStage('song:' + own.id)
      mine = true
    })
    // Development builds only, like the engine: lets it be measured from devtools.
    if (import.meta.env.DEV) Object.assign((window as unknown as { __levora?: object }).__levora ?? {}, { singer: desk })
    const offs = [desk.subscribe(settle), controller.subscribe(settle)]
    setParts({ desk, mic, words })
    return () => {
      offs.forEach((f) => f())
      mic.stop()
      words.stop()
      desk.dispose()
    }
  }, [controller, engine])
  useEffect(() => parts?.desk.choose(prefs), [parts, prefs])

  // The words are listened to only while there is something to find: never beside a playing band.
  const stage = useSyncExternalStore(parts?.desk.subscribe ?? never, () => parts?.desk.getState().stage ?? 'off')
  const seeking = prefs.words && (stage === 'waiting' || stage === 'learning')
  useEffect(() => {
    if (!parts || !seeking) return
    const { lib: l } = now.current
    const today = readToday()
    const songs: Tune[] = allSheets([...repertoire.map((r) => r.song), ...l.songs]).filter((s) => s.pages.length).map((s) => ({
      title: s.title, today: today.includes(s.title), pages: s.pages.map((p) => ({ text: p.text, start: !!p.part, chorus: /chorus|refrain/i.test(p.part) }))
    }))
    if (!songs.length) return
    parts.words.know(songs)
    parts.words.follow([], 0)
    void parts.words.start(now.current.prefs.device)
    return () => parts.words.stop()
  }, [parts, seeking])

  const value = useMemo<SingerValue | null>(() => parts && {
    desk: parts.desk,
    prefs, starting, note,
    choose: (p) => {
      const next = { ...now.current.prefs, ...p }
      now.current.prefs = next
      setPrefs(next)
      localStorage.setItem(PREFS, JSON.stringify(next))
      if (p.device !== undefined && parts.desk.getState().stage !== 'off') void parts.mic.start(p.device)
    },
    listen: () => {
      setNote('')
      setStarting(true)
      void parts.mic.start(now.current.prefs.device).then((ok) => {
        setStarting(false)
        if (ok) parts.desk.start()
      })
    },
    quiet: () => {
      parts.mic.stop()
      parts.desk.stop()
    },
    notes: parts.desk.notes
  }, [parts, prefs, starting, note])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
const never = (): (() => void) => () => {}

export const useSinger = (): SingerValue | null => useContext(Ctx)
/** The desk's state, drawn at most ten times a second. */
export const useSingerState = (desk: SingerDesk): SingerState => useSyncExternalStore(desk.subscribe, desk.getState)
