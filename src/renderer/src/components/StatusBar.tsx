import { useEffect, useState } from 'react'
import { useEngineStatus, usePerformance } from '../audio/PerformanceContext'
import type { EngineStatus } from '../audio/engine'
import { useRemote } from '../remote/RemoteContext'
import { useOnline } from '../useOnline'

/**
 * The strip along the foot of every screen: is the sound working, which kit
 * is loaded, are phones connected, and the keys worth knowing. It says only
 * what is true now, in a few words, and never moves the screen above it.
 */
export function StatusBar() {
  const perf = usePerformance()
  const status = useEngineStatus(perf?.engine)
  const online = useOnline()
  return (
    <footer
      aria-label="Status"
      className="flex h-8 short:h-7 shrink-0 items-center gap-3 overflow-hidden border-t border-line bg-surface px-3 text-[11.5px] text-muted"
    >
      <AudioState status={status} />
      {status?.deviceWarning && <span className="truncate text-warn">{status.deviceWarning}</span>}
      <Divider />
      <span className="flex shrink-0 items-center gap-1.5">
        Kit <span className="text-text">{status?.kitName ?? '…'}</span>
        {status?.kitLoading && <span>· loading samples…</span>}
        {!!status?.kitErrors && <span className="text-warn">· {status.kitErrors} sample(s) missing, built-in sound used</span>}
      </span>
      <Phones />
      <span className="ml-auto flex shrink-0 items-center gap-3">
        <span className="flex items-center gap-1.5" title="Nothing in a performance needs the internet.">
          <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-muted/60' : 'bg-ok'}`} aria-hidden="true" />
          {online ? 'Online · offline capable' : 'Offline · ready'}
        </span>
        <Divider />
        <span className="hidden items-center gap-3 lg:flex">
          <Key k="F1">Help</Key>
          <Key k="Ctrl B">Navigation</Key>
          <Key k="Esc">Panic</Key>
        </span>
      </span>
    </footer>
  )
}

function AudioState({ status }: { status: EngineStatus | null }) {
  const state = status?.state ?? 'unavailable'
  const dot =
    state === 'running' ? 'bg-ok' : state === 'idle' || state === 'suspended' ? 'bg-ok/60' : state === 'recovering' ? 'bg-warn animate-pulse' : 'bg-danger'
  const text: Record<string, string> = {
    running: `Audio running · ${Math.round((status?.sampleRate ?? 0) / 1000)} kHz · ${status?.outputLatencyMs ?? 0} ms`,
    idle: 'Audio ready · starts on Play',
    suspended: 'Audio ready · starts on Play',
    recovering: 'Audio interrupted · reconnecting, the beat is kept',
    error: status?.message ?? 'Audio device error',
    unavailable: 'No audio output on this system'
  }
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      <span className={state === 'error' || state === 'unavailable' ? 'text-danger' : 'text-text'}>
        {text[state]}
      </span>
    </span>
  )
}

/** Connected phones, and what a phone just did (shown for a few seconds). */
function Phones() {
  const { status, last } = useRemote()
  const [, tick] = useState(0)
  const recent = last && Date.now() - last.at < 4000
  useEffect(() => {
    if (!last) return
    const t = setTimeout(() => tick((n) => n + 1), 4100)
    return () => clearTimeout(t)
  }, [last])
  const connected = status?.devices.filter((d) => d.connected).length ?? 0
  if (!status?.running && !recent) return null
  return (
    <span className="flex shrink-0 items-center gap-1.5" aria-live="polite">
      <Divider />
      <span className={connected ? 'text-text' : ''}>
        {connected ? `${connected} phone${connected === 1 ? '' : 's'} connected` : 'Phone remote on'}
      </span>
      {recent && <span className="rounded bg-accent-soft px-1.5 font-semibold text-accent">{last!.text}</span>}
    </span>
  )
}

function Divider() {
  return <span className="h-3 w-px shrink-0 bg-line" aria-hidden="true" />
}

function Key({ k, children }: { k: string; children: string }) {
  return (
    <span className="flex items-center gap-1">
      <kbd className="rounded border border-line px-1 font-sans text-[10px] font-semibold">{k}</kbd>
      {children}
    </span>
  )
}
