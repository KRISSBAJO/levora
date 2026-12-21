/**
 * Speech recognition for worship-leader cues.
 *
 * Levora does not ship an offline speech model yet. The only recognizer
 * available here is the browser's, which sends audio to an online service
 * and does not work in the desktop app. It is used only when the operator
 * turns Voice on and is told so plainly; cues can always be tried by typing.
 */
export type SpeechStatus =
  | { state: 'off' }
  | { state: 'listening' }
  | { state: 'unavailable'; message: string }
  | { state: 'error'; message: string }

export interface SpeechEngine {
  readonly online: boolean
  start(onText: (text: string, confidence: number) => void, onStatus: (s: SpeechStatus) => void): void
  stop(): void
}

interface RecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

const NOT_OFFLINE =
  'Spoken cues need a speech recognizer. Levora has no offline one yet, and this system has none built in. Type a cue below to try the responses.'

export function createSpeechEngine(): SpeechEngine {
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike }
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  let rec: RecognitionLike | null = null
  let wanted = false
  return {
    online: true,
    start(onText, onStatus) {
      if (!Ctor) {
        onStatus({ state: 'unavailable', message: NOT_OFFLINE })
        return
      }
      wanted = true
      const r = new Ctor()
      rec = r
      r.continuous = true
      r.interimResults = false
      r.lang = 'en-US'
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]
          if (res.isFinal && res[0]) onText(res[0].transcript, res[0].confidence || 0.8)
        }
      }
      r.onerror = (e) => {
        if (e.error === 'no-speech' || e.error === 'aborted') return
        wanted = false
        onStatus(
          e.error === 'network' || e.error === 'service-not-allowed'
            ? { state: 'unavailable', message: NOT_OFFLINE }
            : e.error === 'not-allowed'
              ? { state: 'error', message: 'Levora was not allowed to use the microphone.' }
              : { state: 'error', message: `Speech recognition stopped: ${e.error}` }
        )
      }
      // The recognizer ends on its own after a while; keep it going while Voice is on.
      r.onend = () => {
        if (wanted && rec === r) {
          try {
            r.start()
          } catch {
            /* already started */
          }
        }
      }
      try {
        r.start()
        onStatus({ state: 'listening' })
      } catch (err) {
        onStatus({ state: 'error', message: (err as Error).message })
      }
    },
    stop() {
      wanted = false
      rec?.stop()
      rec = null
    }
  }
}
