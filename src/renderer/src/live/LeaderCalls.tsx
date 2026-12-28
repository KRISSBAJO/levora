import type { CSSProperties } from 'react'
import { callNames, familyOf } from './calls'
import { calledName, type LiveAction, type LiveState } from './stageLogic'
import './leaderCalls.css'

/** What the leader may shout: the song's own sections, by kind. Number keys press them in order. */
export function LeaderCalls({ state, dispatch }: { state: LiveState; dispatch(a: LiveAction): void }) {
  const playing = state.transport === 'playing'
  const here = familyOf(state.sections[state.sectionIndex].name)
  const to = state.nextSection ?? state.called
  const coming = to === null ? '' : familyOf(state.sections[to].name)
  const ending = state.activeEvent === 'ending'
  return (
    <nav className="calls" aria-label="Leader calls" data-ending={ending && !calledName(state)}>
      {callNames(state.sections).map(({ id, label }, i) => {
        const tagging = id === 'tag' && state.tag > 0
        const next = playing && coming === id && state.nextSection !== null
        const later = playing && (tagging || (coming === id && !next))
        const again = playing && id === here
        const energy = state.sections.find((s) => familyOf(s.name) === id)?.intensity ?? 3
        const when = next || later ? (next || ending ? 'Next bar' : 'After this') : ''
        return (
          <button key={id} type="button" disabled={state.locked || (id === 'tag' && !playing && here !== 'tag')} aria-pressed={next || later} data-soon={next} data-here={again}
            aria-label={[label + (again ? ' again' : '') + (state.tag > 1 && tagging ? ` ×${state.tag}` : ''), when.toLowerCase()].filter(Boolean).join(', ')}
            title={next ? 'Tap again to cancel' : tagging ? 'Tap for one more time round' : later ? 'Tap again to go on the next bar' : id === 'tag' ? 'The last line once more' : `${again ? 'This again' : `Go to the ${label.toLowerCase()}`} when this section ends`}
            style={{ '--rise': energy } as CSSProperties} onClick={() => dispatch({ type: 'call', name: id })}>
            <i aria-hidden="true" />
            <strong>{label}{again && <em> again</em>}{tagging && state.tag > 1 && <em> ×{state.tag}</em>}</strong>
            {when && <small>{when}</small>}
            {i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
          </button>
        )
      })}
    </nav>
  )
}
