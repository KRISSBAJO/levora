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
  let worker: Worker | null = null
  try {
    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }))
      worker = new Worker(url)
      URL.revokeObjectURL(url)
    }
  } catch {
    worker = null
  }

  if (worker) {
    const w = worker
    return {
      start(onTick) {
        w.onmessage = () => onTick()
        w.postMessage({ cmd: 'start', ms: intervalMs })
      },
      stop() {
        w.postMessage({ cmd: 'stop' })
        w.onmessage = null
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
