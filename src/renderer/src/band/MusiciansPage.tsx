import { useState, type ReactNode } from 'react'
import { bassBar, styleFor } from '@shared/band/bass'
import { badChords, parseChord, parseChordLine, transposeLine } from '@shared/band/harmony'
import { BASS_STYLES, type BandSettings, type BassStyle } from '@shared/band/settings'
import { usePerformance, useLiveState } from '../audio/PerformanceContext'
import type { PerformanceController } from '../audio/performance'
import type { RouteId } from '../navigation'
import { useSettings } from '../settings/SettingsContext'

/** A short line to hear the bass player: four bars, a common kick pattern. */
const DEMO_CHORDS = 'G | C | D | G'
const DEMO_BPM = 84
const DEMO_KICK = [
  { step: 0, velocity: 0.95 },
  { step: 6, velocity: 0.6 },
  { step: 10, velocity: 0.8 }
]

const COMING: Array<{ name: string; parts: string }> = [
  { name: 'Keyboardist', parts: 'Grand piano, electric piano, worship pads, strings' },
  { name: 'Organist', parts: 'Gospel organ with drawbars, rotary speaker and swells' },
  { name: 'Percussionist', parts: 'Talking drum, congas, bongos, shekere, djembe' }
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
              Leads the band. Its kick pattern is what the bass locks to.{' '}
              <button type="button" className="font-semibold text-accent hover:underline" onClick={() => onNavigate('ai-assistant')}>
                AI drummer settings
              </button>
            </p>
          </Card>
          <BassCard band={band} set={set} controller={perf?.controller ?? null} onNavigate={onNavigate} />
        </div>

        <div className="flex flex-col gap-5">
          <Card title="Chords for free play" hint="Songs carry their own chords, one line per section (Setlists › Songs). With no song on the stage the band plays these.">
            <ChordLineField value={band.vamp} onChange={(vamp) => set({ vamp })} />
          </Card>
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
      {controller && <NowPlaying controller={controller} on={bass.on} />}
      <p className="mt-4 text-xs text-muted">
        The bass is synthesized for now, like the built-in drums; recorded bass samples can replace it once they are licensed. It rests in breaks,
        holds the root under the ending, and stops with Stop and Panic.
      </p>
    </Card>
  )
}

/** What the bass is playing on the stage right now. */
function NowPlaying({ controller, on }: { controller: PerformanceController; on: boolean }) {
  const live = useLiveState(controller)
  const chord = controller.band.chordNow(live)
  const text = !on
    ? 'Turn the bass on to hear it on the stage.'
    : live.transport !== 'playing'
      ? chord
        ? `Ready: starts on ${chord.symbol}.`
        : 'No chords yet: add them to the song’s sections, or below for free play.'
      : chord
        ? null
        : 'Resting: this section has no chords.'
  return (
    <div aria-label="Bass now" aria-live="polite" className="mt-4 flex items-center gap-3 rounded-xl bg-raised px-4 py-3">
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
