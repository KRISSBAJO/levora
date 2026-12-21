import { describe, expect, it } from 'vitest'
import { builtInGrooves } from '@shared/builtinGrooves'
import { beatsInBar, stepsPerBar, type Groove } from '@shared/groove'
import { generateFill, makeVariation, recommendGrooves, suggestTransition } from '@shared/ai/assist'
import { AdaptiveDirector, OVERRIDE_MS, type StageView } from '@shared/ai/director'
import { ListeningAnalyzer, type ListenSnapshot } from '@shared/ai/listen'
import { DEFAULT_AI, sanitizeAi, type AiSettings } from '@shared/ai/settings'
import { estimateTempo, foldTempo, onsetsFromSamples, type Onset } from '@shared/ai/tempo'
import { matchCue, VOICE_CUES } from '@shared/ai/voice'

const GROOVES = builtInGrooves()
const worship44 = GROOVES.find((g) => g.timeSignature === '4/4' && g.feel === 'worship')!

/** A plucked note every eighth, louder on the beat, as a mono recording. */
function recording(bpm: number, seconds = 12, sr = 22050): Float32Array {
  const x = new Float32Array(sr * seconds)
  const beat = 60 / bpm
  let seed = 7
  const r = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let t = 0; t < seconds; t += beat / 2) {
    const amp = Math.abs((t / beat) % 1) < 0.01 ? 0.8 : 0.35
    const s0 = Math.floor(t * sr)
    for (let i = 0; i < 2000 && s0 + i < x.length; i++) x[s0 + i] += amp * Math.exp(-i / 300) * Math.sin(i * 0.3 + r())
  }
  for (let i = 0; i < x.length; i++) x[i] += 0.01 * r()
  return x
}

describe('AI settings', () => {
  it('starts off and keeps values in range', () => {
    expect(DEFAULT_AI.mode).toBe('off')
    expect(sanitizeAi({ mode: 'takeover', threshold: 0.1, maxTempoDrift: 90, inputChannel: 'center' })).toMatchObject({
      mode: 'off',
      threshold: 0.5,
      maxTempoDrift: 20,
      inputChannel: 'mix'
    })
  })
})

