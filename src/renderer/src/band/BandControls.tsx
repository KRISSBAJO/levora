/**
 * Band coordination controls (Phase 11E): the line-up on the stage (each
 * musician in or out with one tap), the band's transposition, following the
 * chords a live player plays, and the key heard on the input.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { detectKey, semitonesBetween, transposedKey, type KeyEstimate, type Musician } from '@shared/band/coordination'
import { parseChordLine } from '@shared/band/harmony'
import type { BandSettings } from '@shared/band/settings'
import {KEYS_SOUNDS,ENSEMBLES,drumsFor} from '@shared/band/settings'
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
export function chartKey(state: Pick<LiveState, 'sections'>, band: BandSettings): KeyEstimate | null {
  const lines = state.sections.some((s) => s.chords) ? state.sections.map((s) => s.chords ?? '') : [band.vamp]
  return detectKey(lines.flatMap((l) => parseChordLine(l).flat()))
}

const keyAfter = transposedKey

/**
 * Sets the band's transposition. Taps quicker than the settings save still
 * count: each one moves on from the last, not from the saved value.
 */
function useTranspose(band: BandSettings | undefined, update: (p: { band: BandSettings }) => unknown): (next: (t: number) => number) => void {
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

function useMutes(controller: PerformanceController | null): (m: Musician) => boolean {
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

/** Keep the line-up available even when starting with drums alone. */
export function BandStrip() {
  const perf = usePerformance()
  const { settings, update } = useSettings()
  const controller = perf?.controller ?? null
  const isMuted = useMutes(controller)
  const live = useStage(controller)
  const heard = useHeard()
  const active=perf?.stageBand??settings?.band
  const move = useTranspose(active, perf?.adjustStageBand?({band})=>perf.adjustStageBand?.(band):update)
  if (!settings || !controller || !live) return null
  const band = active!
  const selected = MUSICIANS
  const set=(patch:Partial<BandSettings>)=>perf?.adjustStageBand?perf.adjustStageBand({...band,...patch}):void update({band:{...band,...patch}})
  const free=!live.sections.some(s=>s.chords)
  const chord = controller.band.chordNow(live)
  const written = chartKey(live, band)
  const setTranspose = (transpose: number): void => move(() => transpose)
  const suggest =
    heard.key && heard.key.confidence >= 0.3 && written && !band.followLive ? semitonesBetween(written, heard.key) : null
  return (
    <fieldset disabled={live.locked} role="region" aria-label="Band" className="flex min-w-0 min-h-11 flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5 text-sm">
      <span className="shrink-0 rounded-lg bg-raised px-2 py-1 text-xs font-bold uppercase tracking-wider text-muted">Live layers</span>
      <div role="group" aria-label="Musicians on stage" className="flex flex-wrap gap-1">
        {selected.map((m) => {
          const playing = band[m.id].on && !isMuted(m.id)
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={playing}
              title={playing ? `Take the ${m.name.toLowerCase()} out` : `Bring the ${m.name.toLowerCase()} back`}
              onClick={()=>{
                if(band[m.id].on)controller.band.setMuted(m.id,playing)
                else {
                  controller.band.setMuted(m.id,false)
                  set({[m.id]:{...band[m.id],on:true}})
                }
              }}
              className={`min-h-8 rounded-lg border px-2.5 text-xs font-bold ${playing ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted'}`}
            >
              {!playing&&<span aria-hidden="true">+ </span>}{m.name}
            </button>
          )
        })}
      </div>
      {band.keys.on&&<select className="rounded-lg bg-raised p-2 text-xs" aria-label="Keys sound" value={band.keys.sound} onChange={e=>set({keys:{...band.keys,sound:e.target.value as BandSettings['keys']['sound']}})}>
        {KEYS_SOUNDS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      {band.percussion.on&&<select className="rounded-lg bg-raised p-2 text-xs" aria-label="Percussion ensemble" value={band.percussion.ensemble} onChange={e=>{
        const ensemble=e.target.value as BandSettings['percussion']['ensemble']
        set({percussion:{...band.percussion,ensemble,drums:drumsFor(ensemble)}})
      }}>{ENSEMBLES.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      {selected.some(m=>band[m.id].on)&&<button className="rounded-lg border border-line p-2 text-xs" title="Switch between intensity-based and unrestricted layers" onClick={()=>set({arrangement:band.arrangement==='build'?'everyone':'build'})}>{band.arrangement==='build'?'Follow intensity':'All layers'}</button>}
      {free&&<select className="rounded-lg bg-raised p-2 text-xs" aria-label="Free play chords" value={band.vamp} onChange={e=>set({vamp:e.target.value})}>
        <option value="">Choose chords</option>
        {Array.from(new Set(['C | G | Am | F','G | D | Em | C','F | C | Dm | Bb','D | A | Bm | G',band.vamp])).filter(Boolean).map(v=><option key={v}>{v}</option>)}</select>}
      {!controller.band.chordsFor(live).length&&!chord&&selected.some(m=>m.id!=='percussion'&&band[m.id].on&&!isMuted(m.id))&&<span className="text-accent text-xs">Harmony needs chords for this section</span>}
      {chord && (
        <span className="flex items-baseline gap-1.5" aria-label="Band chord">
          <span className="font-mono text-lg font-semibold">{chord.symbol}</span>
          {band.followLive && <span className="text-xs text-accent">live</span>}
        </span>
      )}
      <span className="ml-auto flex items-center gap-1" role="group" aria-label="Band key">
        {written && <span className="text-xs text-muted">{band.transpose ? `${written.name} → ${keyAfter(written, band.transpose)}` : written.name}</span>}
        <button type="button" aria-label="Band down a semitone" onClick={() => move((t) => t - 1)} className="min-h-8 rounded-lg border border-line px-2 font-semibold hover:bg-raised">
          −½
        </button>
        <button type="button" aria-label="Band up a semitone" onClick={() => move((t) => t + 1)} className="min-h-8 rounded-lg border border-line px-2 font-semibold hover:bg-raised">
          +½
        </button>
        {band.transpose !== 0 && (
          <button type="button" onClick={() => setTranspose(0)} className="min-h-8 rounded-lg px-2 text-xs text-muted hover:text-text">
            Reset
          </button>
        )}
      </span>
      {suggest !== null && suggest !== band.transpose && (
        <button type="button" onClick={() => setTranspose(suggest)} className="min-h-8 rounded-lg border border-accent/60 px-2.5 text-xs font-semibold text-accent">
          Hearing {heard.key!.name}: move the band {transposeLabel(suggest).replace('As written', 'back')}
        </button>
      )}
    </fieldset>
  )
}

/** Band coordination on the Musicians screen. */
export function CoordinationCard() {
  const perf = usePerformance()
  const { settings, update } = useSettings()
  const live = useStage(perf?.controller ?? null)
  const heard = useHeard()
  const move = useTranspose(settings?.band, update)
  if (!settings) return null
  const band = settings.band
  const set = (patch: Partial<BandSettings>): void => void update({ band: { ...band, ...patch } })
  const written = chartKey(live ?? { sections: [] }, band)
  return (
    <section aria-label="Band coordination" className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-semibold">Band coordination</h2>
      <p className="mt-1 text-sm text-muted">All musicians share the drummer's clock and the same chords. Take any of them in or out on the Live Stage.</p>

      <h3 className="mt-4 text-sm font-semibold">Arrangement</h3>
      <div role="radiogroup" aria-label="Arrangement" className="mt-2 grid gap-2 sm:grid-cols-2">
        {(
          [
            ['build', 'Build with the song', 'Keys and organ first; bass from intensity 2; percussion from 3'],
            ['everyone', 'Everyone plays', 'Every selected musician plays all the time']
          ] as const
        ).map(([id, name, description]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={band.arrangement === id}
            onClick={() => set({ arrangement: id })}
            className={`rounded-xl border p-3 text-left ${band.arrangement === id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
          >
            <div className="font-semibold">{name}</div>
            <div className="mt-1 text-xs text-muted">{description}</div>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">When the piano and organ both play, the organ holds and sits an octave higher, and the keyboard's pad steps aside for it.</p>

      <h3 className="mt-5 text-sm font-semibold">Key</h3>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span aria-label="Written key">{written ? <>Chords on the stage are in <strong>{written.name}</strong></> : 'No chords on the stage yet'}</span>
        <span className="ml-auto flex items-center gap-1">
          <span className="text-muted" aria-label="Band transposition">
            {transposeLabel(band.transpose)}
            {written && band.transpose ? ` (${keyAfter(written, band.transpose)})` : ''}
          </span>
          <button type="button" aria-label="Band down a semitone" onClick={() => move((t) => t - 1)} className="min-h-9 rounded-lg border border-line px-3 font-semibold hover:bg-raised">
            −½
          </button>
          <button type="button" aria-label="Band up a semitone" onClick={() => move((t) => t + 1)} className="min-h-9 rounded-lg border border-line px-3 font-semibold hover:bg-raised">
            +½
          </button>
        </span>
      </div>

      <h3 className="mt-5 text-sm font-semibold">Follow a live player</h3>
      <label className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
        <span>
          <span className="block font-medium">Play the chords the input hears</span>
          <span className="block text-xs text-muted">
            For a worship leader on keys or guitar: the band moves when they change chord. Uses the input chosen in AI Assistant › Listening;
            a line from the keyboard works best.
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={band.followLive}
          aria-label="Follow the live chords"
          onClick={() => set({ followLive: !band.followLive })}
          className={`h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors ${band.followLive ? 'bg-accent' : 'bg-raised'}`}
        >
          <span className={`block size-6 rounded-full bg-white transition-transform ${band.followLive ? 'translate-x-5' : ''}`} />
        </button>
      </label>
      <div aria-label="Heard on the input" aria-live="polite" className="mt-2 rounded-xl bg-raised px-4 py-3 text-sm">
        {heard.chord || heard.key ? (
          <>
            Hearing <strong className="font-mono">{heard.chord ?? '…'}</strong>
            {heard.key && (
              <>
                {' '}
                · key of <strong>{heard.key.name}</strong>
                {written && heard.key.confidence >= 0.3 && semitonesBetween(written, heard.key) !== band.transpose && (
                  <button type="button" onClick={() => move(() => semitonesBetween(written, heard.key!))} className="ml-2 font-semibold text-accent hover:underline">
                    Move the band to {heard.key.name}
                  </button>
                )}
              </>
            )}
          </>
        ) : (
          <span className="text-muted">Nothing heard yet. Chords and the key appear here while the input is listening.</span>
        )}
      </div>
    </section>
  )
}
