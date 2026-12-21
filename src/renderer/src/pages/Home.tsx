import { useEffect, useState } from 'react'
import { COMPLETED_PHASE, NAV_ITEMS, PHASES, type RouteId } from '../navigation'
import { Icon } from '../components/Icon'
import { useSettings } from '../settings/SettingsContext'

export function Home({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { settings } = useSettings()
  const online = useOnline()
  const quick = NAV_ITEMS.filter((n) => ['live-stage', 'drum-studio', 'groove-library', 'setlists'].includes(n.id))

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 lg:px-10">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">The virtual worship musician</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight lg:text-4xl">Welcome to Levora</h1>
        <p className="mt-2 max-w-2xl text-muted">
          A drummer that keeps time, follows the worship leader and stops the moment you need silence.
        </p>
      </header>

      <section aria-label="Readiness" className="mt-8 grid gap-4 sm:grid-cols-3">
        <Status
          ok
          label="Offline ready"
          detail={online ? 'Online now. Nothing in a performance needs the internet.' : 'No internet. Levora runs fully offline.'}
        />
        <Status ok label="Library saved locally" detail="Settings and data are kept on this computer." />
        <Status
          ok
          label="Audio engine"
          detail="Sample-accurate clock, count-in, metronome and emergency stop. Plays your kit from the Drum Studio."
        />
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Quick access</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {quick.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="group min-h-36 rounded-2xl border border-line bg-surface p-5 text-left transition-colors hover:border-accent/60"
            >
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Icon name={item.icon} />
              </span>
              <span className="mt-4 block font-semibold">{item.label}</span>
              <span className="mt-1 block text-sm text-muted">{item.purpose}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-10 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-2xl border border-line bg-surface p-6">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Build progress</h2>
            <span className="text-sm text-muted">
              Phase {COMPLETED_PHASE} of {PHASES.length}
            </span>
          </div>
          <ol className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {PHASES.map((p) => {
              const done = p.n <= COMPLETED_PHASE
              const next = p.n === COMPLETED_PHASE + 1
              return (
                <li key={p.n} className="flex items-center gap-3 text-sm">
                  <span
                    className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      done ? 'bg-ok text-bg' : next ? 'bg-accent text-accent-ink' : 'bg-raised text-muted'
                    }`}
                  >
                    {done ? <Icon name="check" size={14} /> : p.n}
                  </span>
                  <span className={done || next ? '' : 'text-muted'}>{p.name}</span>
                </li>
              )
            })}
          </ol>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold">Session defaults</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <Row term="Tempo" value={settings ? `${settings.defaultTempo} BPM` : '…'} />
            <Row term="Time signature" value={settings?.defaultTimeSignature ?? '…'} />
          </dl>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="mt-5 min-h-11 text-sm font-semibold text-accent hover:underline"
          >
            Change in Settings
          </button>
        </div>
      </section>
    </div>
  )
}

function Status({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-center gap-2 font-semibold">
        <span className={`size-2.5 rounded-full ${ok ? 'bg-ok' : 'bg-muted'}`} aria-hidden="true" />
        {label}
      </div>
      <p className="mt-2 text-sm text-muted">{detail}</p>
    </div>
  )
}

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted">{term}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  )
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = (): void => setOnline(true)
    const down = (): void => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}