describe('Level 1: musical assistance', () => {
  it('recommends grooves in the right meter, close in feel and tempo', () => {
    const recs = recommendGrooves(GROOVES, { bpm: 128, timeSignature: '4/4', feel: 'praise' }, 5)
    expect(recs).toHaveLength(5)
    expect(recs.every((r) => r.groove.timeSignature === '4/4')).toBe(true)
    expect(recs[0].groove.feel).toBe('praise')
    expect(Math.abs(recs[0].groove.bpm - 128) / 128).toBeLessThan(0.15)
    expect(recs[0].reasons.join(' ')).toMatch(/Praise feel/)
    // Never a groove in another meter, however good otherwise.
    expect(recommendGrooves(GROOVES, { bpm: 72, timeSignature: '6/8', feel: 'worship' }).every((r) => r.groove.timeSignature === '6/8')).toBe(true)
    const genre = recommendGrooves(GROOVES, { bpm: 120, timeSignature: '4/4', feel: 'praise', genre: 'nigerian' }, 1)[0]
    expect(genre.groove.genre).toBe('nigerian')
  })

  it('suggests the fill a drummer would play into the next section', () => {
    expect(suggestTransition({ name: 'Verse' }, { name: 'Chorus' }, 2)?.event).toBe('fill')
    expect(suggestTransition({ name: 'Chorus' }, { name: 'Bridge' }, 3)?.event).toBe('fillLong')
    expect(suggestTransition({ name: 'Chorus', intensity: 4 }, { name: 'Verse', intensity: 1 }, 4)?.event).toBe('break')
    expect(suggestTransition({ name: 'Chorus' }, { name: 'Chorus' }, 3)).toBeNull()
    expect(suggestTransition({ name: 'Outro' }, null, 3)).toBeNull()
  })

  it('varies a pattern but keeps the backbone, and repeats with the same seed', () => {
    const per = stepsPerBar(worship44)
    const spb = worship44.stepsPerBeat
    for (const kind of ['ghosts', 'kick', 'hats'] as const) {
      const v = makeVariation(worship44, 'mainA', kind, 0.9, 3)
      expect(makeVariation(worship44, 'mainA', kind, 0.9, 3)).toEqual(v)
      const kick = v.tracks.find((t) => t.instrument === 'kick')!
      for (let b = 0; b < v.bars; b++) expect(kick.steps[b * per]).toBeGreaterThan(0) // kick on one
      const snare = (p: Groove['parts']['mainA']): number[] => p!.tracks.find((t) => t.instrument === 'snare')?.steps ?? []
      // Backbeat notes are never removed.
      snare(worship44.parts.mainA).forEach((x, i) => {
        if (x >= 0.5 && i % spb === 0) expect(snare(v)[i]).toBeGreaterThan(0)
      })
    }
    const ghosts = makeVariation(worship44, 'mainA', 'ghosts', 1, 1)
    const added = ghosts.tracks.find((t) => t.instrument === 'snare')!.steps.filter((x, i) => x > 0 && !worship44.parts.mainA!.tracks.find((t) => t.instrument === 'snare')?.steps[i])
    expect(added.length).toBeGreaterThan(0)
    expect(Math.max(...added)).toBeLessThan(0.4) // ghost notes are soft
  })

  it('writes fills that go down the toms and push into one', () => {
    const per = stepsPerBar(worship44)
    const short = generateFill(worship44, 'short', 0.5, 1)
    const long = generateFill(worship44, 'long', 0.9, 1)
    const firstHit = (p: typeof short, id: string): number => p.tracks.find((t) => t.instrument === id)?.steps.findIndex((x) => x > 0) ?? -1
    expect(firstHit(short, 'tomFloor')).toBeGreaterThan(firstHit(short, 'tomHigh'))
    expect(short.tracks.find((t) => t.instrument === 'kick')!.steps[per - worship44.stepsPerBeat]).toBeGreaterThan(0)
    const toms = (p: typeof short): number => p.tracks.filter((t) => t.instrument.startsWith('tom')).reduce((n, t) => n + t.steps.filter((x) => x > 0).length, 0)
    expect(toms(long)).toBeGreaterThan(toms(short))
    // The groove keeps going in the first half of a short fill.
    expect(short.tracks.some((t) => t.instrument === 'hatClosed' && t.steps.slice(0, per / 2).some((x) => x > 0))).toBe(true)
    expect(beatsInBar(worship44.timeSignature) * worship44.stepsPerBeat).toBe(per)
    // Every fill note sounds at every intensity.
    for (const t of short.tracks) {
      const fillNotes = t.steps.some((x, i) => x > 0 && i >= per / 2)
      if (fillNotes) expect([t.minIntensity, t.maxIntensity]).toEqual([1, 5])
    }
  })

  it('estimates the tempo of a recording', () => {
    for (const bpm of [72, 96, 120]) {
      const est = estimateTempo(onsetsFromSamples(recording(bpm), 22050))!
      expect(Math.abs(est.bpm - bpm)).toBeLessThan(1)
      expect(est.confidence).toBeGreaterThan(0.6)
    }
    // Fast songs can read at half or 2/3 speed; with the stage tempo as a hint it is right.
    expect(Math.abs(estimateTempo(onsetsFromSamples(recording(140), 22050), { prior: 135 })!.bpm - 140)).toBeLessThan(1)
    expect(foldTempo(70, 138)).toBe(140)
    expect(foldTempo(141, 72)).toBe(70.5)
  })

  it('is unsure when there is no steady beat', () => {
    let seed = 3
    const r = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    const onsets: Onset[] = []
    for (let t = 0; t < 12; ) onsets.push({ time: (t += 0.1 + r() * 0.5), strength: 0.3 + r() })
    expect(estimateTempo(onsets)!.confidence).toBeLessThan(0.4)
    expect(estimateTempo(onsets.slice(0, 3))).toBeNull()
  })
})

describe('Level 2: live listening', () => {
  /** A soft piano at 98 BPM, then loud, then silence, then soft again. */
  function play(a: ListeningAnalyzer, from: number, to: number, gain: number): string[] {
    const events: string[] = []
    const beat = 60 / 98
    for (let t = from; t < to; t += 0.02) {
      const env = Math.exp(-((t % beat) / beat) * beat * 8)
      for (const e of a.process({ time: t, rms: gain ? gain * (0.2 + env) : 0.0003 })) events.push(e.change)
    }
    return events
  }

  it('tracks tempo, energy and section changes', () => {
    const a = new ListeningAnalyzer()
    a.prior = 100
    expect(play(a, 0, 10, 0.05)).toEqual([]) // starting is not a "rise"
    const soft = a.snapshot()
    expect(Math.abs(soft.tempo!.bpm - 98)).toBeLessThan(1)
    expect(soft.active).toBe(true)
    expect(play(a, 10, 20, 0.3)).toEqual(['rise']) // one change, one event
    expect(a.snapshot()).toMatchObject({ calibrated: true, energyLevel: 5 })
    expect(play(a, 20, 23, 0)).toContain('silence')
    expect(a.snapshot().active).toBe(false)
    expect(play(a, 23, 35, 0.05)).toEqual(['resume'])
    expect(a.snapshot().energyLevel).toBeLessThanOrEqual(2) // soft again, against the loud part
  })
})

