import { keyLabel, type After } from '@shared/band/flow'
import type { PerformanceController } from '../audio/performance'
import { Icon, type IconName } from '../components/Icon'
import { useLibrary } from '../setlist/LibraryContext'
import { keyOf, type LiveState } from './stageLogic'
import './songFlow.css'

export const AFTER_WORDS: Record<After, { label: string; icon: IconName; hint: string }> = {
  stop: { label: 'Stop', icon: 'stop', hint: 'The song ends and the stage waits' },
  pad: { label: 'Pad', icon: 'wave', hint: 'The song ends into a soft held chord. Press Play for the next one' },
  straight: { label: 'Straight on', icon: 'chevron', hint: 'The next song starts on the very next beat' }
}
const MODES = Object.entries(AFTER_WORDS) as [After, (typeof AFTER_WORDS)[After]][]

/** One song into the next: this song, what happens when it ends, the song it leads to, and the pad under it all. */
export function SongFlow({ state, controller }: { state: LiveState; controller: PerformanceController }) {
  const lib = useLibrary()
  const next = state.onward?.song ?? null
  const holding = !!state.pad
  const key = keyLabel(controller.sounding(state.pad ?? controller.padKey(state)))
  const nextKey = next && keyOf(next)
  const service = lib.stageSlots.length > 1
  const all = lib.stageSlots.every((s) => s.after === lib.after)
  const modes = next ? MODES : MODES.filter(([id]) => id !== 'straight')
  return (
    <section className="flow" aria-label="Between songs" data-after={lib.after}>
      <button type="button" className="flow-pad" aria-pressed={holding} aria-label={`Hold the pad, ${key}`} disabled={state.locked}
        title={`${holding ? 'Let the pad go' : 'Hold a soft chord, for talking or prayer'} (H)`} onClick={() => controller.dispatch({ type: 'pad' })}>
        <Icon name="wave" size={22} /><span>Pad</span><b>{key}</b>
      </button>
      <div className="flow-song">
        <strong>{state.songTitle || 'Free play'}</strong>
        <small>{state.songKey ? `${keyLabel(controller.sounding(state.songKey))} · ` : ''}{state.bpm} BPM</small>
      </div>
      <i className="flow-line" aria-hidden="true" />
      <div className="mus-segments" role="radiogroup" aria-label="When this song ends">
        {modes.map(([id, m]) => (
          <button key={id} type="button" role="radio" aria-checked={(!next && lib.after === 'straight' ? 'stop' : lib.after) === id} title={m.hint}
            disabled={state.locked} onClick={() => lib.setAfter(id)}>
            <Icon name={m.icon} size={17} className={id === 'straight' ? 'rotate-180' : ''} /><span>{m.label}</span>
          </button>
        ))}
      </div>
      <i className="flow-line" aria-hidden="true" />
      <div className="flow-song flow-next">
        <strong>{next?.title ?? (service ? 'Last song' : 'The end')}</strong>
        {next && <small>{nextKey ? `${keyLabel(controller.sounding(nextKey))} · ` : ''}{next.bpm} BPM</small>}
      </div>
      {service && (
        <button type="button" className="mus-toggle flow-all" aria-pressed={all} disabled={state.locked || all}
          title={all ? 'Every song in this service ends this way' : 'End every song in this service this way'} onClick={() => lib.setAfter(lib.after, true)}>
          <Icon name={all ? 'check' : 'list'} size={16} /><span>Every song</span>
        </button>
      )}
    </section>
  )
}
