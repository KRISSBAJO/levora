import { useOnline } from '../useOnline'
import { NAV_ITEMS, type RouteId } from '../navigation'
import { Icon, type IconName } from '../components/Icon'
import { useSettings } from '../settings/SettingsContext'
import { useLibrary } from '../setlist/LibraryContext'
import { useEngineStatus, usePerformance } from '../audio/PerformanceContext'

/**
 * Home: what is on stage today, whether Levora is ready, and the way to
 * everything else. Nothing here is needed during worship.
 */
export function Home({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { settings } = useSettings()
  const online = useOnline()
  const lib = useLibrary()
  const perf = usePerformance()
  const audio = useEngineStatus(perf?.engine)
  const service = lib.stageSetlist
  const slots = lib.stageSlots
  const songs = slots.filter((s) => s.song).length

  const quick: { id: RouteId; icon: IconName; label: string; text: string }[] = [
    { id: 'setlists', icon: 'list', label: 'Plan a service', text: 'Songs, keys and running order' },
    { id: 'groove-library', icon: 'library', label: 'Choose grooves', text: '50 grooves in 12 styles' },
    { id: 'musicians', icon: 'users', label: 'Add the band', text: 'Bass, keys, organ, percussion' },
    { id: 'drum-studio', icon: 'drum', label: 'Shape the kit', text: 'Tune drums, load samples' },
    { id: 'mixer', icon: 'sliders', label: 'Mix and outputs', text: 'Levels, click and pedals' },
    { id: 'help', icon: 'help', label: 'Learn Levora', text: 'Guides and tutorials, offline' }
  ]
  const label = (id: RouteId): string => NAV_ITEMS.find((n) => n.id === id)?.label ?? ''

  const audioOk = !audio || audio.state === 'running' || audio.state === 'idle' || audio.state === 'suspended'

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 lg:px-10">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">The virtual worship musician</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight lg:text-[34px]">Welcome to Levora</h1>
        <p className="mt-1.5 max-w-2xl text-muted">
          A drummer that keeps time, follows the worship leader and stops the moment you need silence.
        </p>
      </header>

      <div className="mt-8 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        {/* On stage */}
        <section
          aria-label="On stage"
          className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6"
          style={{ backgroundImage: 'radial-gradient(600px 260px at 100% 0%, var(--accent-soft), transparent 70%)' }}
        >
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted">On stage</div>
          {service ? (
            <>
              <h2 className="mt-2 truncate text-2xl font-semibold tracking-tight">{service.name}</h2>
              <p className="mt-1 text-sm text-muted">
                {service.date && !service.name.includes(service.date) ? `${service.date} · ` : ''}
                {slots.length} item{slots.length === 1 ? '' : 's'} · {songs} song{songs === 1 ? '' : 's'}
                {lib.rehearsal.on ? ` · Rehearsal ${lib.rehearsal.tempoPercent}%` : ''}
              </p>
              <ol className="mt-5 grid gap-x-6 sm:grid-cols-2">
                {slots.slice(0, 8).map((slot, i) => (
                  <li key={i} className="flex items-center gap-3 border-t border-line py-2 text-sm">
                    <span className={`w-5 text-right tabular-nums ${i === lib.stageIndex ? 'text-accent' : 'text-muted'}`}>{i + 1}</span>
                    <span className={`flex-1 truncate ${slot.song ? 'font-semibold' : 'text-muted'}`}>{slot.label}</span>
                    {slot.song && <span className="text-xs tabular-nums text-muted">{slot.song.bpm} BPM</span>}
                  </li>
                ))}
              </ol>
              {slots.length > 8 && <p className="mt-1 text-xs text-muted">and {slots.length - 8} more</p>}
            </>
          ) : (
            <>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">Free play</h2>
              <p className="mt-1 max-w-md text-sm text-muted">
                No service is on stage. Play at {settings?.defaultTempo ?? 72} BPM in {settings?.defaultTimeSignature ?? '4/4'}, or plan a
                service with its songs in order.
              </p>
            </>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('live-stage')}
              className="lit inline-flex min-h-11 items-center gap-2 rounded-xl border px-5 text-sm font-semibold"
            >
              <Icon name="stage" size={18} /> Open {label('live-stage')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('setlists')}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised"
            >
              {service ? 'Edit the service' : 'Plan a service'}
            </button>
          </div>
        </section>

        {/* Ready */}
        <section aria-label="Readiness" className="rounded-3xl border border-line bg-surface p-6">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted">Ready for worship</div>
          <ul className="mt-3 divide-y divide-line">
            <Check ok label="Offline ready" detail={online ? 'Nothing in a performance needs the internet.' : 'No internet. Levora runs fully offline.'} />
            <Check
              ok={audioOk}
              label="Audio engine"
              detail={
                audio?.state === 'running'
                  ? `Running · ${audio.outputLatencyMs} ms output latency`
                  : audioOk
                    ? 'Ready · starts on Play'
                    : audio?.message ?? 'No audio output found'
              }
            />
            <Check ok label="Drum kit" detail={audio?.kitName ?? 'Levora Studio (built-in)'} />
            <Check ok label="Library saved locally" detail="Songs, services and settings stay on this computer." />
          </ul>
          <button type="button" onClick={() => onNavigate('settings')} className="mt-3 min-h-10 text-sm font-semibold text-accent hover:underline">
            Settings
          </button>
        </section>
      </div>

      <section className="mt-10">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted">Prepare</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {quick.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => onNavigate(q.id)}
              className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:border-line-strong hover:bg-raised/60"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <Icon name={q.icon} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{q.label}</span>
                <span className="block truncate text-sm text-muted">{q.text}</span>
              </span>
              <Icon name="chevron" size={16} className="rotate-180 text-muted transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

function Check({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex gap-3 py-2.5">
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn'}`}
        aria-hidden="true"
      >
        <Icon name={ok ? 'check' : 'alert'} size={13} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block truncate text-[13px] text-muted">{detail}</span>
      </span>
    </li>
  )
}