describe('Level 3: worship-leader cues', () => {
  it('understands every cue from the roadmap', () => {
    const expected: Record<string, string> = {
      'One more time': 'repeat',
      'Take it higher': 'build',
      'Bring it down': 'bring-down',
      'Everybody clap': 'feel',
      "Let's worship": 'feel',
      'Hold it': 'event',
      "Let's finish": 'event'
    }
    for (const c of VOICE_CUES) {
      const m = matchCue(c.example)!
      expect(m.cue.id).toBe(c.id)
      expect(m.cue.action.kind).toBe(expected[c.example])
    }
    expect(matchCue('Everybody clap')!.cue.action).toEqual({ kind: 'feel', feel: 'praise' })
    expect(matchCue("Let's finish")!.cue.action).toEqual({ kind: 'event', event: 'ending' })
  })

  it('finds a cue inside a sentence and forgives small mishearings', () => {
    expect(matchCue('Come on church, take it higher!')!.cue.id).toBe('higher')
    expect(matchCue('take it hire')!.cue.id).toBe('higher')
    expect(matchCue('let us worship the lord')!.cue.id).toBe('worship')
  })

  it('ignores ordinary talk, and lowers confidence with the recognizer', () => {
    expect(matchCue('good morning church, please be seated')).toBeNull()
    expect(matchCue('')).toBeNull()
    expect(matchCue('take it higher', 0.5)!.confidence).toBeLessThan(matchCue('take it higher', 1)!.confidence)
  })

  it('never stops the music by voice', () => {
    for (const c of VOICE_CUES) expect(['stop', 'panic']).not.toContain(c.action.kind)
    expect(matchCue('stop stop stop')).toBeNull()
  })
})

