import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { describeAction } from '@shared/ai/director'
import type { AiMode, AiSettings, InputChannel } from '@shared/ai/settings'
import { VOICE_CUES, type CueMatch } from '@shared/ai/voice'
import { recommendGrooves, makeVariation, VARIATION_LABEL, type VariationKind } from '@shared/ai/assist'
import { estimateTempo, onsetsFromSamples, type TempoEstimate } from '@shared/ai/tempo'
import { INSTRUMENTS, type InstrumentId } from '@shared/kit'
import { GENRE_LABEL, PART_LABEL, presentParts, type Groove, type PartId } from '@shared/groove'
import { usePerformance, useGrooves, useLiveState, usePreviewPlaying } from '../audio/PerformanceContext'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { Choices, More } from '../band/parts'
import { bridge } from '../bridge'
import { Icon, type IconName } from '../components/Icon'
import { styleArt } from '../groove/styleArt'
import { useSettings } from '../settings/SettingsContext'
import { useAi, useDirector, useListening } from './AiContext'
import { listInputs, type InputDevice } from './listeningEngine'
import '../band/musicians.css'
import './ai.css'

type Tab = 'drummer' | 'listening' | 'voice' | 'assist'
const TABS: Array<{ id: Tab; label: string; icon: BandIconName }> = [
  { id: 'drummer', label: 'Drummer', icon: 'snare' },
  { id: 'listening', label: 'Listening', icon: 'mic' },
  { id: 'voice', label: 'Voice cues', icon: 'speech' },
  { id: 'assist', label: 'Grooves & fills', icon: 'dice' }
]
const KEY = 'levora.ai.tab'

/** The AI drummer: how much it may do, what it hears, and help with grooves. */
export function AiPage() {
  const [tab, setTabState] = useState<Tab>(() => {
    const t = sessionStorage.getItem(KEY)
    return TABS.some((x) => x.id === t) ? (t as Tab) : 'drummer'
  })
  const setTab = (t: Tab): void => {
    sessionStorage.setItem(KEY, t)
    setTabState(t)
  }
  return (
    <div className="musicians ai-page">
      <header>
        <h1>AI Assistant</h1>
        <div role="tablist" aria-label="AI Assistant" className="mus-tabs">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}><BandIcon name={t.icon} size={18} />{t.label}</button>
          ))}
        </div>
      </header>
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label} className="ai-panel">
        {tab === 'drummer' ? <DrummerTab /> : tab === 'listening' ? <ListeningTab /> : tab === 'voice' ? <VoiceTab /> : <AssistTab />}
      </div>
    </div>
  )
}

function useAiSettings(): [AiSettings | null, (patch: Partial<AiSettings>) => void] {
  const { settings, update } = useSettings()
  return [settings?.ai ?? null, (patch) => settings && void update({ ai: { ...settings.ai, ...patch } })]
}

/** Listening and voice need the AI on: one tap, and it only suggests. */
function TurnOn({ set }: { set(patch: Partial<AiSettings>): void }) {
  return <button type="button" className="ai-turn-on" onClick={() => set({ mode: 'suggest' })}><BandIcon name="power" size={18} />Turn the AI on</button>
}

/* ---------- Drummer ---------- */

const MODES: Array<{ id: AiMode; label: string; short: string; text: string; icon: BandIconName }> = [
  { id: 'off', label: 'Off', short: 'You do it all', text: 'The drummer plays only what you press.', icon: 'power' },
  { id: 'suggest', label: 'Suggest', short: 'It asks, you tap', text: 'It proposes changes on the stage; you tap “Do it”.', icon: 'tap' },
  { id: 'auto', label: 'Auto', short: 'It plays along', text: 'It makes the changes it is sure of, and proposes the rest.', icon: 'auto' }
]

