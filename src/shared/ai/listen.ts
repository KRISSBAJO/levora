/**
 * Level 2, live listening: turns frames from a microphone or a keyboard's
 * line output into beats, tempo, musical energy and section changes.
 *
 * Frames arrive every ~20 ms with the signal level and, when available, a
 * magnitude spectrum. Everything is relative to what this input has done in
 * the last minute, so it adapts to a quiet piano or a loud band.
 */
import { estimateTempo, foldTempo, type Onset, type TempoEstimate } from './tempo'

export interface ListenFrame {
  /** Seconds (any steady clock). */
  time: number
  /** RMS level of the latest window, 0–1. */
  rms: number
  /** Linear magnitudes of the latest window (optional; improves onsets). */
  spectrum?: Float32Array
}

export type SectionChange = 'rise' | 'drop' | 'silence' | 'resume'

export interface ListenSnapshot {
  /** Hearing anything above the room's noise. */
  active: boolean
  /** Level in dBFS, smoothed. */
  levelDb: number
  /** Musical energy, 0–1, relative to this input's recent range. */
  energy: number
  /** The same as a stage intensity, 1–5. */
  energyLevel: number
  /** Soft and loud playing both heard (10 dB apart), so energy levels mean something. */
  calibrated: boolean
  /** Energy rising (+1), falling (−1) or steady (0) over the last few seconds. */
  trend: -1 | 0 | 1
  tempo: TempoEstimate | null
  /** Time of the latest onset, for a beat light. */
  lastOnset: number | null
  onsetsPerSecond: number
}

export interface ListenEvent {
  time: number
  change: SectionChange
  /** dB difference that caused it (rise/drop). */
  amount: number
}

const dbOf = (rms: number): number => 20 * Math.log10(Math.max(1e-6, rms))
const SILENCE_SECONDS = 1.2
const EVENT_GAP = 4

export class ListeningAnalyzer {
  private onsets: Onset[] = []
  private prevSpectrum: Float32Array | null = null
  private prevLevel = -120
  private flux: { time: number; v: number }[] = []
  private lastOnsetTime = -1
  private fast = -90
  private slow = -90
  private noiseFloor = -60
  private loud = -90
  private quiet = 0
  /** No section events before this time (averages settling after a start). */
  private warmUntil = 3
  private lastSoundAt = -Infinity
  private silent = true
  private lastEventAt = -Infinity
  private lastChange: SectionChange | null = null
  private tempo: TempoEstimate | null = null
  private tempoAt = -Infinity
  private time = 0
  /** Stage tempo, to keep the estimate in the right octave. */
  prior: number | null = null