describe('Level 4: adaptive performance', () => {
  const settings = (patch: Partial<AiSettings> = {}): AiSettings => ({ ...DEFAULT_AI, mode: 'auto', ...patch })
  const stage = (patch: Partial<StageView> = {}): StageView => ({
    transport: 'playing',
    bpm: 72,
    bar: 5,
    feel: 'worship',
    intensity: 2,
    targetIntensity: 2,
    queuedEvent: null,
    repeat: false,
    locked: false,
    sectionIndex: 1,
    barInSection: 2,
    sections: [
      { name: 'Intro', bars: 4 },
      { name: 'Verse', bars: 8 },
      { name: 'Chorus', bars: 8 }
    ],
    ...patch
  })
  const heard = (patch: Partial<ListenSnapshot> = {}): ListenSnapshot => ({
    active: true,
    levelDb: -30,
    energy: 0.4,
    energyLevel: 2,
    calibrated: true,
    trend: 0,
    tempo: { bpm: 72, confidence: 0.9 },
    lastOnset: 1,
    onsetsPerSecond: 2,
    ...patch
  })
  const clock = (): { now: () => number; t: number } => {
    const c = { t: 1000, now: () => c.t }
    return c
  }

  it('does nothing when off', () => {
    const d = new AdaptiveDirector(settings({ mode: 'off' }))
    expect(d.onVoice(matchCue('take it higher')!)).toEqual([])
    expect(d.onBar(stage(), heard({ tempo: { bpm: 76, confidence: 1 } }))).toEqual([])
    expect(d.getSnapshot().suggestions).toEqual([])
  })

  it('acts when sure in Auto, and only suggests when not', () => {
    const d = new AdaptiveDirector(settings({ threshold: 0.8 }))
    expect(d.onVoice(matchCue('take it higher')!)).toEqual([{ kind: 'build' }])
    expect(d.onVoice(matchCue('lets worship', 0.6)!)).toEqual([])
    expect(d.getSnapshot().suggestions.map((s) => s.label)).toEqual(['Worship feel'])
    expect(d.getSnapshot().log.some((l) => l.kind === 'auto')).toBe(true)
  })

  it('only suggests in Suggest mode; accepting returns the change', () => {
    const d = new AdaptiveDirector(settings({ mode: 'suggest' }))
    expect(d.onVoice(matchCue("let's finish")!)).toEqual([])
    const s = d.getSnapshot().suggestions[0]
    expect(s.label).toBe('Ending')
    expect(d.accept(s.id)).toEqual({ kind: 'event', event: 'ending' })
    expect(d.getSnapshot().suggestions).toEqual([])
  })

  it('stays out of what the operator just did (manual override)', () => {
    const c = clock()
    const d = new AdaptiveDirector(settings(), c.now)
    d.noteOperator('bring-down')
    expect(d.onVoice(matchCue('take it higher')!)).toEqual([])
    expect(d.getSnapshot().suggestions).toEqual([]) // not even suggested
    expect(d.onVoice(matchCue('everybody clap')!)).toEqual([{ kind: 'feel', feel: 'praise' }]) // other changes still work
    c.t += OVERRIDE_MS + 1
    expect(d.onVoice(matchCue('take it higher')!)).toEqual([{ kind: 'build' }])
  })

  it('goes quiet after Stop or Panic until the operator plays again', () => {
    const d = new AdaptiveDirector(settings())
    d.noteOperator('panic')
    expect(d.getSnapshot().dormant).toBe(true)
    expect(d.onVoice(matchCue('take it higher')!)).toEqual([])
    expect(d.onBar(stage(), heard({ tempo: { bpm: 76, confidence: 1 } }))).toEqual([])
    d.noteOperator('play')
    expect(d.onVoice(matchCue('take it higher')!)).toEqual([{ kind: 'build' }])
  })

  it('follows the band tempo gently, and never past the allowed drift', () => {
    const d = new AdaptiveDirector(settings({ maxTempoDrift: 8 }))
    expect(d.onBar(stage({ bar: 5 }), heard({ tempo: { bpm: 76, confidence: 0.9 } }))).toEqual([{ kind: 'tempo', bpm: 74 }])
    expect(d.onBar(stage({ bar: 6, bpm: 74 }), heard({ tempo: { bpm: 76, confidence: 0.9 } }))).toEqual([{ kind: 'tempo', bpm: 76 }])
    // 90 is 25 % from where the song started: ignored.
    expect(d.onBar(stage({ bar: 7, bpm: 76 }), heard({ tempo: { bpm: 90, confidence: 1 } }))).toEqual([])
    // A tempo heard at double speed is folded back, not followed to 144.
    expect(d.onBar(stage({ bar: 8, bpm: 76 }), heard({ tempo: { bpm: 152, confidence: 1 } }))).toEqual([])
    // An unsure tempo is only suggested.
    const s = new AdaptiveDirector(settings({ threshold: 0.95 }))
    expect(s.onBar(stage(), heard({ tempo: { bpm: 75, confidence: 0.7 } }))).toEqual([])
    expect(s.getSnapshot().suggestions[0].action).toEqual({ kind: 'tempo', bpm: 75 })
  })

  it('reacts to the band getting louder or stopping, but never stops the drums', () => {
    const d = new AdaptiveDirector(settings({ threshold: 0.6 }))
    expect(d.onListen({ time: 1, change: 'rise', amount: 8 }, stage(), heard())).toEqual([{ kind: 'build' }])
    const quiet = d.onListen({ time: 2, change: 'silence', amount: 0 }, stage(), heard({ active: false }))
    expect(quiet).toEqual([{ kind: 'event', event: 'break' }])
    for (const a of [...quiet]) expect(['stop', 'panic']).not.toContain(a.kind)
    // Nothing while locked or stopped.
    expect(d.onListen({ time: 9, change: 'drop', amount: -8 }, stage({ locked: true }), heard())).toEqual([])
    expect(d.onListen({ time: 9, change: 'drop', amount: -8 }, stage({ transport: 'stopped' }), heard())).toEqual([])
  })

  it('suggests a fill before a new section the arrangement left without one', () => {
    const d = new AdaptiveDirector(settings({ mode: 'suggest' }))
    d.onBar(stage({ barInSection: 7, bar: 12 }), null)
    expect(d.getSnapshot().suggestions[0]).toMatchObject({ label: 'Fill', source: 'arrangement' })
    // Too late once the last bar has started: it goes.
    d.onBar(stage({ barInSection: 8, bar: 13 }), null)
    expect(d.getSnapshot().suggestions).toEqual([])
  })

  it('starts afresh each time the music starts (bar numbers repeat)', () => {
    const d = new AdaptiveDirector(settings({ mode: 'suggest' }))
    d.onBar(stage({ barInSection: 7, bar: 12 }), null)
    d.dismiss(d.getSnapshot().suggestions[0].id)
    d.noteOperator('stop')
    d.noteOperator('play')
    d.onBar(stage({ barInSection: 7, bar: 12 }), null)
    expect(d.getSnapshot().suggestions[0]).toMatchObject({ label: 'Fill' })
    // A song that ends by itself resets too.
    d.dismiss(d.getSnapshot().suggestions[0].id)
    d.onBar(stage({ transport: 'stopped' }), null)
    d.onBar(stage({ barInSection: 7, bar: 12 }), null)
    expect(d.getSnapshot().suggestions).toHaveLength(1)
  })

  it('"one more time" holds the section for exactly one more pass', () => {
    const d = new AdaptiveDirector(settings())
    expect(d.onVoice(matchCue('one more time')!)).toEqual([{ kind: 'repeat' }])
    expect(d.onBar(stage({ bar: 6, barInSection: 3, repeat: true }), null)).toEqual([])
    expect(d.onBar(stage({ bar: 11, barInSection: 8, repeat: true }), null)).toEqual([])
    // The section starts again: let it move on after this pass.
    expect(d.onBar(stage({ bar: 12, barInSection: 1, repeat: true }), null)).toEqual([{ kind: 'release-repeat' }])
  })
})