function DrummerTab() {
  const [ai, set] = useAiSettings()
  const d = useDirector()
  const ctx = useAi()
  if (!ai) return null
  return <>
    <div role="radiogroup" aria-label="AI mode" className="ai-modes">
      {MODES.map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={ai.mode === m.id} data-mode={m.id} title={m.text} onClick={() => set({ mode: m.id })}>
          <span className="ai-mode-icon"><BandIcon name={m.icon} size={26} /></span>
          <strong>{m.label}</strong><small>{m.short}</small>
        </button>
      ))}
    </div>
    <p className="ai-safe"><Icon name="lock" size={16} />You are always in charge. Stop, Panic and anything you press win.</p>
    <section aria-label="How it plays" className="ai-row">
      <button type="button" role="switch" className="mus-toggle" aria-label="Follow the band's tempo" aria-checked={ai.followTempo} title="Eases the drums towards the tempo it hears, at most 2 BPM a bar"
        onClick={() => set({ followTempo: !ai.followTempo })}><Icon name="metronome" size={18} />Follow the tempo</button>
      <button type="button" role="switch" className="mus-toggle" aria-label="Musical humanization" aria-checked={ai.smartHumanize} title="Plays like a person: a relaxed backbeat and natural hands. Works with the AI off."
        onClick={() => set({ smartHumanize: !ai.smartHumanize })}><BandIcon name="finger" size={18} />Human touch</button>
      <More label="Fine-tune">
        <div className="ai-tune">
          <label title="In Auto, anything it is less sure of is only suggested"><span>How sure before it acts</span>
            <input type="range" aria-label="Confidence needed" min={0.5} max={0.99} step={0.01} value={ai.threshold} onChange={(e) => set({ threshold: Number(e.target.value) })} />
            <strong>{Math.round(ai.threshold * 100)}%</strong></label>
          <label title="It never follows the band further than this"><span>Tempo can move up to</span>
            <select aria-label="Furthest tempo change" value={ai.maxTempoDrift} onChange={(e) => set({ maxTempoDrift: Number(e.target.value) })}>
              {[...new Set([3, 5, 8, 12, 15, 20, ai.maxTempoDrift])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>± {n}%</option>)}
            </select></label>
        </div>
      </More>
    </section>
    {(d.suggestions.length > 0 || d.log.length > 0) && (
      <section aria-label="What the AI did" className="ai-did">
        <h2>What the AI did{d.dormant && <small>Paused until you play</small>}</h2>
        {d.suggestions.map((s) => (
          <div key={s.id} className="ai-suggestion">
            <strong>{s.label}</strong><small>{s.reason}</small>
            <button type="button" onClick={() => ctx?.accept(s.id)}><Icon name="check" size={16} />Do it</button>
          </div>
        ))}
        {d.log.length > 0 && <ol aria-label="AI activity">
          {d.log.map((l, i) => (
            <li key={i} data-kind={l.kind}><time>{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>{l.text}</li>
          ))}
        </ol>}
      </section>
    )}
  </>
}

/* ---------- Listening ---------- */

const CHANNELS: { id: InputChannel; name: string; description: string }[] = [
  { id: 'mix', name: 'Both', description: 'Both channels, mixed' },
  { id: 'left', name: 'Left', description: 'Left, or input 1 on an interface' },
  { id: 'right', name: 'Right', description: 'Right, or input 2 on an interface' }
]

