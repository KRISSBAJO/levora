import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { describeAction } from '@shared/ai/director'
import type { AiMode, AiSettings, InputChannel } from '@shared/ai/settings'
import { VOICE_CUES, type CueMatch } from '@shared/ai/voice'
import { recommendGrooves, makeVariation, VARIATION_LABEL, type VariationKind } from '@shared/ai/assist'
import { estimateTempo, onsetsFromSamples, type TempoEstimate } from '@shared/ai/tempo'
import { INSTRUMENTS, type InstrumentId } from '@shared/kit'
import { GENRE_LABEL, PART_LABEL, presentParts, type Groove, type PartId } from '@shared/groove'
import { usePerformance, useGrooves, useLiveState } from '../audio/PerformanceContext'
import { bridge } from '../bridge'
import { useSettings } from '../settings/SettingsContext'
import { useAi, useDirector, useListening } from './AiContext'
import { listInputs, type InputDevice } from './listeningEngine'

type Tab = 'drummer' | 'listening' | 'voice' | 'assist'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'drummer', label: 'Drummer' },
  { id: 'listening', label: 'Listening' },
  { id: 'voice', label: 'Voice cues' },
  { id: 'assist', label: 'Grooves & fills' }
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
    <div className="mx-auto flex max-w-6xl flex-col px-6 py-8 lg:px-10">
      <h1 className="text-3xl font-semibold tracking-tight">AI Assistant</h1>
      <p className="mt-2 max-w-3xl text-muted">
        A drummer that listens to the band and the worship leader and helps, while you stay in control. It works offline, never stops the
        music and never overrides Stop or Panic.
      </p>
      <div role="tablist" aria-label="AI Assistant" className="mt-6 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-10 rounded-xl px-4 text-sm font-semibold ${tab === t.id ? 'bg-accent text-accent-ink' : 'border border-line hover:bg-raised'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-6" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label}>
        {tab === 'drummer' ? <DrummerTab /> : tab === 'listening' ? <ListeningTab /> : tab === 'voice' ? <VoiceTab /> : <AssistTab />}
      </div>
    </div>
  )
}

function useAiSettings(): [AiSettings | null, (patch: Partial<AiSettings>) => void] {
  const { settings, update } = useSettings()
  return [settings?.ai ?? null, (patch) => settings && void update({ ai: { ...settings.ai, ...patch } })]
}

