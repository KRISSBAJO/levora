import {
  DEFAULT_SETTINGS,
  LATENCY_MODES,
  MAX_TEMPO,
  MIN_TEMPO,
  TIME_SIGNATURES,
  type AppSettings,
  type LatencyMode,
  type ThemePreference,
  type TimeSignature
} from './types'

const THEMES: readonly ThemePreference[] = ['dark', 'light', 'system']

/**
 * Validates an untrusted settings object (from disk or IPC) and returns a
 * complete, safe AppSettings. Unknown keys are dropped; invalid values fall
 * back to the defaults, so a corrupt value can never stop the app starting.
 */
export function sanitizeSettings(input: unknown, base: AppSettings = DEFAULT_SETTINGS): AppSettings {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const out: AppSettings = { ...base }

  if (THEMES.includes(src.theme as ThemePreference)) out.theme = src.theme as ThemePreference
  if (typeof src.sidebarExpanded === 'boolean') out.sidebarExpanded = src.sidebarExpanded
  if (typeof src.confirmQuitDuringPerformance === 'boolean') {
    out.confirmQuitDuringPerformance = src.confirmQuitDuringPerformance
  }
  if (typeof src.defaultTempo === 'number' && Number.isFinite(src.defaultTempo)) {
    out.defaultTempo = Math.round(Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, src.defaultTempo)))
  }
  if (TIME_SIGNATURES.includes(src.defaultTimeSignature as TimeSignature)) {
    out.defaultTimeSignature = src.defaultTimeSignature as TimeSignature
  }
  if (typeof src.outputDeviceId === 'string' && src.outputDeviceId.length <= 512) {
    out.outputDeviceId = src.outputDeviceId
  }
  if (LATENCY_MODES.includes(src.latencyMode as LatencyMode)) out.latencyMode = src.latencyMode as LatencyMode
  if (isUnit(src.masterVolume)) out.masterVolume = src.masterVolume
  if (isUnit(src.clickVolume)) out.clickVolume = src.clickVolume
  if (typeof src.metronome === 'boolean') out.metronome = src.metronome
  if (typeof src.activeKitId === 'string' && src.activeKitId.length <= 100) out.activeKitId = src.activeKitId
  return out
}

function isUnit(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
}
