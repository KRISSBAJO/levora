/**
 * Settings for the AI drummer. Everything is off until the operator turns it
 * on, and the operator can always turn it off from the stage.
 */
export type AiMode = 'off' | 'suggest' | 'auto'
export type InputChannel = 'mix' | 'left' | 'right'

export interface AiSettings {
  /** Off: the AI does nothing. Suggest: it proposes, the operator confirms. Auto: it acts when it is sure enough. */
  mode: AiMode
  /** Confidence (0.5–0.99) needed to act on its own in Auto. */
  threshold: number
  /** Nudge the stage tempo towards the band's (in Suggest, propose it). */
  followTempo: boolean
  /** Furthest the tempo may move from where the song started, in percent. */
  maxTempoDrift: number
  /** Musical timing and dynamics instead of plain random variation. */
  smartHumanize: boolean
  /** Listen to an input (microphone or keyboard). */
  listen: boolean
  inputDeviceId: string
  inputChannel: InputChannel
  /** Spoken worship-leader cues. */
  voice: boolean
}

export const DEFAULT_AI: AiSettings = {
  mode: 'off',
  threshold: 0.8,
  followTempo: true,
  maxTempoDrift: 8,
  smartHumanize: true,
  listen: false,
  inputDeviceId: '',
  inputChannel: 'mix',
  voice: false
}

const num = (v: unknown, lo: number, hi: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d

export function sanitizeAi(input: unknown, base: AiSettings = DEFAULT_AI): AiSettings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  return {
    mode: s.mode === 'suggest' || s.mode === 'auto' || s.mode === 'off' ? s.mode : base.mode,
    threshold: Math.round(num(s.threshold, 0.5, 0.99, base.threshold) * 100) / 100,
    followTempo: typeof s.followTempo === 'boolean' ? s.followTempo : base.followTempo,
    maxTempoDrift: Math.round(num(s.maxTempoDrift, 1, 20, base.maxTempoDrift)),
    smartHumanize: typeof s.smartHumanize === 'boolean' ? s.smartHumanize : base.smartHumanize,
    listen: typeof s.listen === 'boolean' ? s.listen : base.listen,
    inputDeviceId: typeof s.inputDeviceId === 'string' ? s.inputDeviceId.slice(0, 200) : base.inputDeviceId,
    inputChannel: s.inputChannel === 'left' || s.inputChannel === 'right' || s.inputChannel === 'mix' ? s.inputChannel : base.inputChannel,
    voice: typeof s.voice === 'boolean' ? s.voice : base.voice
  }
}
