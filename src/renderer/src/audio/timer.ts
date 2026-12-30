/**
 * Wakes the scheduler every few milliseconds.
 *
 * The wake-up does NOT decide when sound plays: the scheduler always plays
 * against the audio clock with a lookahead, so a late wake-up costs nothing
 * as long as it is shorter than the lookahead. The timer runs in a Web
 * Worker, whose timers are not throttled when the window is in the
 * background, with a main-thread fallback where workers are unavailable.
 */
export interface TickSource {
  start(onTick: () => void): void
  stop(): void
  /** Shuts the timer down for good, or until it is started again. A stopped worker otherwise stays for as long as the app runs. */
  close?(): void
}

const WORKER_SOURCE = `
let id = null;
onmessage = (e) => {
  if (e.data && e.data.cmd === 'start') {
    clearInterval(id);
    id = setInterval(() => postMessage(0), e.data.ms);
  } else if (e.data && e.data.cmd === 'stop') {
    clearInterval(id);
    id = null;
  }
};`

export function createTickSource(intervalMs = 20): TickSource {
  const make = (): Worker | null => {
    try {
      if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') return null
      const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }))
      const made = new Worker(url)
      URL.revokeObjectURL(url)
      return made
    } catch {
      return null
    }
  }
  let worker = make()

  if (worker) {
    return {
      start(onTick) {
        worker ??= make()
        if (!worker) return
        worker.onmessage = () => onTick()
        worker.postMessage({ cmd: 'start', ms: intervalMs })
      },
      stop() {
        if (!worker) return
        worker.postMessage({ cmd: 'stop' })
        worker.onmessage = null
      },
      close() {
        worker?.terminate()
        worker = null
      }
    }
  }

  let id: ReturnType<typeof setInterval> | null = null
  return {
    start(onTick) {
      if (id) clearInterval(id)
      id = setInterval(onTick, intervalMs)
    },
    stop() {
      if (id) clearInterval(id)
      id = null
    }
  }
}
