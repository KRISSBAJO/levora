import { useState, type ReactNode } from 'react'
import { bassBar, styleFor } from '@shared/band/bass'
import { badChords, parseChord, parseChordLine, transposeLine } from '@shared/band/harmony'
import { keysBar, soundFor } from '@shared/band/keys'
import { organBar, organStyleFor } from '@shared/band/organ'
import { percussionBar } from '@shared/band/percussion'
import {
  BASS_STYLES,
  DRAWBAR_NAMES,
  ENSEMBLES,
  HAND_DRUMS,
  drumsFor,
  DRAWBAR_PRESETS,
  KEYS_SOUNDS,
  ORGAN_STYLES,
  ROTARY_MODES,
  type BandSettings,
  type BassStyle,
  type KeysSettings,
  type OrganSettings,
  type PercussionSettings
} from '@shared/band/settings'
import { usePerformance, useLiveState } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'
import type { RouteId } from '../navigation'
import { useSettings } from '../settings/SettingsContext'

/** A short line to hear the bass player: four bars, a common kick pattern. */
const DEMO_CHORDS = 'G | C | D | G'
const DEMO_BPM = 84
/** The keys demo: from held chords to a fill and an ending. */
const DEMO_KEYS_CHORDS = 'G | Em | C | D | G'
/** The organ demo: a gospel turnaround. */
const DEMO_ORGAN_CHORDS = 'Ab | Fm7 | Db Eb | Eb7 | Ab'
const DEMO_KICK = [
  { step: 0, velocity: 0.95 },
  { step: 6, velocity: 0.6 },
  { step: 10, velocity: 0.8 }
]

const COMING: Array<{ name: string; parts: string }> = [
  { name: 'Band coordination', parts: 'Key detection and transposition, the keys and organ sharing space, arrangement by section' }
]

