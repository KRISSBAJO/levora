import { sanitizeAi } from './ai/settings'
import { sanitizeBand } from './band/settings'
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
import { sanitizeMixer, sanitizePresets, sanitizeRouting } from './mixer'
import { sanitizeHardware } from './hardware'
import { sanitizeRemote } from './remote'
import { sanitizeBackup } from './backup'
import { sanitizeUpdates } from './updates'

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
  if (typeof src.playIntro === 'boolean') out.playIntro = src.playIntro
  if (typeof src.stageSetlistId === 'string' && src.stageSetlistId.length <= 100) out.stageSetlistId = src.stageSetlistId
  if (typeof src.stageSetlistIndex === 'number' && Number.isInteger(src.stageSetlistIndex)) {
    out.stageSetlistIndex = Math.min(99, Math.max(0, src.stageSetlistIndex))
  }
  if (src.grooveSlots && typeof src.grooveSlots === 'object') {
    const slots = src.grooveSlots as Record<string, unknown>
    const next = { ...out.grooveSlots }
    for (const sig of TIME_SIGNATURES) {
      const slot = slots[sig] as Record<string, unknown> | undefined
      if (!slot || typeof slot !== 'object') continue
      const id = (v: unknown, keep: string): string => (typeof v === 'string' && v.length <= 100 ? v : keep)
      next[sig] = { worship: id(slot.worship, next[sig].worship), praise: id(slot.praise, next[sig].praise) }
    }
    out.grooveSlots = next
  }
  if ('mixer' in src) out.mixer = sanitizeMixer(src.mixer, out.mixer)
  if ('routing' in src) out.routing = sanitizeRouting(src.routing, out.routing)
  if ('mixerPresets' in src) out.mixerPresets = sanitizePresets(src.mixerPresets)
  if ('hardware' in src) out.hardware = sanitizeHardware(src.hardware, out.hardware)
  if ('remote' in src) out.remote = sanitizeRemote(src.remote, out.remote)
  if ('ai' in src) out.ai = sanitizeAi(src.ai, out.ai)
  if ('band' in src) out.band = sanitizeBand(src.band)
  if ('backup' in src) out.backup = sanitizeBackup(src.backup, out.backup)
  if ('updates' in src) out.updates = sanitizeUpdates(src.updates, out.updates)
  return out
}

function isUnit(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
}
