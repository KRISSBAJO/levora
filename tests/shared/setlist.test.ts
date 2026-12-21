import { describe, expect, it } from 'vitest'
import {
  builtInTemplates,
  createSetlist,
  createSong,
  formatDuration,
  newSection,
  packSetlist,
  sanitizeSetlist,
  sanitizeSong,
  setlistFromTemplate,
  songBars,
  songItem,
  songSeconds,
  spontaneousItem,
  templateFromSetlist,
  unpackSetlist
} from '@shared/setlist'

describe('songs', () => {
  it('a new song has a full arrangement that ends with an ending', () => {
    const s = createSong('a')
    expect(s.sections.map((x) => x.name)).toEqual(['Intro', 'Verse', 'Chorus', 'Verse', 'Chorus', 'Bridge', 'Chorus', 'Outro'])
    expect(s.end).toBe('ending')
    expect(sanitizeSong(s)).toEqual(s)
  })

  it('counts bars and time with repeats, and a held section once', () => {
    const s = { ...createSong('a'), bpm: 60, sections: [{ ...newSection('Verse', 8), repeats: 3 }, { ...newSection('Vamp', 4), hold: true, repeats: 5 }] }
    expect(songBars(s)).toBe(28)
    expect(songSeconds(s)).toBe(112) // 28 bars of 4 beats at 60 BPM
    expect(songSeconds({ ...s, timeSignature: '6/8' }, 60)).toBe(56) // 6 eighths a bar, dotted quarter = 60
    expect(formatDuration(112)).toBe('1:52')
  })

  it('repairs untrusted songs', () => {
    expect(() => sanitizeSong({})).toThrow()
    const s = sanitizeSong({ id: 'x', bpm: 'fast', timeSignature: '7/8', sections: [], grooves: 5, end: 'fade' })
    expect(s).toMatchObject({ title: 'Untitled song', bpm: 72, timeSignature: '4/4', end: 'ending', grooves: { worship: '', praise: '' } })
    expect(s.sections).toHaveLength(1)
    expect(sanitizeSong({ id: 'x', sections: [{ intensity: 9, feel: 'rock', transition: 'explode' }] }).sections[0]).toMatchObject({
      intensity: 5,
      feel: null,
      transition: 'none'
    })
  })
})

describe('services and templates', () => {
  it('a template becomes a service of placeholders, spontaneous worship included', () => {
    const t = builtInTemplates().find((x) => x.name === 'Sunday service')!
    const s = setlistFromTemplate(t, 'id', 'Sunday', '2026-12-27')
    expect(s.items.map((i) => i.label)).toEqual(t.slots.map((x) => x.label))
    expect(s.items.every((i) => i.songId === '')).toBe(true)
    expect(s.items.find((i) => i.kind === 'spontaneous')).toMatchObject({ bpm: 66, feel: 'worship' })
  })

  it('a service becomes a template of its slots', () => {
    const song = { ...createSong('s1', 'Victory'), feel: 'praise' as const }
    const s = { ...createSetlist('x', 'Sunday'), items: [songItem('s1'), spontaneousItem('Prayer', 'worship', 60)] }
    const t = templateFromSetlist(s, [song], 't', 'Ours')
    expect(t.slots).toEqual([
      { kind: 'song', label: 'Praise', feel: 'praise', timeSignature: '4/4', bpm: null },
      { kind: 'spontaneous', label: 'Prayer', feel: 'worship', timeSignature: '4/4', bpm: 60 }
    ])
  })

  it('keeps only real dates', () => {
    expect(sanitizeSetlist({ id: 'x', date: '2026-12-27' }).date).toBe('2026-12-27')
    expect(sanitizeSetlist({ id: 'x', date: 'next Sunday' }).date).toBe('')
  })
})

describe('setlist files', () => {
  it('round-trips a service with its songs under new ids', () => {
    const a = createSong('a', 'Imela')
    const b = createSong('b', 'Way Maker')
    const unused = createSong('c', 'Not in this service')
    const s = { ...createSetlist('s', 'Sunday', '2026-12-27'), items: [songItem('b'), spontaneousItem(), songItem('a'), songItem('')] }
    let n = 0
    const out = unpackSetlist(packSetlist(s, [a, b, unused]), () => `new-${++n}`)
    expect(out.songs.map((x) => x.title)).toEqual(['Imela', 'Way Maker'])
    expect(out.songs.map((x) => x.id)).toEqual(['new-1', 'new-2'])
    expect(out.setlist.id).toBe('new-3')
    expect(out.setlist.items.map((i) => i.songId)).toEqual(['new-2', '', 'new-1', ''])
    expect(out.setlist).toMatchObject({ name: 'Sunday', date: '2026-12-27' })
  })

  it('explains files it cannot read', () => {
    expect(() => unpackSetlist('not json', () => 'x')).toThrow(/not a Levora setlist/)
    expect(() => unpackSetlist('{"format":"levora-kit"}', () => 'x')).toThrow(/not a Levora setlist/)
    expect(() => unpackSetlist('{"format":"levora-setlist","version":2}', () => 'x')).toThrow(/newer version/)
  })
})