function ListeningTab() {
  const [ai, set] = useAiSettings()
  const { status, snap } = useListening()
  const [inputs, setInputs] = useState<InputDevice[]>([])
  useEffect(() => {
    void listInputs().then(setInputs, () => setInputs([]))
  }, [status.state])
  if (!ai) return null
  const waiting = ai.mode === 'off' && ai.listen && status.state !== 'listening'
  const says = waiting ? 'The AI is off'
    : status.state === 'listening' ? (snap?.active ? 'Listening' : 'Listening. Play something.')
      : status.state === 'starting' ? 'Starting…'
        : status.state === 'error' ? status.message
          : 'Tap to listen to the band'
  return (
    <div className="ai-listen">
      <button type="button" role="switch" aria-label="Listen to the band" aria-checked={ai.listen} className="ai-mic" data-live={status.state === 'listening'}
        style={{ '--level': snap ? snap.energy : 0 } as CSSProperties} onClick={() => set({ listen: !ai.listen })}><BandIcon name="mic" size={64} /></button>
      <p role="status" data-error={status.state === 'error'}>{says}</p>
      {waiting && <TurnOn set={set} />}
      {snap && (
        <div className="ai-hears" aria-label="What it hears">
          <div title={snap.tempo ? `${Math.round(snap.tempo.confidence * 100)}% sure` : 'Needs a few bars'}><Icon name="metronome" size={22} /><strong>{snap.tempo ? Math.round(snap.tempo.bpm) : '–'}</strong><small>Tempo</small></div>
          <div title={snap.calibrated ? (snap.trend > 0 ? 'Rising' : snap.trend < 0 ? 'Falling' : 'Steady') : 'Still learning your soft and loud'}>
            <span className="ai-bars" role="meter" aria-label="Energy" aria-valuenow={snap.energy} aria-valuemin={0} aria-valuemax={1}>{[1, 2, 3, 4, 5].map((n) => <i key={n} data-on={snap.energyLevel >= n} />)}</span>
            <strong>{snap.energyLevel}{snap.calibrated && snap.trend !== 0 && <Icon name={snap.trend > 0 ? 'up' : 'down'} size={18} />}</strong><small>Energy</small></div>
          <div title={`${snap.onsetsPerSecond.toFixed(1)} notes a second`}><Beat at={snap.lastOnset} /><strong>{Math.round(snap.levelDb)}</strong><small>Level, dB</small></div>
        </div>
      )}
      <More label="Choose the input">
        <div className="ai-input">
          <select aria-label="Input device" value={ai.inputDeviceId} onChange={(e) => set({ inputDeviceId: e.target.value })}>
            <option value="">Default input</option>
            {inputs.filter((i) => i.id !== 'default' && i.id !== '').map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
          <Choices label="Input channel" items={CHANNELS} value={ai.inputChannel} onPick={(inputChannel) => set({ inputChannel })} />
        </div>
      </More>
      <p className="ai-note">Stays on this computer and is never played back. Try it at a rehearsal before you trust Auto: it has not been tested with a live band yet.</p>
    </div>
  )
}

function Beat({ at }: { at: number | null }) {
  const fresh = at !== null && performance.now() / 1000 - at < 0.12
  return <span className="ai-beat" data-on={fresh} aria-hidden="true" />
}

/* ---------- Voice ---------- */

const CUE_ICON: Record<string, IconName> = { repeat: 'repeat', higher: 'up', down: 'down', clap: 'hands', worship: 'spark', hold: 'pause', finish: 'flag' }

function VoiceTab() {
  const [ai, set] = useAiSettings()
  const ctx = useAi()
  const [text, setText] = useState('')
  const [result, setResult] = useState<CueMatch | null | undefined>(undefined)
  if (!ai || !ctx) return null
  const s = ctx.speech
  return <>
    <div className="ai-voice">
      <button type="button" role="switch" aria-label="Spoken cues" aria-checked={ai.voice} className="ai-mic small" data-live={s.state === 'listening'} onClick={() => set({ voice: !ai.voice })}><BandIcon name="mic" size={30} /></button>
      <div>
        <p role="status" data-error={s.state === 'error'}>
          {ai.voice && ai.mode === 'off' ? 'The AI is off'
            : s.state === 'listening' ? 'Listening. This sends speech to an online service.'
              : s.state === 'unavailable' || s.state === 'error' ? s.message
                : 'Say it, and the drummer does it'}
        </p>
        {ai.voice && ai.mode === 'off' && <TurnOn set={set} />}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); setResult(ctx.tryPhrase(text)) }}>
        <input aria-label="Phrase" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type: Church, take it higher!" />
        <button type="submit" aria-label="Try" title="Try it"><Icon name="play" size={18} /></button>
      </form>
    </div>
    <ul className="ai-cues" aria-label="Worship-leader cues">
      {VOICE_CUES.map((c) => (
        <li key={c.id}>
          <button type="button" data-hit={result?.cue.id === c.id} title={'Also: ' + c.phrases.slice(1, 4).join(', ')} onClick={() => setResult(ctx.tryPhrase(c.example))}>
            <Icon name={CUE_ICON[c.id] ?? 'spark'} size={28} /><strong>“{c.example}”</strong><small>{c.response}</small>
          </button>
        </li>
      ))}
    </ul>
    {result !== undefined && (
      <p role="status" className="ai-result">
        {result
          ? `Heard “${result.heard}” → ${describeAction(result.cue.action)}${ai.mode === 'off' ? '. The AI is off, so nothing happened.' : ai.mode === 'auto' && result.confidence >= ai.threshold ? '.' : ': suggested on the stage.'}`
          : 'No cue in that.'}
      </p>
    )}
  </>
}

