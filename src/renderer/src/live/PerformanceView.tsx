import type { ReactNode } from 'react'
import { useLibrary } from '../setlist/LibraryContext'
import { LeaderCalls } from './LeaderCalls'
import { EventButton, FeelButton, SectionStrip, StageButton, SubHeading } from './stageControls'
import { MAX_INTENSITY, beatsPerBar, nextUp, queuedChanges, type LiveAction, type LiveState } from './stageLogic'
import './performance.css'

interface Props {
  state: LiveState
  dispatch(a: LiveAction): void
  title: string
  /** The living backdrop, or null when it is switched off. */
  show: ReactNode
  /** The setup tools, or false while the drawer is shut. */
  drawer: ReactNode
  onCloseDrawer(): void
  /** The strip between this song and the next. */
  flow: ReactNode
}

/**
 * Stage mode: what a drummer needs to see from across the platform, and nothing else.
 * Where we are, how long until it changes, and the buttons that play the service.
 * The buttons never scroll and never move; the drawer opens above them and beside the countdown.
 */
export function PerformanceView({ state, dispatch, title, show, drawer, onCloseDrawer, flow }: Props) {
  const section = state.sections[state.sectionIndex]
  const perBar = beatsPerBar(state.timeSignature)
  const stopped = state.transport === 'stopped'
  const counting = state.transport === 'count-in'
  const next = nextUp(state)
  // Bars while there is time, beats when it is about to happen.
  const last = next.counting && !stopped && next.beats <= perBar
  const left = last || counting ? next.beats : next.bars
  const unit = (last || counting ? 'beat' : 'bar') + (left === 1 ? '' : 's')
  const done = stopped || counting ? 0 : (state.barInSection - 1 + state.beat / perBar) / section.bars
  const beat = counting ? ((state.countInBars * perBar - state.countInLeft) % perBar) + 1 : state.beat
  const queued = queuedChanges(state)
  return (
    <div className="perf" data-show={!!show}>
      <div className="perf-body">
        {!drawer && <ServiceOrder state={state} />}
        <div className="perf-view">{show}<div className="perf-grid">
          <section className="perf-now" aria-label="Current section">
            <SubHeading>{counting ? 'Count in' : stopped ? (state.pad ? 'Holding the pad' : 'Ready') : 'Now'}{state.locked && ' · Locked'}</SubHeading>
            <strong className="perf-section" data-long={section.name.length > 8} title={section.name}>{section.name}</strong>
            <p className="perf-song">{title}</p>
            <div className="perf-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, done * 100)}%` }} /></div>
            <div className="perf-facts">
              <span>Bar <b>{state.barInSection}</b> of {section.bars}</span>
              <span className="perf-beats" aria-hidden="true">
                {Array.from({ length: perBar }, (_, i) => <i key={i} data-on={!stopped && i === beat - 1} />)}
              </span>
              <span><b>{state.bpm}</b> BPM</span>
              <span>Intensity <b>{state.intensity}</b>/{MAX_INTENSITY}</span>
            </div>
          </section>
          <section className="perf-next" aria-label="Next section" data-soon={last}>
            <SubHeading>{counting ? 'Starting' : next.counting ? 'Next' : 'Repeating'}</SubHeading>
            <strong title={next.name}>{next.name}</strong>
            {next.counting
              ? <div className="perf-count" role="timer" aria-label={`${left} ${unit} to ${next.name}`}><b>{left}</b><span>{unit}</span></div>
              : <p className="perf-hold">{state.director?.vamp ? 'Until you release the vamp' : state.repeat ? 'Until you release Repeat' : 'Until you press Ending'}</p>}
            <p className="perf-queued" aria-live="polite">{queued.length > 0 && `Next bar: ${queued.join(', ')}`}</p>
          </section>
          <SectionStrip state={state} dispatch={dispatch} />
        </div></div>
        {drawer && (
          <aside className="perf-drawer" aria-label="Tools">
            <header><SubHeading>Tools</SubHeading><button type="button" onClick={onCloseDrawer}>Close tools</button></header>
            {drawer}
          </aside>
        )}
      </div>
      <section className="perf-desk" aria-label="Performance controls">
        <LeaderCalls state={state} dispatch={dispatch} />
        <div className="perf-main">
          <StageButton icon="play" label={counting ? 'Counting in' : stopped ? 'Play' : 'Playing'} shortcut="Space" size="xl"
            state={stopped ? 'idle' : 'go'} disabled={state.locked} onClick={() => dispatch({ type: 'play' })} />
          <StageButton icon="stop" label="Stop" shortcut="S" size="xl" immediate onClick={() => dispatch({ type: 'stop' })} />
          <EventButton event="fill" icon="fill" shortcut="F" state={state} dispatch={dispatch} />
          <StageButton icon="up" label="Build" shortcut="↑" state={state.targetIntensity > state.intensity ? 'queued' : 'idle'}
            disabled={state.locked} onClick={() => dispatch({ type: 'build' })} />
          <EventButton event="ending" icon="flag" shortcut="E" state={state} dispatch={dispatch} />
        </div>
        {flow}
        <div className="perf-more">
          <StageButton icon="metronome" label="Count In" shortcut="C" state={counting ? 'go' : 'idle'}
            disabled={state.locked} onClick={() => dispatch({ type: 'count-in' })} />
          <FeelButton feel="worship" icon="wave" label="Worship" sub="" shortcut="W" state={state} dispatch={dispatch} />
          <FeelButton feel="praise" icon="hands" label="Praise" sub="" shortcut="P" state={state} dispatch={dispatch} />
          <StageButton icon="repeat" label="Repeat" shortcut="R" state={state.repeat ? 'on' : 'idle'}
            disabled={state.locked} onClick={() => dispatch({ type: 'repeat' })} />
          <EventButton event="break" icon="pause" shortcut="B" state={state} dispatch={dispatch} />
          <StageButton icon="down" label="Bring Down" shortcut="↓" state={state.targetIntensity < state.intensity ? 'queued' : 'idle'}
            disabled={state.locked} onClick={() => dispatch({ type: 'bring-down' })} />
        </div>
      </section>
    </div>
  )
}

/** The order of service, where the song library used to be. Songs change only between songs. */
function ServiceOrder({ state }: { state: LiveState }) {
  const lib = useLibrary()
  const service = lib.stageSetlist
  if (!service || lib.stageSlots.length < 2) return null
  const free = state.transport === 'stopped' && !state.locked
  return (
    <nav className="perf-order" aria-label="Order of service">
      <SubHeading>{service.name}</SubHeading>
      <ol>
        {lib.stageSlots.map((slot, i) => (
          <li key={i}>
            <button type="button" disabled={!free} aria-current={i === lib.stageIndex ? 'true' : undefined}
              title={free ? slot.label : 'Stop to change song'} onClick={() => lib.setStage(service.id, i)}>
              <span>{i + 1}</span><b>{slot.label}</b>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
