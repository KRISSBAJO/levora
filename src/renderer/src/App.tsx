import {AiStudio} from './pages/AiStudio'
import {Account} from './pages/Account'
import {BandPage} from './drum/ArrangerPanel'
import { Studio, Transport } from './pages/Studio'
import { Credits } from './pages/Credits'
import { HelpPage } from './help/HelpPage'
import { MusiciansPage } from './band/MusiciansPage'
import { TeamPage } from './team/TeamPage'
import { AiPage } from './ai/AiPage'
import { MixerPage } from './mixer/MixerPage'
import { SetlistsPage } from './setlist/SetlistsPage'
import { bridge } from './bridge'
import { useCallback, useEffect, useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { ErrorBoundary } from './components/ErrorBoundary'
import { findRoute, type RouteId } from './navigation'
import { Home } from './pages/Home'
import { Studios } from './pages/Studios'
import { Planned } from './pages/Planned'
import { Settings } from './pages/Settings'
import { LiveStage, type StageAsk } from './live/LiveStage'
import { ServiceCheck } from './live/ServiceCheck'
import { ResumeCard } from './live/ResumeCard'
import { around } from './live/moment'
import { useLibrary } from './setlist/LibraryContext'
import { useEmergencyStop } from './live/useEmergencyStop'
import { useStageTransport } from './audio/PerformanceContext'
import { WordsPage } from './words/WordsPage'
import { SingerPage } from './singer/SingerPage'
import { DrumStudio } from './drum/DrumStudio'
import { KeysStudio } from './keys/KeysStudio'
import { GuitarStudio } from './guitar/GuitarStudio'
import { usePerformance } from './audio/PerformanceContext'
import { SaxStudio } from './sax/SaxStudio'
import { TrumpetStudio } from './sax/TrumpetStudio'
import { GrooveLibrary } from './groove/GrooveLibrary'
import { PatternEditor } from './groove/PatternEditor'
import { MarketPage } from './market/MarketPage'
import { MyLibrary } from './pages/MyLibrary'
import { useSettings } from './settings/SettingsContext'

/** Below this width (tablets, small laptops) navigation collapses to icons. */
const COMPACT_WIDTH = 1100

const routeFromHash = (): RouteId => findRoute(window.location.hash.replace(/^#\/?/, '')).id

export function App() {
  const { settings, update } = useSettings()
  const [route, setRoute] = useState<RouteId>(routeFromHash)
  const [stageMode, setStageModeState] = useState(false)
  useEmergencyStop()
  const performing = useStageTransport() !== 'stopped'
  // While the projector shows the stage, the stage stays loaded behind other pages:
  // the screen stays up and the lyrics keep following the band.
  const [screenLive, setScreenLive] = useState(false)
  const onStage = route === 'live-stage'
  const guests = usePerformance()?.guests
  useEffect(() => guests?.enter(route), [guests, route])
  // Words Only holds the projector the same way.
  const [wordsLive, setWordsLive] = useState(false)
  const onWords = route === 'words'
  // Stage mode is full screen with no navigation: nothing on screen but the band.
  const setStageMode = useCallback((on: boolean) => {
    setStageModeState(on)
    void bridge.setFullScreen(on).catch(() => undefined)
  }, [])
  // Leaving full screen another way (F11, window controls) leaves stage mode too.
  useEffect(() => bridge.onFullScreenChange((on) => !on && setStageModeState(false)), [])
  const compact = useMediaQuery(`(max-width: ${COMPACT_WIDTH - 1}px)`)

  const navigate = useCallback((id: RouteId) => {
    setRoute(id)
    window.location.hash = `/${id}`
  }, [])

  useEffect(() => {
    const onHash = (): void => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const [compactOpen, setCompactOpen] = useState(false)
  const expanded = compact ? compactOpen : (settings?.sidebarExpanded ?? true)
  const toggleSidebar = useCallback(() => {
    if (compact) return setCompactOpen(open => !open)
    if (settings) void update({ sidebarExpanded: !settings.sidebarExpanded })
  }, [compact, settings, update])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'F1') {
        e.preventDefault()
        return navigate('help')
      }
      const mod = e.ctrlKey || e.metaKey
      if (!mod) return
      if (e.key === 'b') {
        e.preventDefault()
        toggleSidebar()
      } else if (e.key === ',') {
        e.preventDefault()
        navigate('settings')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, toggleSidebar])

  // Before the service, and after a crash. Neither ever stands in front of a playing band.
  const lib = useLibrary()
  const [checking, setChecking] = useState(false)
  const [ask, setAsk] = useState<StageAsk | null>(null)
  useEffect(() => { if (performing) setChecking(false) }, [performing])
  useEffect(() => { around.stageMode = stageMode }, [stageMode])
  const go = (id: RouteId): void => { setChecking(false); navigate(id) }

  const item = findRoute(route)
  return (
    <div className="flex h-full">
      {!(stageMode && route === 'live-stage') && (
        <Sidebar active={route} expanded={expanded} onNavigate={navigate} onToggle={toggleSidebar} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
      {settings && (onStage || screenLive) && (
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto" key="live-stage" hidden={!onStage}>
          <ErrorBoundary area="Live Stage" resetKey="live-stage">
            <LiveStage settings={settings} active={onStage} stageMode={stageMode} onStageModeChange={setStageMode} onScreenLive={setScreenLive}
              onCheck={() => setChecking(true)} ask={ask} onAsked={() => setAsk(null)} />
          </ErrorBoundary>
        </main>
      )}
      {(onWords || wordsLive) && (
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto" key="words" hidden={!onWords}>
          <ErrorBoundary area="Words Only" resetKey="words">
            <WordsPage active={onWords} onLive={setWordsLive} />
          </ErrorBoundary>
        </main>
      )}
      {!onStage && !onWords && <main className="min-h-0 min-w-0 flex-1 overflow-y-auto" key={route}>
        <ErrorBoundary area={item.label} resetKey={route}>
          {route === 'account'? <Account/> : route === 'home' ? (
            <Home onNavigate={navigate} onCheck={() => setChecking(true)} />
          ) : route === 'studios' ? (
            <Studios onNavigate={navigate} />
          ) : route === 'studio' ? (
            <Studio onNavigate={navigate} />
          ) : route === 'singer' ? (
            <SingerPage onNavigate={navigate} />
          ) : route === 'ai-assistant' ? (
            <AiPage />
          ) : route === 'musicians' ? (
            <MusiciansPage onNavigate={navigate} />
          ) : route === 'team-screens' ? (
            <TeamPage onNavigate={navigate} />
          ) : route === 'mixer' ? (
            <MixerPage />
          ) : route === 'setlists' ? (
            <SetlistsPage onNavigate={navigate} />
          ) : route === 'marketplace' ? (
            <MarketPage onNavigate={navigate} />
          ) : route === 'groove-library' ? (
            <GrooveLibrary onNavigate={navigate} />
          ) : route === 'pattern-editor' ? (
            <PatternEditor />
          ) : route === 'ai-studio' ? (
            <AiStudio />
          ) : route === 'beat-band' ? (
            <BandPage />
          ) : route === 'drum-studio' ? (
            <DrumStudio />
          ) : route === 'keys-studio' ? (
            <KeysStudio onNavigate={navigate} />
          ) : route === 'guitar-studio' ? (
            <GuitarStudio onNavigate={navigate} />
          ) : route === 'sax-studio' ? (
            <SaxStudio onNavigate={navigate} />
          ) : route === 'trumpet-studio' ? (
            <TrumpetStudio onNavigate={navigate} />
          ) : route === 'my-library' ? (
            <MyLibrary onNavigate={navigate} />
          ) : route === 'settings' ? (
            <Settings />
          ) : route === 'credits' ? (
            <Credits />
          ) : route === 'help' ? (
            <HelpPage onNavigate={navigate} />
          ) : (
            <Planned item={item} />
          )}
        </ErrorBoundary>
      </main>}
      {!onStage && (performing || (route !== 'account' && route !== 'beat-band' && route !== 'words')) && <Transport onNavigate={navigate} />}
      <StatusBar />
      </div>
      {lib.lost && lib.loaded ? <ResumeCard moment={lib.lost} onForget={() => { if (lib.lost?.stageMode) setStageMode(false); lib.forget() }}
        onResume={(section, how) => {
          const m = lib.lost!
          navigate('live-stage')
          if (m.stageMode) setStageMode(true)
          if (m.screen) setAsk({ what: m.screen, title: m.title })
          lib.resume(section, how)
        }} />
        : checking && !performing && <ServiceCheck onClose={() => setChecking(false)} onNavigate={go} onLyrics={() => { setAsk({ what: 'lyrics', title: '' }); go('live-stage') }} />}
    </div>
  )
}

function useMediaQuery(query: string): boolean {
  const get = (): boolean => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false)
  const [matches, setMatches] = useState(get)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(query)
    const onChange = (): void => setMatches(mql.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])
  return matches
}