/* ---------- Grooves & fills ---------- */

type Perf = NonNullable<ReturnType<typeof usePerformance>>

function AssistTab() {
  const perf = usePerformance()
  if (!perf) return null
  return <AssistInner perf={perf} />
}

/** One loop at a time: which button is playing, and a tap to stop it. Never over a performance. */
function useLoop(perf: Perf) {
  const previewing = usePreviewPlaying()
  const [id, setId] = useState<string | null>(null)
  useEffect(() => { if (!previewing) setId(null) }, [previewing])
  useEffect(() => () => perf.preview.stop(), [perf])
  const playing = previewing ? id : null
  const toggle = (next: string, groove: Groove, part: PartId, bpm: number): void => {
    const again = playing === next
    perf.preview.stop()
    if (again) return
    setId(next)
    void perf.preview.play({ groove, part, bpm, intensity: 3 })
  }
  return { playing, toggle }
}

function AssistInner({ perf }: { perf: Perf }) {
  const { grooves, refreshGrooves } = useGrooves()
  const { settings, update } = useSettings()
  const stage = useLiveState(perf.controller)
  const loop = useLoop(perf)
  const [open, setOpen] = useState<'idea' | 'tempo' | null>(null)
  const recs = useMemo(
    () => recommendGrooves(grooves, { bpm: stage.bpm, timeSignature: stage.timeSignature, feel: stage.feel }, 5),
    [grooves, stage.bpm, stage.timeSignature, stage.feel]
  )
  if (!settings) return null
  const busy = stage.transport !== 'stopped'
  const slots = settings.grooveSlots
  const feelName = stage.feel === 'praise' ? 'Praise' : 'Worship'
  const choose = (g: Groove): void =>
    void update({ grooveSlots: { ...slots, [g.timeSignature]: { ...slots[g.timeSignature], [stage.feel]: g.id } } })

  return <>
    <h2 className="ai-title">Fits this moment<small>{feelName} · {stage.timeSignature} · {stage.bpm} BPM</small></h2>
    <ol aria-label="Recommended grooves" className="ai-recs">
      {recs.map((r) => {
        const g = r.groove
        const chosen = slots[stage.timeSignature]?.[stage.feel] === g.id
        const on = loop.playing === g.id
        return (
          <li key={g.id} data-playing={on} title={r.reasons.join(' · ')}>
            <button type="button" className="ai-rec-play" style={styleArt(g.genre)} disabled={busy} aria-pressed={on} aria-label={(on ? 'Stop ' : 'Hear ') + g.name} onClick={() => loop.toggle(g.id, g, 'mainA', stage.bpm)}><span><Icon name={on ? 'stop' : 'play'} size={22} /></span></button>
            <strong>{g.name}</strong><small>{GENRE_LABEL[g.genre]} · {g.bpm}</small>
            <button type="button" className="ai-rec-use" disabled={chosen} aria-label={chosen ? 'On stage' : `Use for ${feelName}`} title={chosen ? 'On stage' : `Use for ${feelName}`} onClick={() => choose(g)}><Icon name={chosen ? 'check' : 'plus'} size={18} /></button>
          </li>
        )
      })}
    </ol>
    <div className="ai-tools">
      <button type="button" aria-expanded={open === 'idea'} onClick={() => { perf.preview.stop(); setOpen(open === 'idea' ? null : 'idea') }}><BandIcon name="dice" size={30} /><strong>Make a new idea</strong></button>
      <button type="button" aria-expanded={open === 'tempo'} onClick={() => { perf.preview.stop(); setOpen(open === 'tempo' ? null : 'tempo') }}><Icon name="metronome" size={30} /><strong>Find a song's tempo</strong></button>
    </div>
    {open === 'idea' && <Variations grooves={grooves} perf={perf} bpm={stage.bpm} busy={busy} loop={loop} refresh={refreshGrooves} />}
    {open === 'tempo' && <TempoFromRecording onUse={(bpm) => perf.controller.dispatch({ type: 'set-bpm', bpm })} />}
  </>
}

