import {useMemo} from 'react'
import {stageBands,stageScores} from '../live/repertoire'
import {styleBand,type StyleId} from '@shared/band/styles'
import type {BandSettings} from '@shared/band/settings'
import {upgradeCarol} from '../drum/christmas'
import { AiProvider } from '../ai/AiContext'
import { SingerProvider } from '../singer/SingerContext'
import { RemoteProvider } from '../remote/RemoteContext'
import { MixerProvider } from '../mixer/MixerContext'
import { HardwareProvider } from '../hardware/HardwareContext'
import { LibraryProvider, songGroove } from '../setlist/LibraryContext'
import type { SongGrooves } from '../live/songStage'
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useSettings } from '../settings/SettingsContext'
import type { LiveState } from '../live/stageLogic'
import { busy, onBusy } from './busy'
import { AudioEngine, type EngineStatus, type KitLoadResult } from './engine'
import { BUILT_IN_KIT_ID, builtInKit, type Kit } from '@shared/kit'
import { bridge } from '../bridge'
import { PerformanceController } from './performance'
import { PatternPreview } from './patternPreview'
import { PartDesk } from './partDesk'
import { Guests } from './guests'
import { Tape } from './tape'
import { loadOwnSounds } from '../keys/ownSounds'
import { libraryStore } from '../drum/libraryStore'
import type { HandPart } from '@shared/band/handPart'
import { builtInSource } from './grooveEngine'
import { SmartHumanizer } from './humanize'
import type { Groove } from '@shared/groove'
import type { GrooveSlots } from '@shared/types'

interface PerformanceValue {
  stageBand?:BandSettings
  adjustStageBand?:(band:BandSettings)=>void
  engine: AudioEngine
  controller: PerformanceController
  /** Makes `kit` the playing kit (after it is edited in Drum Studio, say). */
  loadKit(kit: Kit): Promise<KitLoadResult>
  /** Loops one groove part for editing. Stops when the stage starts playing. */
  preview: PatternPreview
  /** Parts recorded in the Keys Studio, and the one the band plays. */
  parts: PartDesk
  /** Guitar, sax and trumpet, in the rehearsal room. */
  guests: Guests
  tape: Tape
}

interface GrooveValue {
  /** Built-in grooves first, then saved ones. */
  grooves: Groove[]
  /** Re-reads grooves after one is saved or deleted; the stage uses the new version from the next bar. */
  refreshGrooves(): Promise<Groove[]>
}

const GrooveCtx = createContext<GrooveValue>({ grooves: [], refreshGrooves: async () => [] })

const Ctx = createContext<PerformanceValue | null>(null)

/**
 * Owns the audio engine and the performance for the whole app session, above
 * the router, so moving between screens never stops the music.
 */
