/**
 * Automatic updates (Phase 12B).
 *
 * Levora checks for a new version in the background and downloads it only
 * when nothing is playing. It is installed when Levora closes, or when the
 * operator chooses to restart, and never during a performance. Being offline
 * is normal: a failed check waits for the next one and never interrupts.
 */

export type UpdateChannel = 'stable' | 'beta'

export interface UpdateSettings {
  /** Check and download in the background. Off: only when the operator asks. */
  auto: boolean
  /** Beta gets test versions before churches do. */
  channel: UpdateChannel
}

export const DEFAULT_UPDATES: UpdateSettings = { auto: true, channel: 'stable' }

export function sanitizeUpdates(input: unknown, base: UpdateSettings = DEFAULT_UPDATES): UpdateSettings {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  return {
    auto: typeof src.auto === 'boolean' ? src.auto : base.auto,
    channel: src.channel === 'beta' || src.channel === 'stable' ? src.channel : base.channel
  }
}

export type UpdatePhase =
  | 'unsupported' // a development build: nothing to update
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available' // found; downloads when nothing is playing
  | 'downloading'
  | 'ready' // downloaded; installs when Levora closes or restarts
  | 'error'

export interface UpdateStatus {
  phase: UpdatePhase
  current: string
  /** The new version, once one is found. */
  version: string | null
  notes: string | null
  /** 0–100 while downloading. */
  percent: number | null
  error: string | null
  /** True when an update waits because a performance is running. */
  waitingForPerformance: boolean
  checkedAt: string | null
}

export const initialUpdateStatus = (current: string, supported: boolean): UpdateStatus => ({
  phase: supported ? 'idle' : 'unsupported',
  current,
  version: null,
  notes: null,
  percent: null,
  error: null,
  waitingForPerformance: false,
  checkedAt: null
})

/** How often Levora looks for an update in the background. */
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
/** The first background check, after start: not while the operator is setting up. */
export const FIRST_CHECK_DELAY_MS = 5 * 60 * 1000

/** A network failure is expected (offline church); anything else is worth reporting. */
export function isOfflineError(message: string): boolean {
  return /ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|net::ERR_|getaddrinfo|socket hang up|network/i.test(message)
}

/** Release notes arrive as HTML or text, sometimes per version; keep plain, short text. */
export function plainNotes(notes: unknown): string | null {
  const text = Array.isArray(notes)
    ? notes.map((n) => (n && typeof n === 'object' && 'note' in n ? String((n as { note: unknown }).note ?? '') : '')).join('\n')
    : typeof notes === 'string'
      ? notes
      : ''
  const plain = text
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return plain ? plain.slice(0, 2000) : null
}
