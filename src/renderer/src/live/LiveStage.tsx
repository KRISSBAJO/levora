import { PART_LABEL } from '@shared/groove'
import { TIME_SIGNATURES, type TimeSignature } from '@shared/types'
import { useEffect, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { AppSettings } from '@shared/types'
import { Icon, type IconName } from '../components/Icon'
import { useSettings } from '../settings/SettingsContext'
import { useOnline } from '../useOnline'
import { readiness, type Readiness } from './readiness'
import { useLibrary } from '../setlist/LibraryContext'
import { useHardware } from '../hardware/HardwareContext'
import { BandStrip } from '../band/BandControls'
import { AiStrip } from '../ai/AiStrip'
import { useEngineStatus, useLiveState, usePerformance } from '../audio/PerformanceContext'
import type { EngineStatus } from '../audio/engine'
import type { PerformanceController } from '../audio/performance'
import {
  EVENT_LABEL,
  MAX_INTENSITY,
  beatsPerBar,
  describeNext,
  type BarEvent,
  type LiveAction,
  type LiveState
} from './stageLogic'

interface Props {
  settings: AppSettings
  stageMode: boolean
  onStageModeChange(on: boolean): void
}

/**
 * The Live Stage. Design rules:
 * 1. Only real state is lit: the feel that is playing, transport, repeat.
 *    Anything waiting for the next bar is outlined and dashed, never solid.
 * 2. Silence is always one move away: Stop sits under Play, Panic stands
 *    alone in its own column, and Esc is Panic even when the stage is locked.
 * 3. Nothing on this screen needs reading under pressure: one sentence says
 *    what happens next.
 */
export function LiveStage(props: Props) {
  const perf = usePerformance()
  if (!perf) return <p className="p-10 text-muted">Starting the audio engine…</p>
  return <LiveStageView {...props} controller={perf.controller} engine={perf.engine} />
}

function LiveStageView({
  settings,
  stageMode,
  onStageModeChange,
  controller,
  engine
}: Props & { controller: PerformanceController; engine: Parameters<typeof useEngineStatus>[0] }) {
  const state = useLiveState(controller)
  const dispatch = controller.dispatch
  const engineStatus = useEngineStatus(engine)
  const { update } = useSettings()
  const toggleMetronome = (): void => void update({ metronome: !settings.metronome })
  const lib = useLibrary()
  const stepSong = (delta: number): void => {
    const to = lib.stageIndex + delta
    if (lib.stageSetlist && to >= 0 && to < lib.stageSlots.length) lib.setStage(lib.stageSetlist.id, to)
  }
  const hardware = useHardware()
  useStageKeys(state, dispatch, () => onStageModeChange(!stageMode), toggleMetronome, stepSong, hardware.handleKey)

  const section = state.sections[state.sectionIndex]
  const playing = state.transport === 'playing'

  return (
    <div
      className="stage-surface flex h-full min-h-[600px] flex-col gap-3 p-3 lg:p-4 short:gap-2 short:p-2.5"
      // A long press on a touchscreen opens the context menu: never on stage.
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Console bar: where we are, the beat, the tempo */}
      <header className="panel grid shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-stretch divide-x divide-line">
        <div className="flex min-w-0 flex-col justify-center gap-1.5 px-5 py-3 short:py-2">
          <div className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
            <StageReadiness engineStatus={engineStatus} state={state} controller={controller} />
            <ServiceNav state={state} />
            {state.songTitle ? (
              <span className="shrink-0 rounded-md border border-line px-1.5 text-xs font-semibold tabular-nums">{state.timeSignature}</span>
            ) : state.transport === 'stopped' && !state.locked ? (
              <select
                aria-label="Time signature"
                value={state.timeSignature}
                onChange={(e) => void update({ defaultTimeSignature: e.target.value as TimeSignature })}
                className="rounded-md border border-line bg-transparent px-1 text-xs font-semibold text-text"
              >
                {TIME_SIGNATURES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            ) : (
              <span className="shrink-0 rounded-md border border-line px-1.5 text-xs font-semibold tabular-nums">{state.timeSignature}</span>
            )}
          </div>
          <div className="flex min-w-0 items-baseline gap-3">
            <span className="truncate font-display text-[32px] font-semibold leading-none tracking-tight short:text-[26px]">{section.name}</span>
            <span className="shrink-0 text-sm text-muted tabular-nums">
              bar {state.barInSection} of {section.bars}
            </span>
            {state.repeat && <Badge tone="accent">Holding</Badge>}
          </div>
        </div>

        <BeatCounter state={state} />

        <TempoBlock state={state} dispatch={dispatch} />
      </header>

      <SectionStrip state={state} dispatch={dispatch} />

      <AiStrip />

      <BandStrip />

      {/* Controls */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(190px,0.8fr)_minmax(0,2.4fr)_minmax(220px,0.9fr)] grid-rows-[minmax(0,1fr)] gap-3 short:gap-2">
        {/* Transport */}
        <Panel title="Transport">
          <div className="flex h-full flex-col gap-2.5">
            <StageButton
              icon="play"
              label={state.transport === 'count-in' ? 'Counting in' : playing ? 'Playing' : 'Play'}
              shortcut="Space"
              state={state.transport !== 'stopped' ? 'go' : 'idle'}
              size="xl"
              disabled={state.locked}
              onClick={() => dispatch({ type: 'play' })}
            />
            <StageButton
              icon="stop"
              label="Stop"
              sub="End now"
              shortcut="S"
              size="lg"
              immediate
              onClick={() => dispatch({ type: 'stop' })}
            />
            <div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-bg/50 p-1.5">
              <StageButton
                icon="metronome"
                label="Count In"
                shortcut="C"
                state={state.transport === 'count-in' ? 'go' : 'idle'}
                disabled={state.locked}
                onClick={() => dispatch({ type: 'count-in' })}
              />
              <div role="radiogroup" aria-label="Count-in length" className="grid grid-cols-2 gap-1">
                {([1, 2] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={state.countInBars === n}
                    disabled={state.locked}
                    onClick={() => dispatch({ type: 'set-count-in-bars', bars: n })}
                    className={`min-h-9 rounded-lg text-[13px] font-semibold ${
                      state.countInBars === n ? 'bg-raised text-text shadow-sm' : 'text-muted hover:text-text'
                    }`}
                  >
                    {n} bar{n === 2 ? 's' : ''}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.playIntro}
              disabled={state.locked}
              onClick={() => void update({ playIntro: !settings.playIntro })}
              className="flex min-h-10 items-center justify-between rounded-xl border border-line px-3 text-[13px] font-semibold text-muted hover:text-text"
            >
              <span>Start with intro</span>
              <Switch on={settings.playIntro} />
            </button>
          </div>
        </Panel>

        {/* Performance */}
        <Panel title="Feel" meta={state.grooveName || undefined}>
          <div className="flex h-full flex-col gap-4 short:gap-3">
            <div className="grid flex-1 grid-cols-2 gap-3">
              <FeelButton
                feel="worship"
                icon="wave"
                label="Worship"
                sub="Gentle accompaniment"
                shortcut="W"
                state={state}
                dispatch={dispatch}
              />
              <FeelButton
                feel="praise"
                icon="hands"
                label="Praise"
                sub="Energetic accompaniment"
                shortcut="P"
                state={state}
                dispatch={dispatch}
              />
            </div>

            <IntensityControl state={state} dispatch={dispatch} />

            <div>
              <SubHeading>Transitions</SubHeading>
              <div className="mt-2 grid grid-cols-4 gap-2.5">
                <EventButton event="fill" icon="fill" shortcut="F" state={state} dispatch={dispatch} />
                <StageButton
                  icon="repeat"
                  label="Repeat"
                  sub={state.repeat ? 'Holding section' : 'Hold this section'}
                  shortcut="R"
                  state={state.repeat ? 'on' : 'idle'}
                  disabled={state.locked}
                  onClick={() => dispatch({ type: 'repeat' })}
                />
                <EventButton event="break" icon="pause" shortcut="B" state={state} dispatch={dispatch} />
                <EventButton event="ending" icon="flag" shortcut="E" state={state} dispatch={dispatch} />
              </div>
            </div>
          </div>
        </Panel>

        {/* Next + safety */}
        <div className="flex min-h-0 flex-col gap-3 short:gap-2">
          {/* Information may scroll on a short screen; Panic below it never moves out of view. */}
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto short:gap-2">
            <Panel title="Up next" grow={false}>
              <p className="border-l-2 border-accent pl-3 text-[17px] font-semibold leading-snug text-text" aria-live="polite">
                {describeNext(state)}
              </p>
              <UpcomingGroove state={state} controller={controller} />
            </Panel>
            <Panel title="Now" grow={false} className="short:hidden">
              <NowSummary state={state} />
            </Panel>
            <Panel title="Stage" grow={false}>
              <div className="flex flex-col gap-1.5">
                <StageToggle
                  icon="metronome"
                  label={settings.metronome ? 'Click on' : 'Click off'}
                  on={settings.metronome}
                  shortcut="K"
                  onClick={toggleMetronome}
                />
                <StageToggle
                  icon={state.locked ? 'lock' : 'unlock'}
                  label={state.locked ? 'Locked' : 'Lock'}
                  on={state.locked}
                  shortcut="L"
                  onClick={() => dispatch({ type: 'lock', locked: !state.locked })}
                />
                <StageToggle
                  icon={stageMode ? 'collapse' : 'expand'}
                  label={stageMode ? 'Exit stage' : 'Stage mode'}
                  on={stageMode}
                  shortcut="M"
                  onClick={() => onStageModeChange(!stageMode)}
                />
              </div>
              {state.locked && <p className="mt-2 text-xs text-muted">Locked: only Stop and Panic respond.</p>}
            </Panel>
          </div>

          <button
            type="button"
            {...pressHandlers(() => dispatch({ type: 'panic' }), true)}
            className="group relative flex min-h-36 shrink-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-3xl bg-gradient-to-b from-[#f4646a] to-[#cf3139] px-4 text-white shadow-[0_14px_40px_-14px_rgb(242_85_90/0.7),inset_0_1px_0_rgb(255_255_255/0.25)] transition-transform active:scale-[0.98] short:min-h-28"
          >
            <Icon name="octagon" size={34} />
            <span className="font-display text-[26px] font-black tracking-[0.22em]">PANIC</span>
            <span className="text-[13px] font-medium text-white/85">Cut all sound · clear queue</span>
            <Kbd light>Esc</Kbd>
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------- header pieces ---------- */

function BeatCounter({ state }: { state: LiveState }) {
  const perBar = beatsPerBar(state.timeSignature)
  const counting = state.transport === 'count-in'
  const total = state.countInBars * perBar
  const countBeat = ((total - state.countInLeft) % perBar) + 1
  const beat = counting ? countBeat : state.beat
  const live = state.transport !== 'stopped'

  return (
    <div
      className={`flex items-center gap-4 px-4 transition-colors xl:min-w-[290px] xl:gap-5 xl:px-6 ${counting ? 'bg-accent-soft' : ''}`}
      aria-label={counting ? `Count in, beat ${countBeat}` : `Bar ${state.bar}, beat ${state.beat}`}
    >
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{counting ? 'Count' : 'Bar'}</div>
        <div className="readout mt-1 text-[40px] font-semibold leading-none short:text-[34px]">
          {counting ? '—' : String(state.bar).padStart(3, '0')}
        </div>
      </div>
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">Beat</div>
        <div className={`readout mt-1 text-[40px] font-bold leading-none short:text-[34px] ${counting || live ? 'text-accent' : 'text-muted'}`}>
          {live ? beat : '–'}
        </div>
      </div>
      <div className={`hidden gap-1.5 xl:grid ${perBar > 6 ? 'grid-cols-6' : 'grid-flow-col'}`} aria-hidden="true">
        {Array.from({ length: perBar }, (_, i) => {
          const on = live && i + 1 === beat
          const down = i === 0
          return (
            <span
              key={i}
              className={`rounded-full transition-all duration-75 ${down ? 'h-4 w-4' : 'h-3 w-3'} ${
                on ? (down ? 'bg-accent shadow-[0_0_14px_var(--glow)]' : 'bg-text') : 'bg-raised ring-1 ring-line'
              }`}
            />
          )
        })}
      </div>
    </div>
  )
}

function TempoBlock({ state, dispatch }: { state: LiveState; dispatch(a: LiveAction): void }) {
  return (
    <div className="flex items-center gap-1 px-3 xl:gap-2 xl:px-4">
      <button
        type="button"
        aria-label="Tempo down"
        disabled={state.locked}
        onClick={() => dispatch({ type: 'set-bpm', bpm: state.bpm - 1 })}
        className="flex h-10 w-10 items-center justify-center rounded-xl text-muted hover:bg-raised hover:text-text"
      >
        <Icon name="minus" />
      </button>
      <div className="w-[72px] text-center">
        <div className="readout text-[40px] font-semibold leading-none short:text-[34px]">{state.bpm}</div>
        <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">BPM</div>
      </div>
      <button
        type="button"
        aria-label="Tempo up"
        disabled={state.locked}
        onClick={() => dispatch({ type: 'set-bpm', bpm: state.bpm + 1 })}
        className="flex h-10 w-10 items-center justify-center rounded-xl text-muted hover:bg-raised hover:text-text"
      >
        <Icon name="plus" />
      </button>
      <button
        type="button"
        disabled={state.locked}
        {...pressHandlers(() => dispatch({ type: 'tap', at: performance.now() }), true)}
        className="ml-1 flex min-h-14 min-w-14 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-raised/60 px-3 text-[13px] font-semibold hover:border-line-strong active:bg-accent active:text-accent-ink"
      >
        Tap
        <Kbd>T</Kbd>
      </button>
    </div>
  )
}

/** The song's arrangement as one track: each section as wide as its bars. */
function SectionStrip({ state, dispatch }: { state: LiveState; dispatch(a: LiveAction): void }) {
  return (
    <nav aria-label="Song sections" className="panel flex shrink-0 gap-1 p-1">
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
              <span className="text-[11px] tabular-nums opacity-70">{s.bars}</span>
            </span>
          </button>
        )
      })}
    </nav>
  )
}