function TempoFromRecording({ onUse }: { onUse(bpm: number): void }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ name: string; est: TempoEstimate | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const analyse = async (file: File): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const ctx = new OfflineAudioContext(1, 1, 44100)
      const audio = await ctx.decodeAudioData(await file.arrayBuffer())
      // Mono, up to three minutes, skipping a soft first 15 s where the song is long enough.
      const rate = audio.sampleRate
      const from = Math.max(0, Math.min(Math.floor(15 * rate), audio.length - 60 * rate))
      const to = Math.min(audio.length, from + 180 * rate)
      const mono = new Float32Array(to - from)
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const d = audio.getChannelData(c)
        for (let i = from; i < to; i++) mono[i - from] += d[i] / audio.numberOfChannels
      }
      setResult({ name: file.name, est: estimateTempo(onsetsFromSamples(mono, rate, Math.round(rate / 86))) })
    } catch {
      setError('That file could not be read as audio. Try a WAV or MP3.')
    } finally {
      setBusy(false)
    }
  }
  const est = result?.est
  const alternatives = est ? [est.bpm / 2, est.bpm * 2, (est.bpm * 2) / 3, est.bpm * 1.5].filter((b) => b >= 50 && b <= 200) : []
  return (
    <section aria-label="Song tempo from a recording" className="mus-panel ai-tempo">
      <label className="ai-pick" title="It is read on this computer and not kept">
        <Icon name={busy ? 'wave' : 'folder'} size={24} />{busy ? 'Listening…' : 'Choose a recording'}
        <input type="file" aria-label="Recording" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg" className="sr-only" disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void analyse(f)
            e.target.value = ''
          }} />
      </label>
      {error && <p role="alert" className="mus-warn">{error}</p>}
      {result && (
        <div role="status" className="ai-found">
          {est ? <>
            <strong>{Math.round(est.bpm)}</strong><span title={`${Math.round(est.confidence * 100)}% sure`}>BPM</span>
            <button type="button" className="ai-turn-on" onClick={() => onUse(Math.round(est.bpm))}><Icon name="check" size={18} />Use on stage</button>
            {alternatives.length > 0 && <span className="ai-or">or{alternatives.map((b) => <button key={b} type="button" onClick={() => onUse(Math.round(b))}>{Math.round(b)}</button>)}</span>}
          </> : <span>No steady beat found in {result.name}.</span>}
        </div>
      )}
    </section>
  )
}

const IDEAS: { id: VariationKind; name: string; description: string }[] = [
  { id: 'ghosts', name: 'Snare', description: VARIATION_LABEL.ghosts },
  { id: 'kick', name: 'Kick', description: VARIATION_LABEL.kick },
  { id: 'hats', name: 'Cymbals', description: VARIATION_LABEL.hats },
  { id: 'fill', name: 'New fill', description: VARIATION_LABEL.fill }
]
const IDEA_ICON: Record<VariationKind, BandIconName> = { ghosts: 'snare', kick: 'kick', hats: 'cymbal', fill: 'steps' }

