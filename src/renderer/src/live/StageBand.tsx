import { useState, type ReactNode } from 'react'
import { semitonesBetween, transposedKey } from '@shared/band/coordination'
import { ENSEMBLES, KEYS_SOUNDS, drumsFor, type BandSettings } from '@shared/band/settings'
import { SIGNATURE_SOUNDS } from '@shared/band/signature'
import { useHeard } from '../ai/AiContext'
import { usePerformance } from '../audio/PerformanceContext'
import { leads, level } from '../audio/sessionMix'
import { MUSICIANS, chartKey, transposeLabel, useMutes, useTranspose } from '../band/BandControls'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { useSessionDesk } from '../band/SessionDesk'
import { Icon } from '../components/Icon'
import { Knob } from '../mixer/controls'
import { useSettings } from '../settings/SettingsContext'
import { cues, tonal, type Cue, type Sax, type Timing } from './director'
import type { LiveAction, LiveState } from './stageLogic'
import '../band/musicians.css'
import '../mixer/mixer.css'
import './stageBand.css'

const TABS = [
  ['band', 'Band', 'headphones'], ['moments', 'Moments', 'fire'], ['solos', 'Solos', 'sax'],
  ['groove', 'Groove', 'congas'], ['signature', 'Signature', 'kora'], ['levels', 'Levels', 'speaker']
] as const satisfies readonly (readonly [string, string, BandIconName])[]
type Tab = (typeof TABS)[number][0]

const PADS: Record<'moments' | 'solos' | 'groove', [Cue, string, BandIconName][]> = {
  moments: [['fire', 'Fire up', 'fire'], ['horns', 'Horns', 'brass'], ['hit', 'Cut & hit', 'bolt'], ['drop', 'Voices only', 'choir'], ['keys', 'Keys only', 'piano'],
    ['swell', 'Organ swell', 'swell'], ['vamp', 'Vamp', 'echo'], ['grand', 'Grand ending', 'hall']],
  solos: [['sax', 'Sax', 'sax'], ['drums', 'Drums', 'kick'], ['talking', 'Talking drum', 'talking'], ['guitar', 'Guitar', 'guitar'], ['bass', 'Bass', 'finger'], ['flute', 'Flute', 'flute'], ['bells', 'Bells', 'agogo']],
  groove: [['original', 'As written', 'auto'], ['highlife', 'Highlife', 'congas'], ['woro', 'Woro', 'bata'], ['down', 'Key down', 'keyDown'], ['up', 'Key up', 'keyUp'], ['home', 'First key', 'undo']]
}
const TIMES: [Timing, string][] = [['now', 'Now'], ['beat', 'Next beat'], ['bar', 'Next bar'], ['section', 'Section end']]
const SEAT_ICON = { bass: 'finger', keys: 'piano', organ: 'organ', percussion: 'talking' } as const
const CHANNEL_ICON: Record<string, BandIconName> = {
  kit: 'kick', bass: 'finger', keys: 'piano', organ: 'organ', guitar: 'guitar', strings: 'strings', melody: 'chords', signature: 'kora', trumpet: 'brass', trombone: 'brass',
  alto: 'sax', tenor: 'sax', soprano: 'sax', flute: 'flute', bells: 'agogo', talking: 'talking', dundun: 'dundun', bata: 'bata', agogo: 'agogo', ogene: 'ogene',
  congas: 'congas', bongos: 'bongos', shekere: 'shekere', djembe: 'djembe'
}
const VAMPS = ['C | G | Am | F', 'G | D | Em | C', 'F | C | Dm | Bb', 'D | A | Bm | G']
/** Kept while the app runs, so the tab is where it was left. */
let lastTab: Tab = 'band'
let lastTiming: Timing = 'bar'

