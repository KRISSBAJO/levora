import { NAV_GROUPS, NAV_ITEMS, type NavItem, type RouteId } from '../navigation'
import { Icon, LevoraMark } from './Icon'
import { useLiveState, usePerformance } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'

/** Pulsing dot on Live Stage while music plays, so it is visible from every screen. */
function LiveDot({ controller, expanded }: { controller: PerformanceController; expanded: boolean }) {
  const state = useLiveState(controller)
  if (state.transport === 'stopped') return null
  return (
    <span
      role="status"
      aria-label="Performance running"
      className={`size-2.5 shrink-0 animate-pulse rounded-full bg-ok ${expanded ? '' : 'absolute top-2 right-2'}`}
    />
  )
}

interface Props {
  active: RouteId
  expanded: boolean
  onNavigate(id: RouteId): void
  onToggle(): void
}

export function Sidebar({ active, expanded, onNavigate, onToggle }: Props) {
  const perf = usePerformance()
  const groups = Object.keys(NAV_GROUPS) as NavItem['group'][]
  return (
    <nav
      aria-label="Main"
      className={`flex h-full shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200 ${
        expanded ? 'w-60' : 'w-[76px]'
      }`}
    >
      <div className="flex h-16 items-center gap-3 px-6">
        <LevoraMark />
        {expanded && <span className="text-lg font-semibold tracking-tight">Levora</span>}
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {groups.map((group) => (
          <div key={group} className="mt-4 first:mt-1">
            {expanded ? (
              <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                {NAV_GROUPS[group]}
              </div>
            ) : (
              <div className="mx-3 mb-2 border-t border-line first:hidden" />
            )}
            {NAV_ITEMS.filter((n) => n.group === group).map((item) => {
              const isActive = item.id === active
              return (
                <button
                  key={item.id}
                  type="button"
                  title={expanded ? undefined : item.label}
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`group relative flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors ${
                    isActive ? 'bg-accent-soft font-semibold text-accent' : 'text-muted hover:bg-raised hover:text-text'
                  } ${expanded ? '' : 'justify-center'}`}
                >
                  <Icon name={item.icon} />
                  {expanded && <span className="flex-1 truncate">{item.label}</span>}
                  {item.id === 'live-stage' && perf && <LiveDot controller={perf.controller} expanded={expanded} />}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <button
        type="button"
        title={expanded ? undefined : 'Help (F1)'}
        aria-label="Help"
        aria-current={active === 'help' ? 'page' : undefined}
        onClick={() => onNavigate('help')}
        className={`mx-3 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
          active === 'help' ? 'bg-accent-soft font-semibold text-accent' : 'text-muted hover:bg-raised hover:text-text'
        } ${expanded ? '' : 'justify-center'}`}
      >
        <Icon name="help" />
        {expanded && <span>Help</span>}
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
        className="mx-3 mb-3 flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm text-muted hover:bg-raised hover:text-text"
      >
        <Icon name="chevron" className={expanded ? '' : 'rotate-180'} />
        {expanded && <span>Collapse</span>}
      </button>
    </nav>
  )
}
