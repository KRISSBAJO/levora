/**
 * Band coordination controls (Phase 11E): the line-up on the stage (each
 * musician in or out with one tap), the band's transposition, following the
 * chords a live player plays, and the key heard on the input.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { detectKey, keyName, semitonesBetween, transposedKey, type KeyEstimate, type Musician } from '@shared/band/coordination'
import { badChords, parseChordLine, transposeLine } from '@shared/band/harmony'
import type { BandSettings } from '@shared/band/settings'
import { Icon } from '../components/Icon'
import { BandIcon } from './BandIcon'
import { useHeard } from '../ai/AiContext'
import { usePerformance } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'
import type { LiveState } from '../live/stageLogic'
import { useSettings } from '../settings/SettingsContext'

export const MUSICIANS: { id: Musician; name: string }[] = [
  { id: 'bass', name: 'Bass' },
  { id: 'keys', name: 'Keys' },
  { id: 'organ', name: 'Organ' },
  { id: 'percussion', name: 'Percussion' }
]

/** The key of the chords on the stage now: the song's sections, or the free-play chords. */
export function chartKey(state: Pick<LiveState, 'sections'> & Partial<Pick<LiveState, 'songKey'>>, band: BandSettings): KeyEstimate | null {
  const own = state.sections.some((s) => s.chords)
  // The key written on the song wins over the one its chords suggest.
  if (own && state.songKey) return { ...state.songKey, name: keyName(state.songKey.tonic, state.songKey.minor), confidence: 1 }
  const lines = own ? state.sections.map((s) => s.chords ?? '') : [band.vamp]
  return detectKey(lines.flatMap((l) => parseChordLine(l).flat()))
}

const keyAfter = transposedKey

/**
 * Sets the band's transposition. Taps quicker than the settings save still
 * count: each one moves on from the last, not from the saved value.
 */
export function useTranspose(band: BandSettings | undefined, update: (p: { band: BandSettings }) => unknown): (next: (t: number) => number) => void {
  const pending = useRef<number | null>(null)
  useEffect(() => {
    if (band && pending.current === band.transpose) pending.current = null
  }, [band])
  return (next) => {
    if (!band) return
    const t = Math.max(-11, Math.min(11, next(pending.current ?? band.transpose)))
    pending.current = t
    void update({ band: { ...band, transpose: t } })
  }
}

export const transposeLabel = (t: number): string => (t === 0 ? 'As written' : `${t > 0 ? '+' : '−'}${Math.abs(t)} semitone${Math.abs(t) === 1 ? '' : 's'}`)

export function useMutes(controller: PerformanceController | null): (m: Musician) => boolean {
  const band = controller?.band
  const muted = useSyncExternalStore(
    band?.subscribeMutes ?? noop,
    () => (band ? MUSICIANS.filter((m) => band.isMuted(m.id)).map((m) => m.id).join() : '')
  )
  return (m) => muted.split(',').includes(m)
}
const noop = (): (() => void) => () => {}

function useStage(controller: PerformanceController | null): LiveState | null {
  return useSyncExternalStore(controller?.subscribe ?? noop, () => controller?.getSnapshot() ?? null)
}

const PROGRESSIONS = ['C | G | Am | F', 'G | D | Em | C', 'F | C | Dm | Bb', 'D | A | Bm | G']

/** How the band plays together: one row on the Musicians screen. */
export function CoordinationBar() {
  const perf = usePerformance()
  const { settings, update } = useSettings()
  const live = useStage(perf?.controller ?? null)
  const heard = useHeard()
  const move = useTranspose(settings?.band, update)
  if (!settings) return null
  const band = settings.band
  const set = (patch: Partial<BandSettings>): void => void update({ band: { ...band, ...patch } })
  const written = chartKey(live ?? { sections: [] }, band)
  const bad = badChords(band.vamp)
  const suggest = heard.key && written && heard.key.confidence >= 0.3 && semitonesBetween(written, heard.key) !== band.transpose ? heard.key : null
  return (
    <section aria-label="Band coordination" className="mus-together">
      <div className="mus-chords" data-bad={bad.length > 0}>
        <label title="Songs bring their own chords. The band plays these when no song is on the stage."><BandIcon name="chords" size={20} />
          <input aria-label="Free-play chords" list="mus-progressions" value={band.vamp} placeholder="Chords: G | D | Em | C" spellCheck={false} aria-invalid={bad.length > 0} onChange={(e) => set({ vamp: e.target.value })} />
        </label>
        <datalist id="mus-progressions">{PROGRESSIONS.map((v) => <option key={v} value={v} />)}</datalist>
        {band.vamp.trim() && <>
          <button type="button" aria-label="Transpose down a semitone" title="Move these chords down" onClick={() => set({ vamp: transposeLine(band.vamp, -1, 'F') })}><Icon name="down" size={16} /></button>
          <button type="button" aria-label="Transpose up a semitone" title="Move these chords up" onClick={() => set({ vamp: transposeLine(band.vamp, 1) })}><Icon name="up" size={16} /></button>
        </>}
      </div>
      <div className="mus-key" role="group" aria-label="Key">
        <button type="button" aria-label="Band down a semitone" title="Lower the whole band" onClick={() => move((t) => t - 1)}><Icon name="minus" size={18} /></button>
        <span aria-label="Written key"><small>Key</small><strong>{written ? keyAfter(written, band.transpose) : '–'}</strong></span>
        <button type="button" aria-label="Band up a semitone" title="Raise the whole band" onClick={() => move((t) => t + 1)}><Icon name="plus" size={18} /></button>
        <span aria-label="Band transposition" className="sr-only">{transposeLabel(band.transpose)}</span>
      </div>
      <div role="radiogroup" aria-label="Arrangement" className="mus-segments">
        <button type="button" role="radio" aria-checked={band.arrangement === 'build'} title="Keys and organ start; bass, then percussion join as the song grows" onClick={() => set({ arrangement: 'build' })}><BandIcon name="steps" size={18} />Build up</button>
        <button type="button" role="radio" aria-checked={band.arrangement === 'everyone'} title="Everyone plays from the start" onClick={() => set({ arrangement: 'everyone' })}><Icon name="users" size={18} />All in</button>
      </div>
      <button type="button" role="switch" className="mus-toggle" aria-checked={band.followLive} aria-label="Follow the live chords" title="The band plays the chords it hears from your keyboard or guitar. Choose the input in AI Assistant."
        onClick={() => set({ followLive: !band.followLive })}><BandIcon name="mic" size={18} />Follow me</button>
      {(band.followLive || suggest) && <span aria-label="Heard on the input" aria-live="polite" className="mus-heard">
        {heard.chord || heard.key ? <>Hearing <strong>{heard.chord ?? heard.key!.name}</strong></> : 'Listening for chords…'}
        {suggest && <button type="button" onClick={() => move(() => semitonesBetween(written!, suggest))}>Move the band to {suggest.name}</button>}
      </span>}
      {bad.length > 0 && <span className="mus-warn">Not a chord: {bad.slice(0, 3).join(', ')}</span>}
    </section>
  )
}