export function PerformanceProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings()
  const [value, setValue] = useState<PerformanceValue | null>(null)

  // Created once, as soon as settings (default tempo and meter) are known.
  useEffect(() => {
    if (!settings || value) return
    const engine = new AudioEngine()
    const controller = new PerformanceController(engine, {
      bpm: settings.defaultTempo,
      timeSignature: settings.defaultTimeSignature
    })
    const loadKit = (kit: Kit): Promise<KitLoadResult> => engine.setKit(kit, (id) => bridge.readSample(id))
    const preview = new PatternPreview(engine)
    // The stage always wins: starting a song stops any preview loop.
    // The app is told when a performance runs: screen kept awake, quit asks first.
    let performing = false
    controller.subscribe(() => {
      const { transport, pad } = controller.getState()
      const on = transport !== 'stopped' || !!pad
      if (on) preview.stop()
      if (on !== performing) {
        performing = on
        void bridge.setPerforming(on).catch(() => undefined)
      }
    })
    void loadOwnSounds(engine)
    setValue({ engine, controller, loadKit, preview, parts: new PartDesk(engine, controller, libraryStore<HandPart>('parts')), guests: new Guests(engine, controller), tape: new Tape(engine, controller) })
    // Development builds only: lets the engine be inspected from devtools.
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__levora = { engine, controller }
  }, [settings, value])

  // Opening a screen can keep the app busy for longer than the band books ahead.
  useEffect(() => {
    if (!value) return
    const off = onBusy((seconds) => value.controller.bookAhead(seconds))
    const opening = (): void => busy()
    window.addEventListener('hashchange', opening, true)
    return () => {
      off()
      window.removeEventListener('hashchange', opening, true)
    }
  }, [value])

  useEffect(
    () => () => {
      value?.preview.dispose()
      value?.parts.dispose()
      value?.guests.dispose()
      value?.tape.dispose()
      value?.controller.dispose()
    },
    [value]
  )

  /* ---------- grooves ---------- */

  const [grooves, setGrooves] = useState<Groove[]>([])
  const groovesRef = useRef<Map<string, Groove>>(new Map(stageScores))
  const slotsRef = useRef<GrooveSlots | null>(null)
  const songGroovesRef = useRef<SongGrooves | null>(null)
  slotsRef.current = settings?.grooveSlots ?? null

  const refreshGrooves = useCallback(async () => {
    const list = (await bridge.listGrooves()).map(upgradeCarol)
    groovesRef.current = new Map([...stageScores, ...list.map((g) => [g.id, g] as const)])
    setGrooves(list)
    return list
  }, [])

  useEffect(() => {
    void refreshGrooves().catch(() => undefined)
  }, [refreshGrooves])

  // The stage asks for a groove on every downbeat: the chosen one for this
  // meter and feel, or the built-in one if it is missing or in another meter.
  useEffect(() => {
    if (!value) return
    value.controller.setGrooveSource((sig, feel) => {
      // The song's own groove first, then the stage's choice for this meter and feel.
      const forSong = songGroove(songGroovesRef.current, feel, sig, groovesRef.current)
      if (forSong) return forSong
      const id = slotsRef.current?.[sig]?.[feel]
      const g = id ? groovesRef.current.get(id) : undefined
      return g && g.timeSignature === sig ? g : builtInSource(sig, feel)
    })
  }, [value])

  useEffect(() => {
    if (!value || !settings) return
    value.controller.setPlayIntro(settings.playIntro)
  }, [value, settings?.playIntro]) // eslint-disable-line react-hooks/exhaustive-deps

  // The default meter applies to the stage whenever it is stopped.
  useEffect(() => {
    if (!value || !settings) return
    value.controller.dispatch({ type: 'set-time-signature', timeSignature: settings.defaultTimeSignature })
  }, [value, settings?.defaultTimeSignature]) // eslint-disable-line react-hooks/exhaustive-deps

  // Rehearsal presets never overwrite the saved free-play lineup.
  const stageId=settings?.stageSetlistId??''
  const [overrides,setOverrides]=useState<Record<string,BandSettings>>({})
  // A song with a style brings its own band, also when it follows on in a service.
  const [style,setStyle]=useState<StyleId|null>(null)
  const ownBand=settings?.band
  const bandKey=style?stageId+'|'+style:stageId
  const stageBand=useMemo(()=>overrides[bandKey]??(style&&ownBand?styleBand(style,ownBand):stageBands.get(stageId)),[overrides,bandKey,style,ownBand,stageId])
  const live=useRef({overrides,stageId,ownBand})
  live.current={overrides,stageId,ownBand}
  const onStyle=useCallback((next:StyleId|null)=>{
    setStyle(next)
    // The next bar may be played before the screen has caught up.
    const {overrides:mine,stageId:at,ownBand:own}=live.current
    if(value&&own)value.controller.band.settings=(next?mine[at+'|'+next]??styleBand(next,own):mine[at]??stageBands.get(at))??own
  },[value])
  const context=useMemo(()=>value&&stageBand?{...value,stageBand,
    adjustStageBand:(band:BandSettings)=>setOverrides(prev=>({...prev,[bandKey]:band}))
  }:value,[stageBand,bandKey,value])
  useEffect(() => {
    if (!value || !settings) return
    // Master, click and mixer levels are applied by MixerProvider.
    value.engine.setLatencyMode(settings.latencyMode)
    value.controller.setMetronome(settings.metronome)
    value.controller.groove.humanizer = settings.ai.smartHumanize ? (value.controller.groove.humanizer ?? new SmartHumanizer()) : null
    value.controller.band.settings = stageBand??settings.band
  }, [value, settings,stageBand])

  // Load the chosen kit at startup and whenever another kit is chosen.
  useEffect(() => {
    if (!value || !settings) return
    const id = settings.activeKitId || BUILT_IN_KIT_ID
    let cancelled = false
    bridge
      .listKits()
      .then((kits) => {
        if (cancelled) return
        void value.loadKit(kits.find((k) => k.id === id) ?? builtInKit())
      })
      .catch(() => void value.loadKit(builtInKit()))
    return () => {
      cancelled = true
    }
  }, [value, settings?.activeKitId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!value || !settings) return
    void value.engine.setOutputDevice(settings.outputDeviceId)
  }, [value, settings?.outputDeviceId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!value || !settings) return
    value.engine.setRouting(settings.routing)
  }, [value, settings?.routing]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tempo-synced delay follows the stage tempo.
  useEffect(() => {
    if (!value) return
    const sync = (): void => value.engine.setTempo(value.controller.getSnapshot().bpm)
    sync()
    return value.controller.subscribe(sync)
  }, [value])

  // Same tree shape before and after the engine exists, so the app never remounts.
  return (
    <Ctx.Provider value={context}>
      <GrooveCtx.Provider value={{ grooves, refreshGrooves }}>
        <LibraryProvider controller={value?.controller ?? null} songGroovesRef={songGroovesRef} onStyle={onStyle}>
          <MixerProvider engine={value?.engine ?? null}>
            <HardwareProvider>
              <RemoteProvider>
                <AiProvider><SingerProvider>{children}</SingerProvider></AiProvider>
              </RemoteProvider>
            </HardwareProvider>
          </MixerProvider>
        </LibraryProvider>
      </GrooveCtx.Provider>
    </Ctx.Provider>
  )
}

export function useGrooves(): GrooveValue {
  return useContext(GrooveCtx)
}

/** True while the pattern preview loop is playing. */
export function usePreviewPlaying(): boolean {
  const perf = useContext(Ctx)
  return useSyncExternalStore(
    perf?.preview.subscribe ?? noopSubscribe,
    perf?.preview.getSnapshot ?? falseSnapshot,
    falseSnapshot
  )
}
const noopSubscribe = (): (() => void) => () => undefined
const falseSnapshot = (): boolean => false

export function usePerformance(): PerformanceValue | null {
  return useContext(Ctx)
}

const noop = (): (() => void) => () => {}

export function useLiveState(controller: PerformanceController): LiveState {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot)
}

export function useEngineStatus(engine: AudioEngine | undefined): EngineStatus | null {
  return useSyncExternalStore(
    engine ? (l) => engine.subscribe(l) : noop,
    () => engine?.getStatus() ?? null
  )
}

const stoppedSnapshot = (): 'stopped' => 'stopped'

/** The stage transport, for screens that must defer to a live performance. */
export function useStageTransport(): LiveState['transport'] {
  const perf = useContext(Ctx)
  return useSyncExternalStore(
    perf?.controller.subscribe ?? noopSubscribe,
    perf ? () => perf.controller.getSnapshot().transport : stoppedSnapshot,
    stoppedSnapshot
  )
}
