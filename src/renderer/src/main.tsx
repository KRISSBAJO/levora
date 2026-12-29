import {SongScreen} from './display/SongScreen'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { bridge } from './bridge'
import { openDesk } from './desk'
import { ErrorBoundary } from './components/ErrorBoundary'
import { SettingsProvider } from './settings/SettingsContext'
import { PerformanceProvider } from './audio/PerformanceContext'
import './styles.css'

// Errors outside React (timers, promises) go to the same local error log.
window.addEventListener('error', (e) => {
  void bridge.reportError({ source: 'renderer', message: e.message, stack: e.error?.stack, context: 'window.onerror' })
})
window.addEventListener('unhandledrejection', (e) => {
  const err = e.reason instanceof Error ? e.reason : new Error(String(e.reason))
  void bridge.reportError({ source: 'renderer', message: err.message, stack: err.stack, context: 'unhandledrejection' })
})

const onScreen = location.hash.startsWith('#/display/')
const draw = (): void => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="Levora">
      {onScreen?<SongScreen/>:<SettingsProvider bridge={bridge}>
        <PerformanceProvider>
          <App />
        </PerformanceProvider>
      </SettingsProvider>}
    </ErrorBoundary>
  </StrictMode>
)

// A restore is finished before anything reads what it puts back.
if (onScreen) draw()
else void openDesk(bridge).catch((err) => bridge.reportError({ source: 'renderer', message: (err as Error).message, context: 'restore' })).finally(draw)