/* ---------- controls ---------- */

type ButtonState = 'idle' | 'on' | 'go' | 'queued' | 'active'

function StageButton({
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
      className={`relative flex flex-col items-center justify-center rounded-2xl border px-2 text-center transition-[background,border-color,transform] active:scale-[0.98] disabled:opacity-35 ${tone[state]} ${sizes[size]}`}
    >
      {state === 'queued' && <QueuedBadge />}
      <Icon name={icon} size={size === 'xl' ? 36 : 22} />
      <span className={`font-semibold ${size === 'xl' ? 'font-display text-2xl' : 'text-[15px]'}`}>{label}</span>
      {sub && <span className={`text-[11px] short:hidden ${state === 'on' ? 'text-accent-ink/75' : 'text-muted'}`}>{sub}</span>}
      {shortcut && <Kbd onAccent={state === 'on'}>{shortcut}</Kbd>}
    </button>
  )
}

function FeelButton({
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
      className={`relative flex min-h-36 flex-col items-start justify-between overflow-hidden rounded-3xl border p-5 text-left transition-[background,border-color] active:scale-[0.99] disabled:opacity-35 short:min-h-24 short:p-4 ${tone[look]}`}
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

function EventButton({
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

function IntensityControl({ state, dispatch }: { state: LiveState; dispatch(a: LiveAction): void }) {
  return (
    <div>
      <SubHeading>Intensity</SubHeading>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-stretch gap-2.5">
        <StageButton
          icon="down"
          label="Bring Down"
          shortcut="↓"
          state={state.targetIntensity < state.intensity ? 'queued' : 'idle'}
          disabled={state.locked}
          onClick={() => dispatch({ type: 'bring-down' })}
        />
        <div
          className="flex items-end gap-1.5 rounded-2xl border border-line bg-bg/50 px-5 py-3"
          role="meter"
          aria-label="Intensity"
          aria-valuemin={1}
          aria-valuemax={MAX_INTENSITY}
          aria-valuenow={state.intensity}
        >
          {Array.from({ length: MAX_INTENSITY }, (_, i) => {
            const level = i + 1
            const filled = level <= state.intensity
            const target = level <= state.targetIntensity && !filled
            return (
              <span
                key={level}
                style={{ height: `${22 + level * 10}px` }}
                className={`w-5 rounded-[5px] transition-colors ${
                  filled ? 'bg-gradient-to-t from-accent-2 to-accent' : target ? 'border border-dashed border-accent' : 'bg-raised'
                }`}
              />
            )
          })}
          <span className="readout ml-3 self-center text-[32px] font-semibold">{state.intensity}</span>
        </div>
        <StageButton
          icon="up"
          label="Build"
          shortcut="↑"
          state={state.targetIntensity > state.intensity ? 'queued' : 'idle'}
          disabled={state.locked}
          onClick={() => dispatch({ type: 'build' })}
        />
      </div>
    </div>
  )
}

function StageToggle({
  icon,
  label,
  on,
  shortcut,
  onClick
}: {
  icon: IconName
  label: string
  on: boolean
  shortcut: string
  onClick(): void
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-10 items-center gap-2.5 rounded-xl border px-3 text-[13px] font-semibold transition-colors ${
        on ? 'border-accent/50 bg-accent-soft text-accent' : 'border-line text-muted hover:border-line-strong hover:text-text'
      }`}
    >
      <Icon name={icon} size={17} />
      <span className="flex-1 text-left">{label}</span>
      <Kbd>{shortcut}</Kbd>
    </button>
  )
}

function NowSummary({ state }: { state: LiveState }) {
  const status = state.activeEvent
    ? EVENT_LABEL[state.activeEvent]
    : state.transport === 'playing'
      ? state.part
        ? PART_LABEL[state.part]
        : 'Groove'
      : state.transport === 'count-in'
        ? 'Count in'
        : 'Stopped'
  // The feel is shown large in the Feel panel; here: which groove, how strong, which part.
  const rows: [string, string][] = [
    ['Groove', state.grooveName || '—'],
    ['Intensity', `${state.intensity} of ${MAX_INTENSITY}`],
    ['Playing', status]
  ]
  return (
    <dl className="divide-y divide-line text-[13px]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex min-w-0 justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-muted">{k}</dt>
          <dd className="truncate font-semibold" title={v}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/* ---------- small pieces ---------- */

function Panel({
  title,
  meta,
  children,
  grow = true,
  className = ''
}: {
  title: string
  meta?: string
  children: ReactNode
  grow?: boolean
  className?: string
}) {
  return (
    <section className={`panel flex min-h-0 flex-col p-4 short:p-3 ${grow ? 'h-full' : 'shrink-0'} ${className}`}>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <SubHeading>{title}</SubHeading>
        {meta && <span className="truncate text-[11px] text-muted">{meta}</span>}
      </div>
      <div className="mt-3 min-h-0 flex-1 short:mt-2">{children}</div>
    </section>
  )
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h2 className="shrink-0 font-sans text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted">{children}</h2>
}

function QueuedBadge() {
  return (
    <span className="absolute top-1.5 right-1.5 whitespace-nowrap rounded-md bg-accent px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-accent-ink">
      Next bar
    </span>
  )
}

function Badge({ tone, children }: { tone: 'accent'; children: ReactNode }) {
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone === 'accent' ? 'bg-accent-soft text-accent' : ''}`}
    >
      {children}
    </span>
  )
}

function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-raised ring-1 ring-line'}`} aria-hidden="true">
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </span>
  )
}

function Kbd({ children, onAccent, light }: { children: ReactNode; onAccent?: boolean; light?: boolean }) {
  const look = light
    ? 'border-white/35 text-white/90'
    : onAccent
      ? 'border-accent-ink/25 text-accent-ink/70'
      : 'border-line text-muted'
  return (
    <kbd className={`rounded-[5px] border px-1.5 py-px font-sans text-[10px] font-semibold leading-tight ${look}`}>{children}</kbd>
  )
}

/** The readiness check, at the head of the stage: one word, and the detail on a tap. */
function StageReadiness({ engineStatus, state: live, controller }: { engineStatus: EngineStatus | null; state: LiveState; controller: PerformanceController }) {
  const online = useOnline()
  const next = controller.upcoming()
  const ready = readiness({
    status: engineStatus,
    grooveName: live.grooveName || next?.groove.name || '',
    desktop: !!window.levora,
    online
  })
  return (
    <span className="relative flex shrink-0 items-center">
      <ReadinessBadge ready={ready} />
    </span>
  )
}

/**
 * Click handlers for a button. With `immediate`, a mouse, pen or finger acts
 * on press (no waiting for release, no accidental drag-off); the keyboard
 * (Enter / Space) still works through click.
 */
function pressHandlers(action: () => void, immediate?: boolean) {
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

/** Second line of "Up next": which groove and part the next bar plays. */
function UpcomingGroove({ state, controller }: { state: LiveState; controller: PerformanceController }) {
  const next = controller.upcoming()
  let text: string
  if (!next) text = state.transport === 'playing' ? 'The song ends after this bar.' : ''
  else {
    const what = `${next.groove.name} · ${PART_LABEL[next.part]}`
    if (state.transport === 'stopped') text = `Play starts with ${what}`
    else if (state.transport === 'count-in') text = `After the count-in: ${what}`
    else if (next.groove.name === state.grooveName && next.part === state.part) text = `Groove continues: ${PART_LABEL[next.part]}`
    else text = `Next bar: ${what}`
  }
  if (!text) return null
  return (
    <p className="mt-1.5 line-clamp-2 text-sm text-muted" title={text} data-testid="upcoming-groove">
      {text}
    </p>
  )
}

function ReadinessBadge({ ready }: { ready: Readiness }) {
  const [open, setOpen] = useState(false)
  // It covers part of the stage: any tap elsewhere (or a performance key) closes it.
  useEffect(() => {
    if (!open) return
    const close = (e: Event): void => {
      if (!(e.target as Element | null)?.closest?.('[data-readiness]')) setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', close, true)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', close, true)
    }
  }, [open])
  const tone = { ok: 'bg-ok/15 text-ok', warn: 'bg-warn/15 text-warn', fail: 'bg-danger/15 text-danger' }[ready.level]
  const mark = { ok: '✓', warn: '!', fail: '×' }
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Readiness: ${ready.summary}`}
        data-readiness
        onClick={() => setOpen((o) => !o)}
        className={`flex min-h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${tone}`}
      >
        <Icon name="wave" size={14} /> <span className="hidden xl:inline">{ready.summary}</span>
      </button>
      {open && (
        <div
          role="dialog"
          data-readiness
          aria-label="Stage readiness"
          className="absolute left-0 top-full z-30 mt-2 w-[26rem] rounded-2xl border border-line bg-surface p-4 text-sm shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-text">Stage readiness</span>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="text-muted hover:text-text">
              ×
            </button>
          </div>
          <ul className="mt-3 space-y-2">
            {ready.checks.map((c) => (
              <li key={c.id} className="flex gap-3">
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    { ok: 'bg-ok/15 text-ok', warn: 'bg-warn/15 text-warn', fail: 'bg-danger/15 text-danger' }[c.level]
                  }`}
                  aria-hidden="true"
                >
                  {mark[c.level]}
                </span>
                <span>
                  <span className="font-semibold text-text">{c.label}</span>
                  <span className="block text-muted">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

/* ---------- service ---------- */

/**
 * The song on stage and its place in the service. Previous / next song
 * work only while stopped: a song never changes in the middle.
 */
function ServiceNav({ state }: { state: LiveState }) {
  const lib = useLibrary()
  const [open, setOpen] = useState(false)
  const stopped = state.transport === 'stopped' && !state.locked
  const n = lib.stageSlots.length
  const i = lib.stageIndex
  const go = (to: number): void => {
    if (lib.stageSetlist && to >= 0 && to < n) lib.setStage(lib.stageSetlist.id, to)
  }
  useEffect(() => {
    if (!open) return
    const close = (e: Event): void => {
      if (!(e.target as Element | null)?.closest?.('[data-service]')) setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    return () => window.removeEventListener('pointerdown', close, true)
  }, [open])
  const title = state.songTitle || (lib.stageSetlist ? lib.stageSlots[i]?.label ?? 'Empty slot' : 'Free play')
  const services = [...lib.setlists].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.name.localeCompare(b.name))

  return (
    <span className="relative flex min-w-0 items-center gap-1" data-service>
      {n > 1 && (
        <button
          type="button"
          aria-label="Previous song"
          disabled={!stopped || i === 0}
          onClick={() => go(i - 1)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-text disabled:opacity-30"
        >
          <Icon name="chevron" size={16} />
        </button>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Service: ${lib.stageSetlist?.name ?? 'none'}. Song: ${title}`}
        onClick={() => setOpen((o) => !o)}
        className="flex min-w-0 items-center gap-1.5 rounded-lg px-1 py-0.5 hover:bg-raised"
      >
        {n > 1 && <span className="shrink-0 tabular-nums">{i + 1}/{n}</span>}
        <span className="truncate text-text normal-case tracking-normal">{title}</span>
        {lib.rehearsal.on && <span className="shrink-0 rounded bg-accent-soft px-1.5 text-accent normal-case tracking-normal">Rehearsal {lib.rehearsal.tempoPercent}%</span>}
        <span aria-hidden="true">▾</span>
      </button>
      {n > 1 && (
        <button
          type="button"
          aria-label="Next song"
          disabled={!stopped || i >= n - 1}
          onClick={() => go(i + 1)}
          className="flex h-7 w-7 shrink-0 rotate-180 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-text disabled:opacity-30"
        >
          <Icon name="chevron" size={16} />
        </button>
      )}
      {open && (
        <div
          role="dialog"
          aria-label="Service"
          className="absolute left-0 top-full z-30 mt-2 w-[24rem] rounded-2xl border border-line bg-surface p-4 text-sm font-normal normal-case tracking-normal text-text shadow-2xl"
        >
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Service</span>
            <select
              aria-label="Service on stage"
              disabled={!stopped}
              value={lib.stageSetlist && !lib.stageSetlist.id.startsWith('song:') ? lib.stageSetlist.id : lib.stageSetlist?.id ?? ''}
              onChange={(e) => lib.setStage(e.target.value, 0)}
              className="h-10 rounded-xl border border-line bg-raised px-3 font-semibold"
            >
              <option value="">Free play (no service)</option>
              {lib.stageSetlist?.id.startsWith('song:') && <option value={lib.stageSetlist.id}>{lib.stageSetlist.name}</option>}
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.date && !s.name.includes(s.date) ? ` · ${s.date}` : ''}
                </option>
              ))}
            </select>
          </label>
          {!stopped && <p className="mt-2 text-xs text-muted">Stop to change song or service. The song playing is never cut off.</p>}
          {n > 0 && (
            <ol aria-label="Order of service" className="mt-3 flex max-h-60 flex-col gap-1 overflow-y-auto">
              {lib.stageSlots.map((slot, j) => (
                <li key={j}>
                  <button
                    type="button"
                    disabled={!stopped}
                    aria-current={j === i ? 'true' : undefined}
                    onClick={() => {
                      go(j)
                      setOpen(false)
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left disabled:cursor-default ${
                      j === i ? 'bg-accent-soft text-accent' : 'hover:bg-raised'
                    } ${slot.song ? '' : 'text-muted'}`}
                  >
                    <span className="w-5 text-right tabular-nums text-muted">{j + 1}</span>
                    <span className="flex-1 truncate font-semibold">{slot.label}</span>
                    {slot.song && <span className="text-xs text-muted tabular-nums">{slot.song.bpm} BPM</span>}
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="mt-4 border-t border-line pt-3">
            <label className="flex items-center justify-between gap-3">
              <span>
                <span className="font-semibold">Rehearsal mode</span>
                <span className="block text-xs text-muted">Practice tempo; not written to the history.</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-label="Rehearsal mode"
                checked={lib.rehearsal.on}
                disabled={!stopped}
                onChange={(e) => lib.setRehearsal({ ...lib.rehearsal, on: e.target.checked })}
                className="h-5 w-5 cursor-pointer accent-[var(--accent)]"
              />
            </label>
            {lib.rehearsal.on && (
              <div className="mt-2 flex gap-1" role="group" aria-label="Practice tempo">
                {[70, 80, 90, 100].map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={!stopped}
                    aria-pressed={lib.rehearsal.tempoPercent === p}
                    onClick={() => lib.setRehearsal({ ...lib.rehearsal, tempoPercent: p })}
                    className={`min-h-9 flex-1 rounded-lg text-xs font-semibold ${lib.rehearsal.tempoPercent === p ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
                  >
                    {p}%
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </span>
  )
}

/* ---------- keyboard ---------- */

function useStageKeys(
  state: LiveState,
  dispatch: (a: LiveAction) => void,
  toggleStageMode: () => void,
  toggleMetronome: () => void,
  stepSong: (delta: number) => void,
  mappedKey: (e: KeyboardEvent) => boolean
): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (e.key === 'F11') return void (e.preventDefault(), toggleStageMode())
      if (e.ctrlKey || e.metaKey || e.altKey) return
      // Pedals and keys mapped under Mixer › Controllers come first.
      if (mappedKey(e)) return

      // Silence first: these work even when locked.
      if (e.key === 'Escape') return void (e.preventDefault(), dispatch({ type: 'panic' }))
      if (e.key === 's' || e.key === 'S') return void dispatch({ type: 'stop' })
      if (e.key === 'l' || e.key === 'L') return void dispatch({ type: 'lock', locked: !state.locked })
      if (e.key === 'm' || e.key === 'M') return void toggleStageMode()
      if (e.key === 'k' || e.key === 'K') return void toggleMetronome()
      // Previous / next song in the service, only between songs.
      if ((e.key === '[' || e.key === ']') && state.transport === 'stopped' && !state.locked) {
        return void stepSong(e.key === '[' ? -1 : 1)
      }

      const map: Record<string, LiveAction> = {
        ' ': { type: 'play' },
        c: { type: 'count-in' },
        w: { type: 'feel', feel: 'worship' },
        p: { type: 'feel', feel: 'praise' },
        f: { type: 'event', event: 'fill' },
        b: { type: 'event', event: 'break' },
        e: { type: 'event', event: 'ending' },
        r: { type: 'repeat' },
        ArrowUp: { type: 'build' },
        ArrowDown: { type: 'bring-down' }
      }
      if (e.key === 't' || e.key === 'T') {
        e.preventDefault()
        return void dispatch({ type: 'tap', at: performance.now() })
      }
      const action = map[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (action) {
        e.preventDefault()
        dispatch(action)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state.locked, state.transport, dispatch, toggleStageMode, toggleMetronome, stepSong, mappedKey])
}

