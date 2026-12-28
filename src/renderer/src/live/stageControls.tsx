import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Icon, type IconName } from '../components/Icon'
import { EVENT_LABEL, beatsPerBar, type BarEvent, type LiveAction, type LiveState } from './stageLogic'

/* The buttons of the Live Stage, shared by the full desk and the Performance view. */

/** The song's arrangement as one track: each section as wide as its bars. */
export function SectionStrip({ state, dispatch }: { state: LiveState; dispatch(a: LiveAction): void }) {
  return (
    <nav aria-label="Song sections" className="live-sections">
      {state.sections.map((s, i) => {
        const current = i === state.sectionIndex
        const past = i < state.sectionIndex
        const progress = current ? (state.barInSection - 1 + state.beat / beatsPerBar(state.timeSignature)) / s.bars : 0
        return (
          <button
            key={i}
            type="button"
            disabled={state.locked}
              aria-current={current ? 'step' : undefined}
              aria-label={state.nextSection === i ? s.name + ' queued, press to cancel' : undefined}
            onClick={() => dispatch({ type: 'jump-section', index: i })}
            style={{ flexGrow: s.bars }}
            className={`relative min-h-11 basis-0 overflow-hidden rounded-xl px-3 text-left text-[13px] transition-colors short:min-h-9 ${
              current
                ? 'bg-accent-soft font-semibold text-text ring-1 ring-accent/60'
                : past
                  ? 'text-muted/60 hover:bg-raised/60'
                  : 'bg-raised/40 text-muted hover:bg-raised hover:text-text'
            }`}
          >
            {current && (
              <span
                className="absolute inset-y-0 left-0 bg-accent/20"
                style={{ width: `${Math.min(100, progress * 100)}%` }}
                aria-hidden="true"
              />
            )}
            <span className="relative flex items-center justify-between gap-2">
              <span className="truncate">{s.name}</span>
                {state.called === i ? <span className="text-xs text-accent">After this</span> : state.nextSection === i ? <span className="text-xs text-accent">Next</span> :
                  <span className="text-[11px] tabular-nums opacity-70">{s.bars}</span>}
            </span>
          </button>
        )
      })}
    </nav>
  )
}

/** The song as a skyline: each section as wide as its bars and as tall as its energy. Tap one to go there next. */
export function SongMap({ state, dispatch }: { state: LiveState; dispatch(a: LiveAction): void }) {
  let rise = 3
  return (
    <nav aria-label="Song sections" className="ls-map">
      {state.sections.map((s, i) => {
        rise = s.intensity ?? rise
        const current = i === state.sectionIndex
        const next = state.nextSection === i
        const done = current ? Math.min(1, (state.barInSection - 1 + state.beat / beatsPerBar(state.timeSignature)) / s.bars) : 0
        return (
          <button key={i} type="button" disabled={state.locked} aria-current={current ? 'step' : undefined} data-next={next || state.called === i} data-past={i < state.sectionIndex}
            aria-label={next ? s.name + ' queued, press to cancel' : undefined} title={next ? 'Tap again to cancel' : `Go to ${s.name}`}
            onClick={() => dispatch({ type: 'jump-section', index: i })} style={{ flexGrow: s.bars, '--rise': rise, '--done': done } as CSSProperties}>
            <i aria-hidden="true" /><strong>{s.name}</strong><small>{next ? 'Next' : state.called === i ? 'After this' : s.bars}</small>
          </button>
        )
      })}
    </nav>
  )
}

type ButtonState = 'idle' | 'on' | 'go' | 'queued' | 'active'

export function StageButton({
  icon,
  label,
  sub,
  shortcut,
  state = 'idle',
  size = 'md',
  disabled,
  immediate,
  onClick
}: {
  icon: IconName
  label: string
  sub?: string
  shortcut?: string
  state?: ButtonState
  size?: 'md' | 'lg' | 'xl'
  disabled?: boolean
  /** Act the moment a finger or mouse goes down, not on release (Stop, Panic, Tap). */
  immediate?: boolean
  onClick(): void
}) {
  const tone: Record<ButtonState, string> = {
    idle: 'border-line bg-raised/50 text-text hover:border-line-strong hover:bg-raised',
    on: 'lit',
    go: 'border-ok/60 bg-ok/12 text-ok shadow-[0_0_0_3px_rgb(65_201_143/0.08)]',
    queued: 'border-dashed border-accent bg-accent-soft/40 text-accent',
    active: 'border-accent bg-accent-soft text-accent animate-pulse'
  }
  const sizes = { md: 'min-h-[88px] gap-1 short:min-h-16', lg: 'min-h-[88px] gap-1 short:min-h-16', xl: 'min-h-32 flex-1 gap-2 short:min-h-24' }
  return (
    <button
      type="button"
      aria-pressed={state === 'on' || state === 'go' || state === 'active'}
      disabled={disabled}
      {...pressHandlers(onClick, immediate)}
      title={sub} className={`live-key relative flex flex-col items-center justify-center rounded-2xl border px-2 text-center transition-[background,border-color,transform] active:scale-[0.98] disabled:opacity-35 ${tone[state]} ${sizes[size]}`}
    >
      {state === 'queued' && <QueuedBadge />}
      <Icon name={icon} size={size === 'xl' ? 36 : 22} />
      <span className={`font-semibold ${size === 'xl' ? 'font-display text-2xl' : 'text-[15px]'}`}>{label}</span>
      {sub && <span className={`text-[11px] short:hidden ${state === 'on' ? 'text-accent-ink/75' : 'text-muted'}`}>{sub}</span>}
      {shortcut && <Kbd onAccent={state === 'on'}>{shortcut}</Kbd>}
    </button>
  )
}