function Variations({ grooves, perf, bpm, busy, loop, refresh }: {
  grooves: Groove[]; perf: Perf; bpm: number; busy: boolean; loop: ReturnType<typeof useLoop>; refresh(): Promise<Groove[]>
}) {
  const [grooveId, setGrooveId] = useState(() => perf.controller.upcoming()?.groove.id ?? '')
  const groove = grooves.find((g) => g.id === grooveId) ?? grooves[0]
  const [part, setPart] = useState<PartId>('mainA')
  const [kind, setKind] = useState<VariationKind>('ghosts')
  const [amount, setAmount] = useState(0.5)
  const [seed, setSeed] = useState(1)
  const [saved, setSaved] = useState<string | null>(null)
  const playing = loop.playing === 'variation'
  const target: PartId = kind === 'fill' ? (part === 'fillLong' ? 'fillLong' : 'fill') : part
  const varied = useMemo(
    () =>
      groove ? { ...groove, id: `${groove.id}~variation`, parts: { ...groove.parts, [target]: makeVariation(groove, part, kind, amount, seed) } } : null,
    [groove, part, kind, amount, seed, target]
  )
  useEffect(() => {
    setSaved(null)
    if (playing && varied) perf.preview.update({ groove: varied, part: target, bpm, intensity: 3 })
  }, [varied, playing, perf, target, bpm])
  if (!groove || !varied) return null
  const parts = presentParts(groove).filter((p) => p !== 'ending' && p !== 'break')
  const save = async (): Promise<void> => {
    const g = await bridge.saveGroove({ ...varied, id: '', name: `${groove.name} (variation)`.slice(0, 80) })
    await refresh()
    setSaved(`Saved as “${g.name}” in the Groove Library.`)
  }
  return (
    <section aria-label="Pattern variations and fills" className="mus-panel">
      <Choices label="Idea" items={IDEAS} icons={IDEA_ICON} value={kind} onPick={setKind} />
      <div className="ai-idea">
        <button type="button" className="ai-big-play" disabled={busy} aria-pressed={playing} aria-label={playing ? 'Stop' : 'Listen'} title={playing ? 'Stop' : 'Listen'} onClick={() => loop.toggle('variation', varied, target, bpm)}><Icon name={playing ? 'stop' : 'play'} size={26} /></button>
        <button type="button" className="mus-toggle" onClick={() => setSeed((n) => n + 1)}><BandIcon name="dice" size={20} />Another idea</button>
        <button type="button" className="mus-toggle" aria-label="Save as a new groove" onClick={() => void save()}><BandIcon name="save" size={20} />Save</button>
        <span>{groove.name}</span>
      </div>
      {saved && <p role="status" className="ai-saved"><Icon name="check" size={16} />{saved}</p>}
      <PatternView groove={varied} part={target} />
      <More label="Change the groove">
        <div className="ai-tune">
          <label><span>Groove</span><select aria-label="Groove" value={groove.id} onChange={(e) => setGrooveId(e.target.value)}>
            {grooves.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.timeSignature})</option>)}</select></label>
          <label><span>Part</span><select aria-label="Part" value={part} onChange={(e) => setPart(e.target.value as PartId)}>
            {parts.map((p) => <option key={p} value={p}>{PART_LABEL[p]}</option>)}</select></label>
          <label><span>How much</span><input aria-label="How much" type="range" min={0.1} max={1} step={0.1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></label>
        </div>
      </More>
    </section>
  )
}

const INSTRUMENT_NAME = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.name])) as Record<InstrumentId, string>

/** A read-only grid of one part, so a variation can be seen as well as heard. */
function PatternView({ groove, part }: { groove: Groove; part: PartId }) {
  const p = groove.parts[part]
  if (!p) return null
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-bg/40 p-3" aria-label={`${PART_LABEL[part]} pattern`}>
      {p.tracks.map((t, n) => (
        <div key={`${t.instrument}-${n}`} className="flex items-center gap-2 py-0.5">
          <span className="w-36 shrink-0 truncate text-xs text-muted">
            {INSTRUMENT_NAME[t.instrument]}
            {(t.minIntensity > 1 || t.maxIntensity < 5) && ` (${t.minIntensity}–${t.maxIntensity})`}
          </span>
          <div className="flex gap-0.5">
            {t.steps.map((v, i) => (
              <span
                key={i}
                className={`block h-4 w-3 rounded-sm ${v ? 'bg-accent' : 'bg-raised'} ${i > 0 && i % groove.stepsPerBeat === 0 ? 'ml-1' : ''}`}
                style={v ? { opacity: 0.3 + v * 0.7 } : undefined}
              />
            ))}
          </div>
        </div>
      ))}
      {p.tracks.length === 0 && <p className="text-xs text-muted">Empty.</p>}
    </div>
  )
}
