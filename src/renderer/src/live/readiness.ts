import type { EngineStatus } from '../audio/engine'

export type CheckLevel = 'ok' | 'warn' | 'fail'

export interface ReadinessCheck {
  id: 'audio' | 'device' | 'kit' | 'groove' | 'storage' | 'internet'
  label: string
  level: CheckLevel
  detail: string
}

export interface Readiness {
  level: CheckLevel
  /** Short text for the badge. */
  summary: string
  checks: ReadinessCheck[]
}

/**
 * Can the stage run a service right now, with no internet? Everything the
 * band needs must already be on this computer and in memory.
 */
export function readiness(input: {
  status: EngineStatus | null
  /** Name of the groove Play (or the next bar) will use; '' if none. */
  grooveName: string
  /** Running in the desktop app (data saved to disk), not the browser preview. */
  desktop: boolean
  online: boolean
}): Readiness {
  const { status } = input
  const checks: ReadinessCheck[] = []

  const state = status?.state ?? 'unavailable'
  checks.push(
    state === 'running' || state === 'idle' || state === 'suspended'
      ? { id: 'audio', label: 'Audio engine', level: 'ok', detail: state === 'running' ? `Running at ${Math.round((status!.sampleRate || 0) / 1000)} kHz` : 'Ready, starts on Play' }
      : state === 'recovering'
        ? { id: 'audio', label: 'Audio engine', level: 'warn', detail: 'Reconnecting to the audio device' }
        : { id: 'audio', label: 'Audio engine', level: 'fail', detail: status?.message ?? 'No audio output available' }
  )

  checks.push(
    status?.deviceWarning
      ? { id: 'device', label: 'Output device', level: 'warn', detail: status.deviceWarning }
      : { id: 'device', label: 'Output device', level: 'ok', detail: status?.deviceId ? 'Chosen output connected' : 'System default output' }
  )

  checks.push(
    !status
      ? { id: 'kit', label: 'Drum kit', level: 'warn', detail: 'Not loaded yet' }
      : status.kitLoading
        ? { id: 'kit', label: 'Drum kit', level: 'warn', detail: `Loading ${status.kitName || 'kit'} into memory` }
        : status.kitErrors > 0
          ? { id: 'kit', label: 'Drum kit', level: 'warn', detail: `${status.kitErrors} sample(s) of ${status.kitName} missing; the built-in sound plays instead` }
          : { id: 'kit', label: 'Drum kit', level: 'ok', detail: `${status.kitName} loaded in memory` }
  )

  checks.push(
    input.grooveName
      ? { id: 'groove', label: 'Groove', level: 'ok', detail: `${input.grooveName} ready` }
      : { id: 'groove', label: 'Groove', level: 'fail', detail: 'No groove for this time signature' }
  )

  checks.push(
    input.desktop
      ? { id: 'storage', label: 'Library', level: 'ok', detail: 'Kits, grooves and settings are saved on this computer' }
      : { id: 'storage', label: 'Library', level: 'warn', detail: 'Browser preview: kits and grooves are not saved' }
  )

  checks.push({
    id: 'internet',
    label: 'Internet',
    level: 'ok',
    detail: input.online ? 'Connected, but nothing on stage needs it' : 'Offline. Nothing on stage needs the internet'
  })

  const level: CheckLevel = checks.some((c) => c.level === 'fail') ? 'fail' : checks.some((c) => c.level === 'warn') ? 'warn' : 'ok'
  const summary =
    level === 'ok'
      ? 'Ready offline'
      : level === 'warn'
        ? `Ready offline · ${checks.filter((c) => c.level === 'warn').length} to check`
        : 'Not ready'
  return { level, summary, checks }
}
