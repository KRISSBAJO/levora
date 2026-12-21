import { HelpPage } from './help/HelpPage'
import { MusiciansPage } from './band/MusiciansPage'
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
import { Planned } from './pages/Planned'
import { Settings } from './pages/Settings'
import { LiveStage } from './live/LiveStage'
import { DrumStudio } from './drum/DrumStudio'
import { GrooveLibrary } from './groove/GrooveLibrary'
import { PatternEditor } from './groove/PatternEditor'
import { MyLibrary } from './pages/MyLibrary'
import { useSettings } from './settings/SettingsContext'

/** Below this width (tablets, small laptops) navigation collapses to icons. */
const COMPACT_WIDTH = 1100

const routeFromHash = (): RouteId => findRoute(window.location.hash.replace(/^#\/?/, '')).id

export function App() {
  const { settings, update } = useSettings()
  const [route, setRoute] = useState<RouteId>(routeFromHash)
  const [stageMode, setStageModeState] = useState(false)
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

  const expanded = (settings?.sidebarExpanded ?? true) && !compact
  const toggleSidebar = useCallback(() => {
    if (settings) void update({ sidebarExpanded: !settings.sidebarExpanded })
  }, [settings, update])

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

  const item = findRoute(route)
  return (
    <div className="flex h-full">
      {!(stageMode && route === 'live-stage') && (
        <Sidebar active={route} expanded={expanded} onNavigate={navigate} onToggle={toggleSidebar} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto" key={route}>
        <ErrorBoundary area={item.label} resetKey={route}>
          {route === 'home' ? (
            <Home onNavigate={navigate} />
          ) : route === 'live-stage' ? (
            settings && <LiveStage settings={settings} stageMode={stageMode} onStageModeChange={setStageMode} />
          ) : route === 'ai-assistant' ? (
            <AiPage />
          ) : route === 'musicians' ? (
            <MusiciansPage onNavigate={navigate} />
          ) : route === 'mixer' ? (
            <MixerPage />
          ) : route === 'setlists' ? (
            <SetlistsPage onNavigate={navigate} />
          ) : route === 'groove-library' ? (
            <GrooveLibrary onNavigate={navigate} />
          ) : route === 'pattern-editor' ? (
            <PatternEditor />
          ) : route === 'drum-studio' ? (
            <DrumStudio />
          ) : route === 'my-library' ? (
            <MyLibrary onNavigate={navigate} />
          ) : route === 'settings' ? (
            <Settings />
          ) : route === 'help' ? (
            <HelpPage onNavigate={navigate} />
          ) : (
            <Planned item={item} />
          )}
        </ErrorBoundary>
      </main>
      <StatusBar />
      </div>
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