  process(f: ListenFrame): ListenEvent[] {
    this.time = f.time
    const db = dbOf(f.rms)
    const events: ListenEvent[] = []

    // Room noise floor follows quiet moments quickly and loud ones slowly.
    this.noiseFloor = db < this.noiseFloor ? this.noiseFloor * 0.9 + db * 0.1 : this.noiseFloor * 0.9995 + db * 0.0005
    this.noiseFloor = Math.min(this.noiseFloor, -30)
    const sounding = db > this.noiseFloor + 8 && db > -65
    if (sounding) this.lastSoundAt = f.time

    // Energy: fast (≈1.5 s) and slow (≈8 s) averages in dB. While warming up
    // the slow one follows the fast one, so a start is not mistaken for a rise.
    const a = (sec: number): number => 1 - Math.exp(-0.02 / sec)
    if (sounding && this.fast <= -89) this.fast = this.slow = db // first sound: start from it
    if (sounding || !this.silent) {
      this.fast += (db - this.fast) * a(1.5)
      this.slow += (db - this.slow) * a(f.time < this.warmUntil ? 1.5 : 8)
      // Just after a rise or drop, keep the baseline with it: one change, one event.
      if (f.time - this.lastEventAt < EVENT_GAP && this.lastChange !== 'silence') this.slow = this.fast
    }
    // Softest and loudest playing, drifting back slowly (≈3 dB a minute).
    if (sounding && !this.silent && f.time >= this.warmUntil) {
      this.loud = Math.max(this.fast, this.loud - 0.001)
      this.quiet = Math.min(this.fast, this.quiet + 0.001)
    }

    // Onsets: rise in spectrum (or level) above a moving threshold.
    let v: number
    if (f.spectrum && this.prevSpectrum && this.prevSpectrum.length === f.spectrum.length) {
      let s = 0
      for (let i = 1; i < f.spectrum.length; i++) {
        const d = Math.log1p(f.spectrum[i] * 100) - Math.log1p(this.prevSpectrum[i] * 100)
        if (d > 0) s += d
      }
      v = s / f.spectrum.length
    } else {
      v = Math.max(0, db - this.prevLevel) / 20
    }
    this.prevSpectrum = f.spectrum ? Float32Array.from(f.spectrum) : null
    this.prevLevel = db
    this.flux.push({ time: f.time, v })
    while (this.flux.length && this.flux[0].time < f.time - 1) this.flux.shift()
    const mean = this.flux.reduce((s, x) => s + x.v, 0) / this.flux.length
    if (sounding && v > mean * 1.6 + 0.01 && f.time - this.lastOnsetTime > 0.09) {
      this.onsets.push({ time: f.time, strength: v })
      this.lastOnsetTime = f.time
    }
    while (this.onsets.length && this.onsets[0].time < f.time - 10) this.onsets.shift()

    // Tempo every half second over the last 10 s.
    if (f.time - this.tempoAt >= 0.5) {
      this.tempoAt = f.time
      const est = estimateTempo(this.onsets, { prior: this.prior ?? undefined })
      this.tempo = est && this.prior ? { ...est, bpm: Math.round(foldTempo(est.bpm, this.prior) * 10) / 10 } : est
    }

    // Section changes.
    const wasSilent = this.silent
    this.silent = f.time - this.lastSoundAt > SILENCE_SECONDS
    if (this.silent && !wasSilent) {
      events.push({ time: f.time, change: 'silence', amount: 0 })
      this.lastEventAt = f.time
    } else if (!this.silent && wasSilent && this.lastSoundAt > -Infinity && f.time > 2) {
      events.push({ time: f.time, change: 'resume', amount: 0 })
      this.lastEventAt = f.time
      this.fast = this.slow = db // start the averages from here
      this.warmUntil = f.time + 2
    } else if (!this.silent && f.time >= this.warmUntil + 2 && f.time - this.lastEventAt >= EVENT_GAP) {
      const diff = this.fast - this.slow
      if (diff >= 4) events.push({ time: f.time, change: 'rise', amount: Math.round(diff * 10) / 10 })
      else if (diff <= -5) events.push({ time: f.time, change: 'drop', amount: Math.round(diff * 10) / 10 })
      if (events.length) this.lastEventAt = f.time
    }
    if (events.length) this.lastChange = events[events.length - 1].change
    return events
  }

  snapshot(): ListenSnapshot {
    const calibrated = this.loud - this.quiet >= 10
    // Between the softest and loudest playing heard; before both are known, against the room noise.
    const energy = calibrated
      ? (this.fast - this.quiet) / (this.loud - this.quiet)
      : (this.fast - this.noiseFloor) / Math.max(30, this.loud - this.noiseFloor)
    const diff = this.fast - this.slow
    const recent = this.onsets.filter((o) => o.time > this.time - 4).length / 4
    return {
      active: !this.silent,
      levelDb: Math.round(this.fast * 10) / 10,
      energy: Math.round(Math.max(0, Math.min(1, energy)) * 100) / 100,
      energyLevel: this.silent ? 1 : Math.max(1, Math.min(5, Math.ceil(Math.max(0.01, energy) * 5))),
      calibrated,
      trend: diff > 2 ? 1 : diff < -2.5 ? -1 : 0,
      tempo: this.silent ? null : this.tempo,
      lastOnset: this.lastOnsetTime >= 0 ? this.lastOnsetTime : null,
      onsetsPerSecond: Math.round(recent * 10) / 10
    }
  }

  reset(): void {
    Object.assign(this, new ListeningAnalyzer(), { prior: this.prior })
  }
}
