import type { NavItem } from '../navigation'
import { Icon } from '../components/Icon'

/** Shown for screens whose roadmap phase has not been built yet. */
export function Planned({ item }: { item: NavItem }) {
  return (
    <div className="mx-auto max-w-3xl px-6 py-10 lg:px-10">
      <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
        <Icon name={item.icon} size={24} />
      </span>
      <h1 className="mt-5 text-3xl font-semibold tracking-tight">{item.label}</h1>
      <p className="mt-2 text-muted">{item.purpose}</p>

      <div className="mt-8 rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Coming in Phase {item.phase}</h2>
          <span className="rounded-full bg-raised px-3 py-1 text-xs font-semibold text-muted">Planned</span>
        </div>
        <ul className="mt-4 space-y-2.5">
          {item.planned.map((p) => (
            <li key={p} className="flex gap-3 text-sm">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              {p}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