/** The band under the monitor: one job at a time, a picture for each thing you can tap. */
export function StageBand({ state, dispatch, strings, following }: { state: LiveState; dispatch(a: LiveAction): void; strings?: boolean; following?: boolean }) {
  const perf = usePerformance()
  const { settings, update } = useSettings()
  const controller = perf?.controller ?? null
  const [tab, setTab] = useState<Tab>(lastTab)
  const [when, setWhen] = useState<Timing>(lastTiming)
  const [sax, setSax] = useState<Sax>('alto')
  const [soloists, setSoloists] = useState(false)
  const heard = useHeard()
  const isMuted = useMutes(controller)
  const band = (perf?.stageBand ?? settings?.band)!
  const save = (b: BandSettings): void => { if (perf?.adjustStageBand) perf.adjustStageBand(b); else void update({ band: b }) }
  const set = (patch: Partial<BandSettings>): void => save({ ...band, ...patch })
  const move = useTranspose(band, (p) => save(p.band))
  // Always running, whichever tab is open: it keeps the levels applied as the band changes.
  const { visible, mix, setMix } = useSessionDesk(band, true, strings)
  if (!settings || !controller) return null

  const locked = state.locked
  const chord = controller.band.chordNow(state)
  const written = chartKey(state, band)
  const suggest = heard.key && heard.key.confidence >= 0.3 && written && !band.followLive ? semitonesBetween(written, heard.key) : null
  const free = !state.sections.some((s) => s.chords)
  const plays = (id: (typeof MUSICIANS)[number]['id']): boolean => band[id].on && !isMuted(id)
  const wantsChords = !chord && !controller.band.chordsFor(state).length && MUSICIANS.some((m) => m.id !== 'percussion' && plays(m.id))
  const d = state.director
  const cueTab = tab === 'moments' || tab === 'solos' || tab === 'groove'
  const ready = state.transport === 'playing' && !locked && state.activeEvent !== 'ending'
  const open = (t: Tab): void => { lastTab = t; setTab(t) }
  const row = (id: string) => mix[id] ?? { gain: 1, mute: false, solo: false }
  const fader = (id: string, patch: Partial<ReturnType<typeof row>>): void => {
    if (!locked) setMix((m) => ({ ...m, [id]: { ...(m[id] ?? { gain: 1, mute: false, solo: false }), ...patch } }))
  }

  const pad = ([cue, name, icon]: (typeof PADS)['moments'][number]): ReactNode => {
    const active = cue === d?.active?.cue || cue === d?.rhythm || (cue === 'vamp' && !!d?.vamp) || (cue === 'original' && !!d && !d.rhythm && state.transport === 'playing')
    const queued = d?.pending?.cue === cue
    const reason = !ready ? 'Start playing and unlock to use this'
      : following && ['up', 'down', 'home'].includes(cue) ? 'The band is following your live chords'
      : tonal(cue) && !chord ? 'Needs chords'
      : (cue === 'highlife' || cue === 'woro') && state.timeSignature !== '4/4' ? 'Only in 4/4' : ''
    return (
      <button key={cue} type="button" className="sb-pad" disabled={!!reason} data-queued={queued} aria-pressed={active}
        title={reason || (queued ? 'Tap again to cancel' : cues[cue])}
        onClick={() => dispatch(queued ? { type: 'cancelCue' } : { type: 'direct', command: { cue, when, sax } })}>
        <BandIcon name={icon} size={28} />
        <span>{cue === 'vamp' && active ? 'Release vamp' : name}</span>
        {cue === 'home' && !!d?.shift && <small>{d.shift > 0 ? '+' : '−'}{Math.abs(d.shift)}</small>}
      </button>
    )
  }

  const seat = (id: string, name: string, icon: BandIconName, on: boolean, tap: () => void, sound?: ReactNode): ReactNode => (
    <div key={id} className="sb-seat" data-on={on}>
      <button type="button" aria-pressed={on} title={on ? `Rest the ${name.toLowerCase()}` : `Bring in the ${name.toLowerCase()}`} onClick={tap}>
        <BandIcon name={icon} size={32} /><span>{name}</span>
      </button>
      {sound}
    </div>
  )

  return (
    <section className="sb" aria-label="Band">
      <div className="sb-top">
        <div role="tablist" aria-label="Band controls" className="mus-tabs">
          {TABS.map(([id, name, icon]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} title={name} onClick={() => open(id)}><BandIcon name={icon} size={18} /><span>{name}</span></button>
          ))}
        </div>
        <div className="sb-now" aria-live="polite">
          {d?.pending && <button type="button" disabled={locked} aria-label="Cancel cue" title="Cancel" onClick={() => dispatch({ type: 'cancelCue' })}>{cues[d.pending.cue]} · {TIMES.find(([t]) => t === d.pending!.when)![1].toLowerCase()} <b>×</b></button>}
          {!d?.pending && d?.active && <span>{cues[d.active.cue]}</span>}
          {!d?.pending && !d?.active && cueTab && !ready && <em>{locked ? 'Locked' : 'Press Play first'}</em>}
          {!cueTab && suggest !== null && suggest !== band.transpose && (
            <button type="button" disabled={locked} onClick={() => move(() => suggest)}>Hearing {heard.key!.name}: move the band {transposeLabel(suggest).replace('As written', 'back')}</button>
          )}
        </div>
        {chord && <strong className="sb-chord" aria-label="Band chord" title={band.followLive ? 'Following your live chords' : 'The chord now'}>{chord.symbol}</strong>}
        {cueTab ? (
          <div role="radiogroup" aria-label="Cue timing" className="mus-segments">
            {TIMES.map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={when === id} onClick={() => { lastTiming = id; setWhen(id) }}>{name}</button>)}
          </div>
        ) : (
          <div className="mus-key" role="group" aria-label="Band key">
            <button type="button" disabled={locked} aria-label="Band down a semitone" title="Lower the whole band" onClick={() => move((t) => t - 1)}><Icon name="minus" size={18} /></button>
            <span title={transposeLabel(band.transpose)}><small>Key</small><strong>{written ? transposedKey(written, band.transpose) : band.transpose > 0 ? `+${band.transpose}` : band.transpose || '–'}</strong></span>
            <button type="button" disabled={locked} aria-label="Band up a semitone" title="Raise the whole band" onClick={() => move((t) => t + 1)}><Icon name="plus" size={18} /></button>
            {band.transpose !== 0 && <button type="button" disabled={locked} aria-label="Reset key" title="Back to the written key" onClick={() => move(() => 0)}><BandIcon name="undo" size={17} /></button>}
          </div>
        )}
      </div>

      <fieldset disabled={locked} className="sb-panel" role="tabpanel" aria-label={TABS.find(([id]) => id === tab)![1]}>
        {tab === 'band' && <div className="sb-seats" role="group" aria-label="Musicians on stage">
          {seat('kit', 'Drums', 'kick', !row('kit').mute, () => fader('kit', { mute: !row('kit').mute }))}
          {MUSICIANS.map((m) => seat(m.id, m.name, SEAT_ICON[m.id], plays(m.id), () => {
            if (band[m.id].on) controller.band.setMuted(m.id, plays(m.id))
            else {
              controller.band.setMuted(m.id, false)
              set({ [m.id]: { ...band[m.id], on: true } })
            }
          }, m.id === 'keys' && band.keys.on
            ? <select aria-label="Keys sound" value={band.keys.sound} onChange={(e) => set({ keys: { ...band.keys, sound: e.target.value as BandSettings['keys']['sound'] } })}>{KEYS_SOUNDS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            : m.id === 'percussion' && band.percussion.on
              ? <select aria-label="Percussion ensemble" value={band.percussion.ensemble} onChange={(e) => {
                  const ensemble = e.target.value as BandSettings['percussion']['ensemble']
                  set({ percussion: { ...band.percussion, ensemble, drums: drumsFor(ensemble) } })
                }}>{ENSEMBLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              : undefined))}
          <div className="sb-side">
            <button type="button" className="mus-toggle" role="switch" aria-checked={band.arrangement === 'build'} title="Players join as the energy rises. Off: everyone plays all the time" onClick={() => set({ arrangement: band.arrangement === 'build' ? 'everyone' : 'build' })}><BandIcon name="steps" size={18} />Join as it builds</button>
            {free && <select aria-label="Free play chords" value={band.vamp} onChange={(e) => set({ vamp: e.target.value })}>
              <option value="">Choose chords</option>
              {[...new Set([...VAMPS, band.vamp])].filter(Boolean).map((v) => <option key={v}>{v}</option>)}
            </select>}
            {wantsChords && <p>The band needs chords here</p>}
          </div>
        </div>}

        {cueTab && <div className="sb-pads" role="region" aria-label="Live Band Director">
          {PADS[tab].map(pad)}
          {tab === 'solos' && <div role="radiogroup" aria-label="Sax voice" className="sb-sax">
            {(['soprano', 'alto', 'tenor'] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={sax === v} title={`Play the sax solo on ${v}`} onClick={() => setSax(v)}><BandIcon name="sax" size={14} />{v}</button>)}
          </div>}
        </div>}

        {tab === 'signature' && <div className="sb-covers" role="radiogroup" aria-label="Signature sound">
          <button type="button" role="radio" aria-checked={!band.signature} onClick={() => set({ signature: undefined })}>None</button>
          {SIGNATURE_SOUNDS.map((s, i) => (
            <button key={s.id} type="button" role="radio" aria-checked={band.signature === s.id} title={s.description} data-art onClick={() => set({ signature: s.id })}
              style={{ backgroundPosition: `${(i % 4) * (100 / 3)}% ${Math.floor(i / 4) * (100 / 3)}%` }}>{s.name}</button>
          ))}
        </div>}

        {tab === 'levels' && <div className="sb-levels">
          {visible.filter(([id]) => leads.some(([l]) => l === id) === soloists).map(([id, full]) => {
            const r = row(id), name = id === 'talking' ? 'Talking drum' : full.split(' · ').pop()!
            return (
              <div key={id} data-on={!r.mute} data-quiet={!level(mix, id)}>
                <button type="button" aria-label={'Mute ' + name} aria-pressed={r.mute} title={r.mute ? `Bring back ${name}` : `Mute ${name}`} onClick={() => fader(id, { mute: !r.mute })}><BandIcon name={r.mute ? 'mute' : CHANNEL_ICON[id] ?? 'kick'} size={24} /><span>{name}</span></button>
                <div>
                  <Knob label={name + ' level'} name={null} size={34} value={r.gain} min={0} max={1.25} step={0.01} reset={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(gain) => fader(id, { gain })} />
                  <button type="button" aria-label={'Solo ' + name} title={`Hear only ${name}`} aria-pressed={r.solo} onClick={() => fader(id, { solo: !r.solo })}><BandIcon name="headphones" size={16} /></button>
                </div>
              </div>
            )
          })}
          <button type="button" className="sb-reset" aria-pressed={soloists} title="Trumpet, trombone, saxes, flute and bells" onClick={() => setSoloists(!soloists)}><BandIcon name="sax" size={22} />Soloists</button>
          <button type="button" className="sb-reset" title="All levels back to normal, nothing muted" onClick={() => setMix({})}><BandIcon name="undo" size={20} />Reset</button>
        </div>}
      </fieldset>
    </section>
  )
}
