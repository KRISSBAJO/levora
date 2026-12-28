import { describe, expect, it } from 'vitest'
import {
  beatMs,
  describeNext,
  initialLiveState,
  liveReducer,
  type LiveAction,
  type LiveState
} from '../../src/renderer/src/live/stageLogic'

const start = (): LiveState => initialLiveState({ bpm: 72, timeSignature: '4/4' })
const run = (s: LiveState, ...actions: LiveAction[]): LiveState => actions.reduce(liveReducer, s)
const ticks = (s: LiveState, n: number): LiveState => run(s, ...Array.from({ length: n }, () => ({ type: 'tick' }) as const))

describe('live stage transport', () => {
  it('keeps the restored song meter when free-play settings arrive later', () => {
    const song = { title: 'Silent Night', bpm: 76, timeSignature: '3/4' as const,
      feel: 'worship' as const, intensity: 1, sections: [{ name: 'Verse', bars: 24 }], autoEnding: false }
    const meter = { type: 'set-time-signature', timeSignature: '4/4' } as const
    const restored = run(start(), { type: 'load-song', song }, meter)
    expect(restored.timeSignature).toBe('3/4')
    expect(run(restored, { type: 'load-song', song: null }, meter).timeSignature).toBe('4/4')
  })

  it('plays and counts bars and beats', () => {
    const s = ticks(run(start(), { type: 'play' }), 5)
    expect(s.transport).toBe('playing')
    expect([s.bar, s.beat]).toEqual([2, 2])
  })

  it('counts in for the chosen number of bars, then plays from bar 1', () => {
    let s = run(start(), { type: 'set-count-in-bars', bars: 2 }, { type: 'count-in' })
    expect(s.countInLeft).toBe(8)
    s = ticks(s, 7)
    expect(s.transport).toBe('count-in')
    s = ticks(s, 1)
    expect(s.transport).toBe('playing')
    expect([s.bar, s.beat]).toEqual([1, 1])
  })

  it('stop is immediate and clears anything queued', () => {
    const s = run(start(), { type: 'play' }, { type: 'event', event: 'fill' }, { type: 'stop' })
    expect(s.transport).toBe('stopped')
    expect(s.queuedEvent).toBeNull()
  })
})

describe('changes land on the next downbeat', () => {
  it('switches feel at the next bar, not mid-bar', () => {
    let s = ticks(run(start(), { type: 'play' }), 1)
    s = run(s, { type: 'feel', feel: 'praise' })
    expect(s.feel).toBe('worship')
    expect(s.nextFeel).toBe('praise')
    s = ticks(s, 2) // beats 3, 4
    expect(s.feel).toBe('worship')
    s = ticks(s, 1) // downbeat
    expect(s.feel).toBe('praise')
    expect(s.nextFeel).toBeNull()
  })

  it('plays a fill for exactly one bar', () => {
    let s = run(start(), { type: 'play' }, { type: 'event', event: 'fill' })
    s = ticks(s, 4)
    expect(s.activeEvent).toBe('fill')
    s = ticks(s, 4)
    expect(s.activeEvent).toBeNull()
  })

  it('pressing a queued event again cancels it', () => {
    const s = run(start(), { type: 'play' }, { type: 'event', event: 'break' }, { type: 'event', event: 'break' })
    expect(s.queuedEvent).toBeNull()
  })

  it('ending plays one bar and then stops', () => {
    let s = run(start(), { type: 'play' }, { type: 'event', event: 'ending' })
    s = ticks(s, 4)
    expect(s.activeEvent).toBe('ending')
    expect(s.transport).toBe('playing')
    s = ticks(s, 4)
    expect(s.transport).toBe('stopped')
  })

  it('build raises intensity one step per bar', () => {
    let s = run(start(), { type: 'play' }, { type: 'build' }, { type: 'build' })
    expect([s.intensity, s.targetIntensity]).toEqual([2, 4])
    s = ticks(s, 4)
    expect(s.intensity).toBe(3)
    s = ticks(s, 4)
    expect(s.intensity).toBe(4)
    s = run(s, { type: 'build' }, { type: 'build' }, { type: 'build' })
    expect(s.targetIntensity).toBe(5)
  })
})

describe('sections', () => {
  it('moves to the next section, or holds it with repeat', () => {
    let s = run(start(), { type: 'play' })
    s = ticks(s, 4 * 4) // through the 4-bar intro
    expect(s.sections[s.sectionIndex].name).toBe('Verse')

    s = run(start(), { type: 'play' }, { type: 'repeat' })
    s = ticks(s, 4 * 4)
    expect(s.sectionIndex).toBe(0)
    expect(s.barInSection).toBe(1)
  })
})

describe('safety', () => {
  it('lock blocks performance changes but never stop or panic', () => {
    let s = run(start(), { type: 'play' }, { type: 'lock', locked: true })
    s = run(s, { type: 'feel', feel: 'praise' }, { type: 'event', event: 'fill' }, { type: 'build' })
    expect(s.nextFeel).toBeNull()
    expect(s.queuedEvent).toBeNull()
    expect(s.targetIntensity).toBe(2)
    expect(run(s, { type: 'stop' }).transport).toBe('stopped')
    expect(run(s, { type: 'panic' }).transport).toBe('stopped')
  })

  it('panic cancels everything scheduled', () => {
    const s = run(
      start(),
      { type: 'play' },
      { type: 'event', event: 'fill' },
      { type: 'feel', feel: 'praise' },
      { type: 'build' },
      { type: 'repeat' },
      { type: 'panic' }
    )
    expect(s.transport).toBe('stopped')
    expect(s.queuedEvent).toBeNull()
    expect(s.nextFeel).toBeNull()
    expect(s.repeat).toBe(false)
    expect(s.targetIntensity).toBe(s.intensity)
    expect(ticks(s, 8).transport).toBe('stopped')
  })
})

describe('tempo', () => {
  it('tap tempo averages recent taps', () => {
    const s = run(start(), { type: 'tap', at: 0 }, { type: 'tap', at: 500 }, { type: 'tap', at: 1000 }, { type: 'tap', at: 1500 })
    expect(s.bpm).toBe(120)
  })

  it('ignores taps older than two seconds', () => {
    const s = run(start(), { type: 'tap', at: 0 }, { type: 'tap', at: 5000 })
    expect(s.bpm).toBe(72)
  })

  it('clamps tempo and computes beat length for compound meters', () => {
    expect(run(start(), { type: 'set-bpm', bpm: 1000 }).bpm).toBe(260)
    expect(beatMs({ bpm: 60, timeSignature: '4/4' })).toBe(1000)
    expect(beatMs({ bpm: 60, timeSignature: '6/8' })).toBeCloseTo(333.33, 1)
  })
})

describe('describeNext', () => {
  it('tells the operator what happens next', () => {
    expect(describeNext(start())).toMatch(/Ready/)
    const s = run(start(), { type: 'play' }, { type: 'event', event: 'fill' }, { type: 'feel', feel: 'praise' })
    expect(describeNext(s)).toBe('Next bar: Fill, switch to Praise')
    expect(describeNext(run(start(), { type: 'play' }))).toBe('Verse in 4 bars')
  })
})
