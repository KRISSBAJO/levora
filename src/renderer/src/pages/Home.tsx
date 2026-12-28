import { readFavorites } from './Studio'
import { readiness } from '../live/readiness'
import { useOnline } from '../useOnline'
import { NAV_ITEMS, type RouteId } from '../navigation'
import { Icon, type IconName } from '../components/Icon'
import { useSettings } from '../settings/SettingsContext'
import { useLibrary } from '../setlist/LibraryContext'
import { useGrooves, useEngineStatus, usePerformance } from '../audio/PerformanceContext'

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
  const { grooves } = useGrooves()
  const favorites = readFavorites()
  const saved = grooves.filter(g => favorites.includes(g.id))
  const today = new Date()
  const localDate = new Date(today.getTime() - today.getTimezoneOffset()*60000).toISOString().slice(0,10)
  const upcoming = lib.setlists.filter(s => s.date >= localDate).sort((a,b) => a.date.localeCompare(b.date))
  const service = lib.stageSetlist
  const slots = lib.stageSlots
  const songs = slots.filter((s) => s.song).length

  const quick: { id: RouteId; icon: IconName; label: string; text: string }[] = [
    { id: 'pattern-editor', icon: 'grid', label: 'Edit patterns', text: 'Build beats and fills' },
    { id: 'groove-library', icon: 'library', label: 'Choose grooves', text: 'Explore the groove library' },
    { id: 'musicians', icon: 'users', label: 'Add the band', text: 'Bass, keys, organ, percussion' },
    { id: 'drum-studio', icon: 'drum', label: 'Shape the kit', text: 'Tune drums, load samples' },
    { id: 'keys-studio', icon: 'keys', label: 'Play the keys', text: 'Piano, organ, one-finger chords' },
    { id: 'mixer', icon: 'sliders', label: 'Mix and outputs', text: 'Levels, click and pedals' },
    { id: 'help', icon: 'help', label: 'Learn Levora', text: 'Guides and tutorials, offline' }
  ]
  const label = (id: RouteId): string => NAV_ITEMS.find((n) => n.id === id)?.label ?? ''

  const ready = readiness({
    status: audio,
    grooveName: perf?.controller.getSnapshot().grooveName || perf?.controller.upcoming()?.groove.name || '',
    desktop: !!window.levora,
    online
  })
  const tempo = settings?.defaultTempo ?? 72
  return (
    <div className="dashboard mx-auto max-w-[1400px] px-5 py-6 lg:px-8 xl:px-10 short:py-4">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 short:mb-3">
        <h1 className="text-[30px] font-bold tracking-[-0.05em]">Welcome to <em>Levora</em></h1>
        <div className="flex items-center gap-4">
          <span className="text-[13px] font-semibold text-muted">
            {new Date().toLocaleDateString(undefined, {weekday:'long', month:'long', day:'numeric'})}
          </span>
          <button type="button" aria-label="Open settings" onClick={() => onNavigate('settings')}
            className="rounded-full border border-line bg-surface p-2.5 hover:text-accent"><Icon name="gear" size={18}/></button>
        </div>
      </header>
      <section aria-label="On stage" className="stage-banner">
        <div className="relative">
          <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.19em] text-[#ffbd70]">
            <Icon name="wave" size={21} /> {lib.rehearsal.on ? 'Rehearsal' : 'On stage'}
          </div>
          <h2 className="mt-3 truncate text-[clamp(34px,4vw,62px)] font-bold leading-[1.12] tracking-[-.055em]" title={service?.name}>
            {service?.name ?? 'Free play'}
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold text-[#e1d8d0]">
            {service ? (
              <span>{service.date && !service.name.includes(service.date) && service.date + ' · '}{slots.length} {slots.length === 1 ? 'item' : 'items'} · {songs} {songs === 1 ? 'song' : 'songs'}</span>
            ) : (
              <><span className="flex items-center gap-1.5"><Icon name="metronome" size={17}/>{tempo} BPM</span>
              <span className="border-x border-white/20 px-3">{settings?.defaultTimeSignature ?? '4/4'}</span>
              <span className="truncate">{audio?.kitName ?? 'Levora Studio'}</span></>
            )}
            {lib.rehearsal.on && <span>{lib.rehearsal.tempoPercent}% speed</span>}
          </div>
          <div className="mt-7 flex flex-wrap gap-3 short:mt-5">
            <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/30 bg-black/40 px-4 text-sm font-bold hover:bg-white/10" onClick={() => onNavigate('studio')}>
              <Icon name="wave" size={18}/> Studio
            </button>
            <button type="button" onClick={() => onNavigate('live-stage')}
              className="lit inline-flex min-h-11 items-center gap-2 rounded-full border px-5 text-sm font-extrabold">
              <Icon name="play" size={17} className="fill-current" /> Open {label('live-stage')}
            </button>
            <button type="button" onClick={() => onNavigate('setlists')}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/30 bg-black/40 px-5 text-sm font-bold hover:bg-white/10">
              <Icon name={service ? 'list' : 'plus'} size={17}/>{service ? 'Edit the service' : 'Plan a service'}
            </button>
          </div>
        </div>
      </section>
      {service && <section className="panel mt-5 p-5">
        <h2 className="font-bold">Service order</h2>
        <ol className="mt-3 grid gap-x-6 sm:grid-cols-2">
          {slots.slice(0, 8).map((slot, i) => (
            <li key={i} className="flex items-center gap-3 border-t border-line py-2 text-sm">
              <span className={`w-5 text-right tabular-nums ${i === lib.stageIndex ? 'text-accent' : 'text-muted'}`}>{i + 1}</span>
              <span className={`flex-1 truncate ${slot.song ? 'font-semibold' : 'text-muted'}`}>{slot.label}</span>
              {slot.song && <span className="text-xs tabular-nums text-muted">{slot.song.bpm} BPM</span>}
            </li>
          ))}
        </ol>
        {slots.length > 8 && <p className="mt-1 text-xs text-muted">and {slots.length - 8} more</p>}

      </section>}
      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(275px,1fr)] short:mt-4">
        <section className="flex flex-col">
          <h2 className="mb-3 text-lg font-bold tracking-tight">Quick actions</h2>
          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            {quick.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => onNavigate(q.id)}
                className="group flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 short:p-3 text-left transition-colors hover:border-accent/60 hover:bg-raised/60"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Icon name={q.icon} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold">{q.label}</span>
                  <span className="mt-0.5 block text-xs text-muted">{q.text}</span>
                </span>
                <Icon name="chevron" size={16} className="rotate-180 text-muted transition-transform group-hover:translate-x-0.5" />
              </button>
            ))}

          </div>
        </section>
        <section aria-label="Readiness" className="flex flex-col">
          <h2 className="mb-3 text-lg font-bold tracking-tight">Stage readiness</h2>
          <div className="panel flex-1 px-5 pb-2">
            <ul className="mt-2 divide-y divide-line">
              {ready.checks.filter(c => c.level !== 'ok' || !['device', 'internet'].includes(c.id)).map(c => (
                <Check key={c.id} ok={c.level === 'ok'} label={c.label} detail={c.detail} />
              ))}
            </ul>
          </div>
        </section>
      </div>
      {(saved.length + upcoming.length + lib.history.length > 0) && <div className="mt-5 grid gap-4 md:grid-cols-3">
        {[
          { title:'Recent performances', route:'setlists', rows:lib.history.map(r => r.title+' · '+r.bpm+' BPM') },
          { title:'Upcoming services', route:'setlists', rows:upcoming.map(s => s.name+' · '+s.date) },
          { title:'Favorite grooves', route:'studio', rows:saved.map(g => g.name+' · '+g.timeSignature) }
        ].map(group => group.rows.length > 0 && <button key={group.title} className="panel p-4 text-left hover:border-accent" onClick={() => onNavigate(group.route as RouteId)}>
          <span className="font-bold">{group.title} ↗</span>
          {group.rows.slice(0,3).map((row,i) => <span className="mt-2 block truncate text-sm text-muted" key={i}>{row}</span>)}
        </button>)}
      </div>}
    </div>
  )
}

function Check({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex gap-3 py-3 short:py-2">
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn'}`}
        aria-hidden="true"
      >
        <Icon name={ok ? 'check' : 'alert'} size={13} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-muted">{detail}</span>
      </span>
    </li>
  )
}