function Card({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors ${checked ? 'bg-accent' : 'bg-raised'}`}
    >
      <span className={`block size-6 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="font-medium">{title}</div>
        {hint && <p className="max-w-xl text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

/* ---------- Drummer ---------- */

const MODES: Array<{ id: AiMode; label: string; text: string }> = [
  { id: 'off', label: 'Off', text: 'The drummer plays only what you press.' },
  { id: 'suggest', label: 'Suggest', text: 'It proposes changes on the stage; you tap “Do it”.' },
  { id: 'auto', label: 'Auto', text: 'It makes the changes it is sure of, and proposes the rest.' }
]

function DrummerTab() {
  const [ai, set] = useAiSettings()
  const d = useDirector()
  const ctx = useAi()
  if (!ai) return null
  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <div className="flex flex-col gap-5">
        <Card title="How much the AI may do">
          <div role="radiogroup" aria-label="AI mode" className="grid gap-2 sm:grid-cols-3">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={ai.mode === m.id}
                onClick={() => set({ mode: m.id })}
                className={`rounded-xl border p-3 text-left ${ai.mode === m.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
              >
                <div className="font-semibold">{m.label}</div>
                <div className="mt-1 text-xs text-muted">{m.text}</div>
              </button>
            ))}
          </div>
          <div className="mt-2 divide-y divide-line">
            <Row title="Sure enough to act alone" hint="In Auto, changes below this confidence are only suggested.">
              <label className="flex items-center gap-3">
                <input
                  type="range"
                  aria-label="Confidence needed"
                  min={0.5}
                  max={0.99}
                  step={0.01}
                  value={ai.threshold}
                  onChange={(e) => set({ threshold: Number(e.target.value) })}
                  className="w-40"
                />
                <span className="w-12 text-right font-semibold tabular-nums">{Math.round(ai.threshold * 100)} %</span>
              </label>
            </Row>
            <Row title="Follow the band's tempo" hint="Eases the drums towards the tempo it hears, at most 2 BPM a bar.">
              <Switch label="Follow the band's tempo" checked={ai.followTempo} onChange={(v) => set({ followTempo: v })} />
            </Row>
            <Row title="Furthest from the song's tempo" hint="It never follows the band further than this.">
              <select
                aria-label="Furthest tempo change"
                value={ai.maxTempoDrift}
                onChange={(e) => set({ maxTempoDrift: Number(e.target.value) })}
                className="h-10 rounded-xl border border-line bg-raised px-3 font-semibold"
              >
                {[3, 5, 8, 12, 15, 20].map((n) => (
                  <option key={n} value={n}>
                    ± {n} %
                  </option>
                ))}
              </select>
            </Row>
            <Row
              title="Musical humanization"
              hint="Kick on the grid, backbeat laid back in worship, hi-hat hand accents, slow timing drift: played like a person, not at random. Works with the AI off."
            >
              <Switch label="Musical humanization" checked={ai.smartHumanize} onChange={(v) => set({ smartHumanize: v })} />
            </Row>
          </div>
        </Card>
        <Card title="You stay in control">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
            <li>Anything you press wins: the AI keeps out of that kind of change for 10 seconds.</li>
            <li>The AI never stops the music, never presses Panic and never unlocks the stage.</li>
            <li>After Stop or Panic it stays quiet until you start playing again.</li>
            <li>“AI off” on the stage switches it off at once.</li>
          </ul>
        </Card>
      </div>
      <Card title="What the AI did" hint={d.dormant ? 'Paused after Stop or Panic.' : undefined}>
        {d.suggestions.length > 0 && (
          <ul className="mb-3 flex flex-col gap-2">
            {d.suggestions.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-xl border border-accent/50 p-2 text-sm">
                <span className="font-semibold">{s.label}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{s.reason}</span>
                <button type="button" onClick={() => ctx?.accept(s.id)} className="rounded-lg bg-accent px-2.5 py-1 text-xs font-bold text-accent-ink">
                  Do it
                </button>
              </li>
            ))}
          </ul>
        )}
        {d.log.length === 0 ? (
          <p className="text-sm text-muted">Nothing yet. Turn the AI on and play.</p>
        ) : (
          <ol aria-label="AI activity" className="flex max-h-[28rem] flex-col gap-1 overflow-y-auto text-sm">
            {d.log.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className="w-20 shrink-0 text-xs text-muted tabular-nums">
                  {new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
                <span className={l.kind === 'auto' ? 'text-accent' : l.kind === 'override' ? 'text-danger' : ''}>{l.text}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}

/* ---------- Listening ---------- */

function ListeningTab() {
  const [ai, set] = useAiSettings()
  const { status, snap } = useListening()
  const [inputs, setInputs] = useState<InputDevice[]>([])
  useEffect(() => {
    void listInputs().then(setInputs, () => setInputs([]))
  }, [status.state])
  if (!ai) return null
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card
        title="Input"
        hint="A microphone in the room, or the keyboard's line output into an audio interface. Levora only analyses it; it is never played through the speakers."
      >
        <div className="divide-y divide-line">
          <Row title="Listen to the band">
            <Switch label="Listen to the band" checked={ai.listen} onChange={(v) => set({ listen: v })} />
          </Row>
          <Row title="Input">
            <select
              aria-label="Input device"
              value={ai.inputDeviceId}
              onChange={(e) => set({ inputDeviceId: e.target.value })}
              className="h-10 max-w-64 rounded-xl border border-line bg-raised px-3"
            >
              <option value="">Default input</option>
              {inputs
                .filter((i) => i.id !== 'default' && i.id !== '')
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.label}
                  </option>
                ))}
            </select>
          </Row>
          <Row title="Channel" hint="On an interface, the keyboard is often on one side only.">
            <select
              aria-label="Input channel"
              value={ai.inputChannel}
              onChange={(e) => set({ inputChannel: e.target.value as InputChannel })}
              className="h-10 rounded-xl border border-line bg-raised px-3"
            >
              <option value="mix">Both (mix)</option>
              <option value="left">Left / input 1</option>
              <option value="right">Right / input 2</option>
            </select>
          </Row>
        </div>
        <p role="status" className={`mt-3 text-sm ${status.state === 'error' ? 'text-danger' : 'text-muted'}`}>
          {ai.mode === 'off' && ai.listen
            ? 'Turn the AI on (Drummer tab) to start listening.'
            : status.state === 'listening'
              ? `Listening to ${status.label}.`
              : status.state === 'starting'
                ? 'Starting…'
                : status.state === 'error'
                  ? status.message
                  : 'Not listening.'}
        </p>
      </Card>
      <Card title="What it hears">
        {snap ? (
          <div className="grid grid-cols-2 gap-4">
            <Stat
              label="Tempo"
              value={snap.tempo ? snap.tempo.bpm.toFixed(1) : '—'}
              sub={snap.tempo ? `${Math.round(snap.tempo.confidence * 100)} % sure` : 'needs a few bars'}
            />
            <Stat
              label="Energy"
              value={`${snap.energyLevel}/5`}
              sub={snap.calibrated ? (snap.trend > 0 ? 'rising' : snap.trend < 0 ? 'falling' : 'steady') : 'learning soft and loud'}
            />
            <Stat label="Level" value={`${Math.round(snap.levelDb)} dB`} sub={snap.active ? 'playing' : 'quiet'} />
            <Stat label="Notes a second" value={snap.onsetsPerSecond.toFixed(1)} sub={<Beat at={snap.lastOnset} />} />
            <div className="col-span-2">
              <div
                className="h-3 overflow-hidden rounded-full bg-raised"
                aria-label="Energy"
                role="meter"
                aria-valuenow={snap.energy}
                aria-valuemin={0}
                aria-valuemax={1}
              >
                <div className="h-full bg-accent transition-[width]" style={{ width: `${snap.energy * 100}%` }} />
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Nothing yet. Turn listening on.</p>
        )}
        <p className="mt-4 text-xs text-muted">
          Tempo, energy and section changes are worked out on this computer. They were tested with generated audio, not yet with a live band in a church:
          check them at a rehearsal before trusting Auto.
        </p>
      </Card>
    </div>
  )
}

function Beat({ at }: { at: number | null }) {
  const fresh = at !== null && performance.now() / 1000 - at < 0.12
  return <span className={`inline-block size-2.5 rounded-full ${fresh ? 'bg-accent' : 'bg-line'}`} aria-hidden="true" />
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: ReactNode }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{label}</div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted">{sub}</div>
    </div>
  )
}

/* ---------- Voice ---------- */

function VoiceTab() {
  const [ai, set] = useAiSettings()
  const ctx = useAi()
  const [text, setText] = useState('')
  const [result, setResult] = useState<CueMatch | null | undefined>(undefined)
  if (!ai || !ctx) return null
  const s = ctx.speech
  return (
    <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
      <Card title="Worship-leader cues" hint="Understood anywhere in a sentence (“come on church, take it higher!”). Stop and Panic are never voice cues.">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="py-1.5 font-semibold">Leader says</th>
              <th className="py-1.5 font-semibold">Drummer</th>
              <th className="py-1.5 font-semibold">Also understood</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {VOICE_CUES.map((c) => (
              <tr key={c.id}>
                <td className="py-2 font-semibold">“{c.example}”</td>
                <td className="py-2">{c.response}</td>
                <td className="py-2 text-xs text-muted">{c.phrases.slice(1, 4).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="flex flex-col gap-5">
        <Card title="Listen for cues">
          <Row title="Spoken cues">
            <Switch label="Spoken cues" checked={ai.voice} onChange={(v) => set({ voice: v })} />
          </Row>
          <p role="status" className={`text-sm ${s.state === 'error' ? 'text-danger' : 'text-muted'}`}>
            {ai.voice && ai.mode === 'off'
              ? 'Turn the AI on (Drummer tab) first.'
              : s.state === 'listening'
                ? 'Listening for cues. Note: this recognizer sends speech to an online service.'
                : s.state === 'unavailable' || s.state === 'error'
                  ? s.message
                  : 'Off.'}
          </p>
        </Card>
        <Card title="Try a cue" hint="Type what the leader might say. It goes through exactly the same path as speech.">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              setResult(ctx.tryPhrase(text))
            }}
          >
            <input
              aria-label="Phrase"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Church, take it higher!"
              className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-raised px-3"
            />
            <button type="submit" className="h-11 rounded-xl bg-accent px-4 font-semibold text-accent-ink">
              Try
            </button>
          </form>
          {result !== undefined && (
            <p role="status" className="mt-3 text-sm">
              {result
                ? `Heard “${result.heard}” → ${describeAction(result.cue.action)} (${Math.round(result.confidence * 100)} % sure)${
                    ai.mode === 'off'
                      ? '. The AI is off, so nothing happened.'
                      : ai.mode === 'auto' && result.confidence >= ai.threshold
                        ? '.'
                        : ': suggested on the stage.'
                  }`
                : 'No cue in that.'}
            </p>
          )}
        </Card>
      </div>
    </div>
  )
}

/* ---------- Grooves & fills ---------- */

type Perf = NonNullable<ReturnType<typeof usePerformance>>

function AssistTab() {
  const perf = usePerformance()
  if (!perf) return null
  return <AssistInner perf={perf} />
}

function AssistInner({ perf }: { perf: Perf }) {
  const { grooves, refreshGrooves } = useGrooves()
  const { settings, update } = useSettings()
  const stage = useLiveState(perf.controller)
  const recs = useMemo(
    () => recommendGrooves(grooves, { bpm: stage.bpm, timeSignature: stage.timeSignature, feel: stage.feel }, 5),
    [grooves, stage.bpm, stage.timeSignature, stage.feel]
  )
  if (!settings) return null
  const slots = settings.grooveSlots
  const feelName = stage.feel === 'praise' ? 'Praise' : 'Worship'
  const choose = (g: Groove): void =>
    void update({ grooveSlots: { ...slots, [g.timeSignature]: { ...slots[g.timeSignature], [stage.feel]: g.id } } })

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Grooves for this moment" hint={`For ${stage.timeSignature} at ${stage.bpm} BPM, ${feelName.toLowerCase()} feel (from the stage).`}>
        <ol aria-label="Recommended grooves" className="flex flex-col gap-2">
          {recs.map((r) => {
            const chosen = slots[stage.timeSignature]?.[stage.feel] === r.groove.id
            return (
              <li key={r.groove.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{r.groove.name}</div>
                  <div className="truncate text-xs text-muted">
                    {GENRE_LABEL[r.groove.genre]} · {r.reasons.join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={chosen}
                  onClick={() => choose(r.groove)}
                  className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-raised disabled:opacity-60"
                >
                  {chosen ? 'On stage' : `Use for ${feelName}`}
                </button>
              </li>
            )
          })}
        </ol>
      </Card>
      <TempoFromRecording onUse={(bpm) => perf.controller.dispatch({ type: 'set-bpm', bpm })} />
      <div className="lg:col-span-2">
        <Variations grooves={grooves} perf={perf} bpm={stage.bpm} refresh={refreshGrooves} />
      </div>
    </div>
  )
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
    <Card title="Song tempo from a recording" hint="Choose a recording of the song. It is analysed on this computer and not kept.">
      <label className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
        {busy ? 'Listening…' : 'Choose a recording'}
        <input
          type="file"
          aria-label="Recording"
          accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void analyse(f)
            e.target.value = ''
          }}
        />
      </label>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-4" role="status">
          {est ? (
            <>
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-4xl font-semibold tabular-nums">{Math.round(est.bpm)}</span>
                <span className="text-muted">BPM · {Math.round(est.confidence * 100)} % sure</span>
                <button type="button" onClick={() => onUse(Math.round(est.bpm))} className="ml-auto rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-accent-ink">
                  Use on stage
                </button>
              </div>
              <p className="mt-2 text-sm text-muted">
                Feels wrong? Songs are often counted at half or double:{' '}
                {alternatives.map((b) => (
                  <button key={b} type="button" onClick={() => onUse(Math.round(b))} className="mr-1 rounded-md border border-line px-2 py-0.5 text-text hover:bg-raised">
                    {Math.round(b)}
                  </button>
                ))}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">No steady beat found in {result.name}.</p>
          )}
        </div>
      )}
    </Card>
  )
}

const VARIATION_KINDS: VariationKind[] = ['ghosts', 'kick', 'hats', 'fill']

function Variations({ grooves, perf, bpm, refresh }: { grooves: Groove[]; perf: Perf; bpm: number; refresh(): Promise<Groove[]> }) {
  const [grooveId, setGrooveId] = useState(() => perf.controller.upcoming()?.groove.id ?? '')
  const groove = grooves.find((g) => g.id === grooveId) ?? grooves[0]
  const [part, setPart] = useState<PartId>('mainA')
  const [kind, setKind] = useState<VariationKind>('ghosts')
  const [amount, setAmount] = useState(0.5)
  const [seed, setSeed] = useState(1)
  const [saved, setSaved] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const target: PartId = kind === 'fill' ? (part === 'fillLong' ? 'fillLong' : 'fill') : part
  const varied = useMemo(
    () =>
      groove ? { ...groove, id: `${groove.id}~variation`, parts: { ...groove.parts, [target]: makeVariation(groove, part, kind, amount, seed) } } : null,
    [groove, part, kind, amount, seed, target]
  )
  useEffect(() => {
    if (playing && varied) perf.preview.update({ groove: varied, part: target, bpm, intensity: 3 })
  }, [varied, playing, perf, target, bpm])
  useEffect(() => () => perf.preview.stop(), [perf])
  if (!groove || !varied) return null
  const parts = presentParts(groove).filter((p) => p !== 'ending' && p !== 'break')
  const save = async (): Promise<void> => {
    const g = await bridge.saveGroove({ ...varied, id: '', name: `${groove.name} (variation)`.slice(0, 80) })
    await refresh()
    setSaved(`Saved as “${g.name}” in the Groove Library.`)
  }
  return (
    <Card
      title="Pattern variations and fills"
      hint="New ideas built from a groove: the kick on one, the backbeat and the time-keeping hand stay; the details change. Listen, try another, keep the ones you like."
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Groove</span>
          <select aria-label="Groove" value={groove.id} onChange={(e) => setGrooveId(e.target.value)} className="h-10 max-w-72 rounded-xl border border-line bg-raised px-3">
            {grooves.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.timeSignature})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Part</span>
          <select aria-label="Part" value={part} onChange={(e) => setPart(e.target.value as PartId)} className="h-10 rounded-xl border border-line bg-raised px-3">
            {parts.map((p) => (
              <option key={p} value={p}>
                {PART_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Idea</span>
          <select aria-label="Idea" value={kind} onChange={(e) => setKind(e.target.value as VariationKind)} className="h-10 rounded-xl border border-line bg-raised px-3">
            {VARIATION_KINDS.map((k) => (
              <option key={k} value={k}>
                {VARIATION_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">How much</span>
          <input aria-label="How much" type="range" min={0.1} max={1} step={0.1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="h-10 w-32" />
        </label>
        <button type="button" onClick={() => setSeed((s) => s + 1)} className="h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
          Another idea
        </button>
        <button
          type="button"
          onClick={() => {
            if (playing) {
              perf.preview.stop()
              setPlaying(false)
            } else {
              void perf.preview.play({ groove: varied, part: target, bpm, intensity: 3 })
              setPlaying(true)
            }
          }}
          className="h-10 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink"
        >
          {playing ? 'Stop' : 'Listen'}
        </button>
        <button type="button" onClick={() => void save()} className="h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
          Save as a new groove
        </button>
      </div>
      <PatternView groove={varied} part={target} />
      {saved && (
        <p role="status" className="mt-3 text-sm text-accent">
          {saved}
        </p>
      )}
    </Card>
  )
}

const INSTRUMENT_NAME = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i.name])) as Record<InstrumentId, string>

/** A read-only grid of one part, so a variation can be seen as well as heard. */
function PatternView({ groove, part }: { groove: Groove; part: PartId }) {
  const p = groove.parts[part]
  if (!p) return null
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-bg/40 p-3" aria-label={`${PART_LABEL[part]} pattern`}>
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