/** The virtual band: which musicians play, and how. */
export function MusiciansPage({ onNavigate }: { onNavigate(id: RouteId): void }) {
  const { settings, update } = useSettings()
  const perf = usePerformance()
  if (!settings) return null
  const band = settings.band
  const set = (patch: Partial<BandSettings>): void => void update({ band: { ...band, ...patch } })
  return (
    <div className="mx-auto flex max-w-6xl flex-col px-6 py-8 lg:px-10">
      <h1 className="text-3xl font-semibold tracking-tight">Musicians</h1>
      <p className="mt-2 max-w-3xl text-muted">
        The virtual band plays with the drummer on one clock. Choose who plays; each follows the song's chords, feel and intensity. The choir and
        the worship leader stay live.
      </p>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col gap-5">
          <Card
            title="Drummer"
            badge={<span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">Always playing</span>}
          >
            <p className="text-sm text-muted">
              Leads the band. Its kick pattern is what the bass locks to; its fills and breaks are where the keys and organ move.{' '}
              <button type="button" className="font-semibold text-accent hover:underline" onClick={() => onNavigate('ai-assistant')}>
                AI drummer settings
              </button>
            </p>
          </Card>
          <BassCard band={band} set={set} controller={perf?.controller ?? null} onNavigate={onNavigate} />
          <KeysCard band={band} set={set} controller={perf?.controller ?? null} onNavigate={onNavigate} />
          <OrganCard band={band} set={set} controller={perf?.controller ?? null} onNavigate={onNavigate} />
        </div>

        <div className="flex flex-col gap-5">
          <Card title="Chords for free play" hint="Songs carry their own chords, one line per section (Setlists › Songs). With no song on the stage the band plays these.">
            <ChordLineField value={band.vamp} onChange={(vamp) => set({ vamp })} />
          </Card>
          <PercussionCard band={band} set={set} onNavigate={onNavigate} />
          <Card title="Coming to the band">
            <ul className="flex flex-col gap-3">
              {COMING.map((c) => (
                <li key={c.name} className="flex items-start justify-between gap-3 rounded-xl border border-dashed border-line p-3">
                  <div>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-sm text-muted">{c.parts}</div>
                  </div>
                  <span className="shrink-0 rounded-full bg-raised px-2.5 py-0.5 text-xs text-muted">Not yet</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}

function BassCard({
  band,
  set,
  controller,
  onNavigate
}: {
  band: BandSettings
  set(patch: Partial<BandSettings>): void
  controller: PerformanceController | null
  onNavigate(id: RouteId): void
}) {
  const bass = band.bass
  const setBass = (patch: Partial<BandSettings['bass']>): void => set({ bass: { ...bass, ...patch } })
  return (
    <Card
      title="Bass guitarist"
      badge={
        <label className="flex items-center gap-2 text-sm font-medium">
          {bass.on ? 'Playing' : 'Off'}
          <Switch label="Bass guitarist plays" checked={bass.on} onChange={(on) => setBass({ on })} />
        </label>
      }
    >
      <div role="radiogroup" aria-label="Bass style" className="grid gap-2 sm:grid-cols-2">
        {BASS_STYLES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={bass.style === s.id}
            onClick={() => setBass({ style: s.id })}
            className={`rounded-xl border p-3 text-left ${bass.style === s.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
          >
            <div className="font-semibold">{s.name}</div>
            <div className="mt-1 text-xs text-muted">{s.description}</div>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <TryBass style={bass.style} />
        <button type="button" onClick={() => onNavigate('mixer')} className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
          Level and tone in the Mixer
        </button>
      </div>
      {controller && <NowPlaying controller={controller} on={bass.on} who="bass" />}
      <p className="mt-4 text-xs text-muted">
        The bass is synthesized for now, like the built-in drums; recorded bass samples can replace it once they are licensed. It rests in breaks,
        holds the root under the ending, and stops with Stop and Panic.
      </p>
    </Card>
  )
}

function KeysCard({
  band,
  set,
  controller,
  onNavigate
}: {
  band: BandSettings
  set(patch: Partial<BandSettings>): void
  controller: PerformanceController | null
  onNavigate(id: RouteId): void
}) {
  const keys = band.keys
  const setKeys = (patch: Partial<KeysSettings>): void => set({ keys: { ...keys, ...patch } })
  const handsOnKeys = keys.sound !== 'pad' && keys.sound !== 'strings'
  return (
    <Card
      title="Keyboardist"
      badge={
        <label className="flex items-center gap-2 text-sm font-medium">
          {keys.on ? 'Playing' : 'Off'}
          <Switch label="Keyboardist plays" checked={keys.on} onChange={(on) => setKeys({ on })} />
        </label>
      }
    >
      <div role="radiogroup" aria-label="Keyboard sound" className="grid gap-2 sm:grid-cols-2">
        {KEYS_SOUNDS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={keys.sound === s.id}
            onClick={() => setKeys({ sound: s.id })}
            className={`rounded-xl border p-3 text-left ${keys.sound === s.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
          >
            <div className="font-semibold">{s.name}</div>
            <div className="mt-1 text-xs text-muted">{s.description}</div>
          </button>
        ))}
      </div>
      <label className={`mt-4 flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 ${handsOnKeys ? '' : 'opacity-50'}`}>
        <span>
          <span className="block font-medium">Worship pad underneath</span>
          <span className="block text-xs text-muted">A soft pad holds each chord under the piano and swells through fills</span>
        </span>
        <Switch label="Worship pad underneath" checked={keys.padUnder} disabled={!handsOnKeys} onChange={(padUnder) => setKeys({ padUnder })} />
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <TryKeys keys={keys} bassOn={band.bass.on} />
        <button type="button" onClick={() => onNavigate('mixer')} className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
          Level and tone in the Mixer
        </button>
      </div>
      {controller && <NowPlaying controller={controller} on={keys.on} who="keys" />}
      <p className="mt-4 text-xs text-muted">
        Plays the same chords as the bass. Quiet passages get held chords, then broken chords, then comping as the intensity rises; it runs up
        into each new section and holds the chord through drum breaks. When the bass plays, the left hand stays out of its way. Synthesized for
        now, like the bass.
      </p>
    </Card>
  )
}

function PercussionCard({ band, set, onNavigate }: { band: BandSettings; set(patch: Partial<BandSettings>): void; onNavigate(id: RouteId): void }) {
  const perc = band.percussion
  const setPerc = (patch: Partial<PercussionSettings>): void => set({ percussion: { ...perc, ...patch } })
  const none = !Object.values(perc.drums).some(Boolean)
  return (
    <Card
      title="Percussionist"
      badge={
        <label className="flex items-center gap-2 text-sm font-medium">
          {perc.on ? 'Playing' : 'Off'}
          <Switch label="Percussionist plays" checked={perc.on} onChange={(on) => setPerc({ on })} />
        </label>
      }
    >
      <div role="radiogroup" aria-label="Ensemble" className="flex flex-col gap-2">
        {ENSEMBLES.map((e) => (
          <button
            key={e.id}
            type="button"
            role="radio"
            aria-checked={perc.ensemble === e.id}
            onClick={() => setPerc({ ensemble: e.id, drums: drumsFor(e.id) })}
            className={`rounded-xl border px-3 py-2.5 text-left ${perc.ensemble === e.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
          >
            <div className="font-semibold">{e.name}</div>
            <div className="mt-0.5 text-xs text-muted">{e.description}</div>
          </button>
        ))}
      </div>
      <h3 className="mt-5 text-sm font-semibold">Drums in the ensemble</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {HAND_DRUMS.map((d) => (
          <label key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm font-medium">
            {d.name}
            <Switch label={d.name} checked={perc.drums[d.id]} onChange={(v) => setPerc({ drums: { ...perc.drums, [d.id]: v } })} />
          </label>
        ))}
      </div>
      {none && <p className="mt-2 text-sm text-danger">No drums selected: the percussionist has nothing to play.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <TryPercussion perc={perc} />
        <button type="button" onClick={() => onNavigate('mixer')} className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
          Level in the Mixer
        </button>
      </div>
      <p className="mt-4 text-xs text-muted">
        Needs no chords: plays with the drummer from the first bar, in 4/4, 3/4 and the 6/8 and 12/8 bell feel. Gets busier with intensity, the
        talking drum calling from intensity 3; it carries the groove through drum breaks and rolls into each new section. Synthesized for now.
      </p>
    </Card>
  )
}

/** Four bars of the ensemble at rising intensity, with a fill and an ending. */
function TryPercussion({ perc }: { perc: PercussionSettings }) {
  const perf = usePerformance()
  const [busy, setBusy] = useState(false)
  if (!perf) return null
  const play = async (): Promise<void> => {
    if (busy) return
    const { engine, controller } = perf
    if (controller.getState().transport !== 'stopped') return
    setBusy(true)
    await engine.ensureRunning(false)
    const beat = 60 / 100
    const t0 = engine.now() + 0.1
    const parts = ['mainA', 'mainA', 'mainB', 'fill', 'ending'] as const
    parts.forEach((part, bar) => {
      const hits = percussionBar({
        barIndex: bar,
        beatsPerBar: 4,
        compound: false,
        swing: 0,
        ensemble: perc.ensemble,
        drums: perc.drums,
        intensity: [2, 3, 4, 4, 4][bar],
        part,
        seed: bar
      })
      for (const h of hits) engine.playPerc({ sound: h.sound, velocity: h.velocity, pitch: h.pitch, bend: h.bend }, t0 + (bar * 4 + h.at) * beat)
    })
    setTimeout(() => setBusy(false), (parts.length * 4 + 1) * beat * 1000)
  }
  return (
    <button
      type="button"
      onClick={() => void play()}
      disabled={busy}
      className="min-h-10 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-60"
    >
      {busy ? 'Playing…' : 'Hear the ensemble'}
    </button>
  )
}

/** Drawbar colours as on a tonewheel organ: brown for the sub-octaves, white for the octaves, black for the rest. */
const DRAWBAR_COLOUR = ['#8b5a2b', '#8b5a2b', '#e8e2d4', '#e8e2d4', '#1f1f1f', '#e8e2d4', '#1f1f1f', '#1f1f1f', '#e8e2d4']

function OrganCard({
  band,
  set,
  controller,
  onNavigate
}: {
  band: BandSettings
  set(patch: Partial<BandSettings>): void
  controller: PerformanceController | null
  onNavigate(id: RouteId): void
}) {
  const organ = band.organ
  const setOrgan = (patch: Partial<OrganSettings>): void => set({ organ: { ...organ, ...patch } })
  const preset = DRAWBAR_PRESETS.find((p) => p.bars.join() === organ.drawbars.join())
  return (
    <Card
      title="Organist"
      badge={
        <label className="flex items-center gap-2 text-sm font-medium">
          {organ.on ? 'Playing' : 'Off'}
          <Switch label="Organist plays" checked={organ.on} onChange={(on) => setOrgan({ on })} />
        </label>
      }
    >
      <div role="radiogroup" aria-label="Organ style" className="grid gap-2 sm:grid-cols-3">
        {ORGAN_STYLES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={organ.style === s.id}
            onClick={() => setOrgan({ style: s.id })}
            className={`rounded-xl border p-3 text-left ${organ.style === s.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
          >
            <div className="font-semibold">{s.name}</div>
            <div className="mt-1 text-xs text-muted">{s.description}</div>
          </button>
        ))}
      </div>

      <h3 className="mt-5 text-sm font-semibold">Drawbars</h3>
      <div role="radiogroup" aria-label="Drawbar preset" className="mt-2 flex flex-wrap gap-2">
        {DRAWBAR_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={preset?.id === p.id}
            onClick={() => setOrgan({ drawbars: [...p.bars] })}
            className={`min-h-9 rounded-lg border px-3 text-sm font-medium ${preset?.id === p.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
          >
            {p.name}
          </button>
        ))}
        {!preset && <span className="self-center text-sm text-muted">Your own setting</span>}
      </div>
      <div className="mt-3 flex items-end justify-between gap-1 rounded-xl bg-raised px-3 py-3 sm:justify-start sm:gap-3">
        {DRAWBAR_NAMES.map((name, n) => (
          <label key={name} className="flex flex-col items-center gap-1">
            <input
              type="range"
              min={0}
              max={8}
              step={1}
              aria-label={`Drawbar ${name}`}
              value={organ.drawbars[n]}
              onChange={(e) => setOrgan({ drawbars: organ.drawbars.map((b, k) => (k === n ? Number(e.target.value) : b)) })}
              className="h-24 w-6 [direction:rtl] [writing-mode:vertical-lr]"
              style={{ accentColor: '#e8e2d4' }}
            />
            <span aria-hidden className="h-1.5 w-5 rounded-full border border-line" style={{ background: DRAWBAR_COLOUR[n] }} />
            <span className="font-mono text-sm font-semibold">{organ.drawbars[n]}</span>
            <span className="text-[11px] text-muted">{name}</span>
          </label>
        ))}
      </div>

      <h3 className="mt-5 text-sm font-semibold">Rotary speaker</h3>
      <div role="radiogroup" aria-label="Rotary speaker" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ROTARY_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={organ.rotary === m.id}
            onClick={() => setOrgan({ rotary: m.id })}
            className={`rounded-xl border p-2.5 text-left ${organ.rotary === m.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-raised'}`}
          >
            <div className="text-sm font-semibold">{m.name}</div>
            <div className="mt-0.5 text-xs text-muted">{m.description}</div>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <TryOrgan organ={organ} bassOn={band.bass.on} />
        <button type="button" onClick={() => onNavigate('mixer')} className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold hover:bg-raised">
          Level and tone in the Mixer
        </button>
      </div>
      {controller && <NowPlaying controller={controller} on={organ.on} who="organ" />}
      <p className="mt-4 text-xs text-muted">
        Plays the same chords as the band. With no bass guitar it plays the bass on the pedals. Drawbar changes are heard from the next chord.
        A tonewheel organ synthesized in Levora, not a recording.
      </p>
    </Card>
  )
}

/** Four bars of the organ in the chosen style, ending with a swell into the last chord. */
function TryOrgan({ organ, bassOn }: { organ: OrganSettings; bassOn: boolean }) {
  const perf = usePerformance()
  const [busy, setBusy] = useState(false)
  if (!perf) return null
  const play = async (): Promise<void> => {
    if (busy) return
    const { engine, controller } = perf
    if (controller.getState().transport !== 'stopped') return
    setBusy(true)
    await engine.ensureRunning(false)
    const chords = parseChordLine(DEMO_ORGAN_CHORDS)
    const beat = 60 / DEMO_BPM
    const t0 = engine.now() + 0.1
    const style = organStyleFor(organ.style, 'praise')
    let prevVoicing: number[] = []
    for (let bar = 0; bar < chords.length; bar++) {
      const o = organBar({
        chords,
        barIndex: bar,
        beatsPerBar: 4,
        style,
        intensity: [2, 3, 4, 4, 3][bar],
        part: bar === chords.length - 1 ? 'ending' : bar === chords.length - 2 ? 'fill' : 'mainA',
        nextChord: chords[bar + 1]?.[0] ?? null,
        bassOn,
        prevVoicing,
        rotary: organ.rotary,
        seed: bar
      })
      prevVoicing = o.voicing
      engine.setRotary(o.rotary, t0 + bar * 4 * beat)
      for (const n of o.notes) {
        engine.playOrgan({ midi: n.midi, duration: n.length * beat, velocity: n.velocity, drawbars: organ.drawbars, swell: n.swell }, t0 + (bar * 4 + n.at) * beat)
      }
    }
    setTimeout(() => setBusy(false), (chords.length * 4 + 1) * beat * 1000)
  }
  return (
    <button
      type="button"
      onClick={() => void play()}
      disabled={busy}
      className="min-h-10 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-60"
    >
      {busy ? 'Playing…' : 'Hear the organ'}
    </button>
  )
}

/** What a musician is playing on the stage right now. */
function NowPlaying({ controller, on, who }: { controller: PerformanceController; on: boolean; who: 'bass' | 'keys' | 'organ' }) {
  const live = useLiveState(controller)
  const chord = controller.band.chordNow(live)
  const text = !on
    ? `Turn the ${{ bass: 'bass', keys: 'keyboardist', organ: 'organist' }[who]} on to hear it on the stage.`
    : live.transport !== 'playing'
      ? chord
        ? `Ready: starts on ${chord.symbol}.`
        : 'No chords yet: add them to the song’s sections, or below for free play.'
      : chord
        ? null
        : 'Resting: this section has no chords.'
  return (
    <div aria-label={{ bass: 'Bass now', keys: 'Keys now', organ: 'Organ now' }[who]} aria-live="polite" className="mt-4 flex items-center gap-3 rounded-xl bg-raised px-4 py-3">
      {text ? (
        <span className="text-sm text-muted">{text}</span>
      ) : (
        <>
          <span className="text-sm text-muted">Playing now</span>
          <span className="font-mono text-2xl font-semibold">{chord!.symbol}</span>
          <span className="text-sm text-muted">
            {live.sections[live.sectionIndex]?.name} · bar {live.barInSection}
          </span>
        </>
      )}
    </div>
  )
}

/** Plays four bars of the chosen style through the Bass channel. */
function TryBass({ style }: { style: BassStyle }) {
  const perf = usePerformance()
  const [busy, setBusy] = useState(false)
  if (!perf) return null
  const play = async (): Promise<void> => {
    if (busy) return
    const { engine, controller } = perf
    if (controller.getState().transport !== 'stopped') return
    setBusy(true)
    await engine.ensureRunning(false)
    const chords = parseChordLine(DEMO_CHORDS)
    const beat = 60 / DEMO_BPM
    const t0 = engine.now() + 0.1
    const played = styleFor(style, 'worship')
    for (let bar = 0; bar < chords.length; bar++) {
      const next = chords[bar + 1]?.[0] ?? parseChord('G')
      const notes = bassBar({
        chords,
        barIndex: bar,
        beatsPerBar: 4,
        stepsPerBeat: 4,
        swing: 0,
        kick: DEMO_KICK,
        style: played,
        intensity: 3,
        part: bar === chords.length - 1 ? 'ending' : 'mainA',
        nextChord: next,
        seed: bar
      })
      for (const n of notes) {
        engine.playBass({ midi: n.midi, duration: n.length * beat, velocity: n.velocity, tone: n.tone, slideFrom: n.slideFrom }, t0 + (bar * 4 + n.at) * beat)
      }
    }
    setTimeout(() => setBusy(false), chords.length * 4 * beat * 1000)
  }
  return (
    <button
      type="button"
      onClick={() => void play()}
      disabled={busy}
      className="min-h-10 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-60"
    >
      {busy ? 'Playing…' : 'Hear this style'}
    </button>
  )
}

/** Plays four bars of the chosen keyboard sound through the Keys channel, building up. */
function TryKeys({ keys, bassOn }: { keys: KeysSettings; bassOn: boolean }) {
  const perf = usePerformance()
  const [busy, setBusy] = useState(false)
  if (!perf) return null
  const play = async (): Promise<void> => {
    if (busy) return
    const { engine, controller } = perf
    if (controller.getState().transport !== 'stopped') return
    setBusy(true)
    await engine.ensureRunning(false)
    const chords = parseChordLine(DEMO_KEYS_CHORDS)
    const beat = 60 / DEMO_BPM
    const t0 = engine.now() + 0.1
    let prevVoicing: number[] = []
    let pushedIn = false
    for (let bar = 0; bar < chords.length; bar++) {
      const k = keysBar({
        chords,
        barIndex: bar,
        beatsPerBar: 4,
        sound: soundFor(keys.sound, 'worship'),
        padUnder: keys.padUnder,
        intensity: [1, 2, 3, 3, 4][bar],
        part: bar === chords.length - 1 ? 'ending' : bar === chords.length - 2 ? 'fill' : 'mainA',
        nextChord: chords[bar + 1]?.[0] ?? null,
        bassOn,
        prevVoicing,
        pushedIn,
        seed: bar
      })
      prevVoicing = k.voicing
      pushedIn = k.pushed
      for (const n of k.notes) {
        engine.playKeys({ midi: n.midi, duration: n.length * beat, velocity: n.velocity, voice: n.voice, swell: n.swell }, t0 + (bar * 4 + n.at) * beat)
      }
    }
    setTimeout(() => setBusy(false), (chords.length * 4 + 1) * beat * 1000)
  }
  return (
    <button
      type="button"
      onClick={() => void play()}
      disabled={busy}
      className="min-h-10 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink disabled:opacity-60"
    >
      {busy ? 'Playing…' : 'Hear this sound'}
    </button>
  )
}

/** A chord line with a check and transposition. */
function ChordLineField({ value, onChange }: { value: string; onChange(v: string): void }) {
  const bad = badChords(value)
  return (
    <div>
      <input
        aria-label="Free-play chords"
        value={value}
        placeholder="G | C | Em | D"
        spellCheck={false}
        aria-invalid={bad.length > 0}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-xl border bg-raised px-3 py-2 font-mono ${bad.length ? 'border-danger' : 'border-line'}`}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        {bad.length > 0 ? (
          <span className="text-danger">Not a chord: {bad.slice(0, 3).join(', ')}</span>
        ) : (
          <span className="text-muted">Bars are separated by “|”; two chords in a bar share it.</span>
        )}
        <span className="ml-auto flex gap-1">
          <button
            type="button"
            aria-label="Transpose down a semitone"
            disabled={!value.trim()}
            onClick={() => onChange(transposeLine(value, -1, 'F'))}
            className="min-h-9 rounded-lg border border-line px-3 font-semibold hover:bg-raised disabled:opacity-40"
          >
            −½
          </button>
          <button
            type="button"
            aria-label="Transpose up a semitone"
            disabled={!value.trim()}
            onClick={() => onChange(transposeLine(value, 1))}
            className="min-h-9 rounded-lg border border-line px-3 font-semibold hover:bg-raised disabled:opacity-40"
          >
            +½
          </button>
        </span>
      </div>
    </div>
  )
}

function Card({ title, hint, badge, children }: { title: string; hint?: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {badge}
      </div>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange(v: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors disabled:cursor-not-allowed ${checked ? 'bg-accent' : 'bg-raised'}`}
    >
      <span className={`block size-6 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}
