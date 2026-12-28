import { describe, expect, it } from 'vitest'
import { createSong, newSection, songItem, spontaneousItem, createSetlist, type Song } from '@shared/setlist'
import { describeNext, initialLiveState, liveReducer, type LiveAction, type LiveState } from '../../src/renderer/src/live/stageLogic'
import { setlistSlots, songSections, songToStage } from '../../src/renderer/src/live/songStage'

const song = (patch: Partial<Song> = {}): Song => ({
  ...createSong('s', 'Test Song'),
  bpm: 90,
  feel: 'worship',
  intensity: 2,
  sections: [
    { ...newSection('Verse', 2), transition: 'fill' },
    { ...newSection('Chorus', 2), repeats: 2, feel: 'praise', intensity: 4, transition: 'fillLong' },
    newSection('Outro', 1)
  ],
  ...patch
})

const run = (s: LiveState, ...actions: LiveAction[]): LiveState => actions.reduce(liveReducer, s)
const ticks = (s: LiveState, n: number): LiveState => Array.from({ length: n }).reduce<LiveState>((x) => liveReducer(x, { type: 'tick' }), s)
/** Ticks to the next downbeat. */
const nextBar = (s: LiveState): LiveState => ticks(s, 4 - s.beat + 1)
const loaded = (sg = song()): LiveState => run(initialLiveState({ bpm: 72, timeSignature: '4/4' }), { type: 'load-song', song: songToStage(sg) })

describe('song arrangement on stage', () => {
  it('queues a chorus until beat one, including its feel, level and first bar', () => {
    const playing = ticks(run(loaded(), { type:'play' }, { type:'repeat' }), 2)
    const cue = run(playing, { type:'jump-section', index:1 })
    expect(describeNext(cue)).toContain('Chorus')
    expect(ticks(cue,1)).toMatchObject({ sectionIndex:0, beat:4, feel:'worship' })
    expect(nextBar(cue)).toMatchObject({ sectionIndex:1, barInSection:1, beat:1, repeat:false,
      intensity:4, feel:'praise', nextSection:null })
    expect(run(cue,{ type:'jump-section', index:1 }).nextSection).toBeNull()
    for (const type of ['stop','panic'] as const) {
      expect(run(cue,{type})).toMatchObject({ transport:'stopped', nextSection:null, sectionIndex:0 })
    }
  })

  it('keeps a rehearsal cue through Play and Count In', () => {
    const ready = run(loaded(), {type:'jump-section',index:1})
    const direct = run(ready,{type:'play'})
    expect(direct).toMatchObject({sectionIndex:1, feel:'praise', intensity:4})
    expect(ticks(run(ready,{type:'count-in'}),4)).toEqual(direct)
    expect(run(ready,{type:'build'},{type:'play'}).intensity).toBe(5)
  })
  it('expands repeats; only the last copy carries the transition', () => {
    expect(songSections(song())).toEqual([
      { name: 'Verse', bars: 2, transition: 'fill' },
      { name: 'Chorus 1/2', bars: 2, feel: 'praise', intensity: 4 },
      { name: 'Chorus 2/2', bars: 2, transition: 'fillLong' },
      { name: 'Outro', bars: 1 }
    ])
  })

  it('loads a song only while stopped, with its tempo, meter, feel and intensity', () => {
    const s = loaded(song({ timeSignature: '3/4' }))
    expect(s).toMatchObject({ songTitle: 'Test Song', bpm: 90, timeSignature: '3/4', feel: 'worship', intensity: 2, autoEnding: true })
    const playing = run(s, { type: 'play' })
    expect(run(playing, { type: 'load-song', song: songToStage(song({ title: 'Other' })) }).songTitle).toBe('Test Song')
  })

  it('plays saved transitions in the last bar and applies each section', () => {
    let s = run(loaded(), { type: 'play' }) // Verse bar 1
    expect(s.activeEvent).toBeNull()
    s = nextBar(s) // Verse bar 2 (last): saved fill
    expect(s).toMatchObject({ sectionIndex: 0, barInSection: 2, activeEvent: 'fill' })
    s = nextBar(s) // Chorus 1/2: praise at intensity 4
    expect(s).toMatchObject({ sectionIndex: 1, feel: 'praise', intensity: 4, activeEvent: null })
    s = nextBar(s) // Chorus 1/2 bar 2: no transition between copies
    expect(s.activeEvent).toBeNull()
    s = nextBar(nextBar(s)) // Chorus 2/2 bar 2: long fill
    expect(s).toMatchObject({ sectionIndex: 2, barInSection: 2, activeEvent: 'fillLong' })
  })

  it("the operator's own fill or break wins over the saved transition", () => {
    let s = run(loaded(), { type: 'play' }, { type: 'event', event: 'break' })
    s = nextBar(s)
    expect(s.activeEvent).toBe('break')
  })

  it('ends by itself after the last section, then goes back to the song start', () => {
    let s = run(loaded(), { type: 'play' })
    for (let i = 0; i < 6; i++) s = nextBar(s) // to the Outro
    expect(s.sections[s.sectionIndex].name).toBe('Outro')
    expect(describeNext(s)).toBe('Ending after this bar')
    s = nextBar(s)
    expect(s.activeEvent).toBe('ending')
    s = nextBar(s)
    expect(s).toMatchObject({ transport: 'stopped', sectionIndex: 0, feel: 'worship', intensity: 2 })
  })

  it('a looping song keeps playing its last section', () => {
    let s = run(loaded(song({ end: 'loop' })), { type: 'play' })
    for (let i = 0; i < 12; i++) s = nextBar(s)
    expect(s).toMatchObject({ transport: 'playing', sectionIndex: 3, activeEvent: null })
  })

  it('a held section loops until Repeat is released', () => {
    const vamp = song({ sections: [{ ...newSection('Vamp', 1), hold: true }, newSection('Outro', 1)] })
    let s = run(loaded(vamp), { type: 'play' })
    expect(s.repeat).toBe(true)
    s = nextBar(nextBar(nextBar(s)))
    expect(s.sectionIndex).toBe(0)
    s = nextBar(run(s, { type: 'repeat' }))
    expect(s.sections[s.sectionIndex].name).toBe('Outro')
  })

  it('stop takes a song back to its start; free play is the demo song', () => {
    let s = run(loaded(), { type: 'play' }, { type: 'build' }, { type: 'feel', feel: 'praise' })
    s = run(nextBar(s), { type: 'stop' })
    expect(s).toMatchObject({ feel: 'worship', intensity: 2, targetIntensity: 2 })
    s = run(s, { type: 'load-song', song: null })
    expect(s).toMatchObject({ songTitle: '', autoEnding: false })
    expect(s.sections[0].name).toBe('Intro')
  })
})

describe('service slots', () => {
  it('turns a service into stage songs, spontaneous worship and empty slots', () => {
    const a = song()
    const list = {
      ...createSetlist('x', 'Sunday'),
      items: [{ ...songItem('s'), bpm: 100 }, spontaneousItem('Prayer', 'worship', 60, '6/8'), songItem('', 'Offering'), songItem('missing')]
    }
    const slots = setlistSlots(list, [a])
    expect(slots.map((x) => x.label)).toEqual(['Test Song', 'Prayer', 'Offering', 'Empty slot'])
    expect(slots[0].song).toMatchObject({ bpm: 100, title: 'Test Song' })
    expect(slots[1].song).toMatchObject({ timeSignature: '6/8', bpm: 60, autoEnding: false, sections: [{ name: 'Spontaneous', hold: true }] })
    expect(slots[2].song).toBeNull()
  })
})
