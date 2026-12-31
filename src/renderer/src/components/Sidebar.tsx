import type { ReactNode } from 'react'
import { NAV_GROUPS, NAV_ITEMS, type NavItem, type RouteId } from '../navigation'
import { Icon, LevoraMark, type IconName } from './Icon'
import { useLiveState, usePerformance } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'

/** "Live" on Live Stage while music plays, so it is visible from every screen. */
function LiveDot({ controller, expanded }: { controller: PerformanceController; expanded: boolean }) {
  const state = useLiveState(controller)
  if (state.transport === 'stopped') return null
  return expanded ? (
    <span role="status" aria-label="Performance running" className="flex items-center gap-1 rounded-full bg-ok/15 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-ok">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" aria-hidden="true" />
      Live
    </span>
  ) : (
    <span role="status" aria-label="Performance running" className="absolute top-1.5 right-1.5 h-2 w-2 animate-pulse rounded-full bg-ok" />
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
  const lit = NAV_ITEMS.find((n) => n.id === active)?.inside ?? active
  const groups = Object.keys(NAV_GROUPS) as NavItem['group'][]
  return (
    <nav
      aria-label="Main"
      className={`flex h-full shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200 ${
        expanded ? 'w-56' : 'w-[68px]'
      }`}
    >
      <div className={`flex h-[76px] short:h-14 shrink-0 items-center gap-2.5 ${expanded ? 'px-4' : 'justify-center'}`}>
        {expanded && <LevoraMark size={32} />}
        {expanded && <span className="font-display text-[24px] font-extrabold tracking-[-0.06em]">Levora</span>}
        <button type="button" onClick={onToggle} aria-expanded={expanded}
          aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
          title={expanded ? 'Collapse navigation (Ctrl+B)' : 'Expand navigation (Ctrl+B)'}
          className={`grid size-10 shrink-0 place-items-center rounded-lg border border-accent/40 bg-accent-soft text-accent hover:bg-accent hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-accent ${expanded ? 'ml-auto' : ''}`}>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="2" y="3" width="20" height="18" rx="3"/>
            <path d="M9 3v18"/>
            <path d={expanded ? 'M17 9l-3 3 3 3' : 'M14 9l3 3-3 3'}/>
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-3">
        {groups.map((group) => (
          <div key={group} className="mt-5 short:mt-3 first:mt-1">
            {expanded ? (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted/80">{NAV_GROUPS[group]}</div>
            ) : (
              <div className="mx-2 mb-2 border-t border-line" />
            )}
            <div className="flex flex-col gap-px">
              {NAV_ITEMS.filter((n) => n.group === group && !n.inside).map((item) => (
                <NavButton
                  key={item.id}
                  icon={item.icon}
                  label={item.label}
                  active={item.id === lit}
                  expanded={expanded}
                  onClick={() => onNavigate(item.id)}
                >
                  {item.id === 'live-stage' && perf && <LiveDot controller={perf.controller} expanded={expanded} />}
                </NavButton>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="flex shrink-0 flex-col gap-px border-t border-line px-2.5 py-2">
        <NavButton icon="help" label="Help" title="Help (F1)" active={active === 'help'} expanded={expanded} onClick={() => onNavigate('help')} />
      </div>
    </nav>
  )
}

function NavButton({
  icon,
  label,
  title,
  active,
  expanded,
  onClick,
  children
}: {
  icon: IconName
  label: string
  title?: string
  active: boolean
  expanded: boolean
  onClick(): void
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      title={expanded ? title : (title ?? label)}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={`relative flex min-h-11 short:min-h-9 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13.5px] transition-colors ${
        active ? 'bg-accent-soft font-bold text-accent' : 'text-muted hover:bg-raised/60 hover:text-text'
      } ${expanded ? '' : 'justify-center'}`}
    >
      {active && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-accent" aria-hidden="true" />}
      <Icon name={icon} size={19} className={active ? 'text-accent' : ''} />
      {expanded && <span className="flex-1 truncate">{label}</span>}
      {children}
    </button>
  )
}