export function FeelButton({
  feel,
  icon,
  label,
  sub,
  shortcut,
  state,
  dispatch
}: {
  feel: LiveState['feel']
  icon: IconName
  label: string
  sub: string
  shortcut: string
  state: LiveState
  dispatch(a: LiveAction): void
}) {
  const current = state.feel === feel
  const queued = state.nextFeel === feel
  const look: ButtonState = queued ? 'queued' : current && !state.nextFeel ? 'on' : current ? 'active' : 'idle'
  const tone: Record<ButtonState, string> = {
    idle: 'border-line bg-raised/40 text-muted hover:text-text hover:border-line-strong',
    on: 'lit',
    queued: 'border-dashed border-accent bg-accent-soft/40 text-accent',
    active: 'border-accent bg-accent-soft text-accent',
    go: ''
  }
  const playingNow = current && state.transport === 'playing'
  return (
    <button
      type="button"
      aria-pressed={current}
      disabled={state.locked}
      onClick={() => dispatch({ type: 'feel', feel })}
      className={`live-feel relative flex min-h-36 flex-col items-start justify-between overflow-hidden rounded-3xl border p-5 text-left transition-[background,border-color] active:scale-[0.99] disabled:opacity-35 short:min-h-24 short:p-4 ${tone[look]}`}
    >
      {queued && <QueuedBadge />}
      <span className={`flex h-11 w-11 items-center justify-center rounded-full ${look === 'on' ? 'bg-white/20' : 'bg-raised'}`}>
        <Icon name={icon} size={24} />
      </span>
      <span>
        <span className="block font-display text-[30px] font-semibold leading-tight tracking-tight short:text-2xl">{label}</span>
        <span className={`mt-0.5 flex items-center gap-1.5 pr-8 text-[13px] ${look === 'on' ? 'text-accent-ink/80' : 'text-muted'}`}>
          {playingNow && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" />}
          {current ? (playingNow ? 'Playing now' : 'Selected') : sub}
        </span>
      </span>
      <span className="absolute right-4 bottom-4">
        <Kbd onAccent={look === 'on'}>{shortcut}</Kbd>
      </span>
    </button>
  )
}

export function EventButton({
  event,
  icon,
  shortcut,
  state,
  dispatch
}: {
  event: BarEvent
  icon: IconName
  shortcut: string
  state: LiveState
  dispatch(a: LiveAction): void
}) {
  // The Fill button also carries the long fill (press Fill twice).
  const owns = (e: BarEvent | null): boolean => e === event || (event === 'fill' && e === 'fillLong')
  const look: ButtonState = owns(state.activeEvent) ? 'active' : owns(state.queuedEvent) ? 'queued' : 'idle'
  const long = event === 'fill' && (state.queuedEvent === 'fillLong' || state.activeEvent === 'fillLong')
  const subs: Record<BarEvent, string> = {
    fill: 'Press twice: long fill',
    fillLong: 'Whole-bar fill',
    break: 'One bar of space',
    ending: 'Finish together'
  }
  return (
    <StageButton
      icon={icon}
      label={long ? EVENT_LABEL.fillLong : EVENT_LABEL[event]}
      sub={look === 'active' ? 'Now' : look === 'queued' && event === 'fill' ? (long ? 'Press again: cancel' : 'Press again: long fill') : subs[event]}
      shortcut={shortcut}
      state={look}
      disabled={state.locked || state.transport === 'stopped'}
      onClick={() => dispatch({ type: 'event', event })}
    />
  )
}

export function SubHeading({ children }: { children: ReactNode }) {
  return <h2 className="shrink-0 font-sans text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted">{children}</h2>
}

function QueuedBadge() {
  return (
    <span className="absolute top-1.5 right-1.5 whitespace-nowrap rounded-md bg-accent px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-accent-ink">
      Next bar
    </span>
  )
}

export function Kbd({ children, onAccent, light }: { children: ReactNode; onAccent?: boolean; light?: boolean }) {
  const look = light
    ? 'border-white/35 text-white/90'
    : onAccent
      ? 'border-accent-ink/25 text-accent-ink/70'
      : 'border-line text-muted'
  return (
    <kbd className={`rounded-[5px] border px-1.5 py-px font-sans text-[10px] font-semibold leading-tight ${look}`}>{children}</kbd>
  )
}

/**
 * Click handlers for a button. With `immediate`, a mouse, pen or finger acts
 * on press (no waiting for release, no accidental drag-off); the keyboard
 * (Enter / Space) still works through click.
 */
export function pressHandlers(action: () => void, immediate?: boolean) {
  if (!immediate) return { onClick: action }
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault()
      action()
    },
    onClick: (e: ReactMouseEvent) => {
      // detail 0: activated from the keyboard, not a pointer that already acted.
      if (e.detail === 0) action()
    }
  }
}
