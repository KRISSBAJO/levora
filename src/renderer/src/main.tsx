import {SongScreen} from './display/SongScreen'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { bridge } from './bridge'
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary area="Levora">
      {location.hash.startsWith('#/display/')?<SongScreen/>:<SettingsProvider bridge={bridge}>
        <PerformanceProvider>
          <App />
        </PerformanceProvider>
      </SettingsProvider>}
    </ErrorBoundary>
  </StrictMode>
)
