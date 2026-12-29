import { describe, expect, it } from 'vitest'
import { HAND_SOUNDS } from '../../src/shared/band/handKeys'
import { SCENES, bringUpToDate, freshPanel, freshScene, layerLevels, newLayer, readPanel, soundsFor, type HandPanel, type HandScene, touched } from '../../src/shared/band/handPanel'
import { READY } from '../../src/shared/band/handLibrary'
import { parseMidi } from '../../src/shared/hardware'

const scene = (...layers: HandScene['layers']): HandScene => ({ knob: 1, layers: Array.from({ length: 8 }, (_, i) => layers[i] ?? null) })

describe('Keys Studio panel', () => {
  it('has 28 different sounds and four scenes of eight layers', () => {
    expect(new Set(HAND_SOUNDS.map((s) => s.id)).size).toBe(28)
    for (const { id } of SCENES) expect(freshScene(id).layers).toHaveLength(8)
  })

  it('gives each hand its own sounds', () => {
    const s = scene(newLayer('piano'), newLayer('sub', { zone: 'low', octave: -1 }), newLayer('lead', { zone: 'high' }), null)
    expect(soundsFor(s, 60, 59).map((v) => [v.sound, v.midi])).toEqual([['piano', 59], ['sub', 47]])
    expect(soundsFor(s, 60, 60).map((v) => v.sound)).toEqual(['piano', 'lead'])
    // A chord's right hand may reach below the split and is still the right hand.
    expect(soundsFor(s, 60, 55, 'high').map((v) => v.sound)).toEqual(['piano', 'lead'])
  })

  it('a layer that comes in with the knob is silent low and full high; the rest stay put', () => {
    const layers = [newLayer('piano', { level: 0.8 }), newLayer('brass', { level: 0.5, rise: true }), null, null]
    expect(layerLevels({ knob: 0, layers })).toEqual([0.8, 0, 0, 0])
    expect(layerLevels({ knob: 1, layers })).toEqual([0.8, 0.5, 0, 0])
    expect(layerLevels({ knob: 0.5, layers })[1]).toBeCloseTo(0.25)
  })

  it('reads back what it saved', () => {
    const p = freshPanel()
    p.scene = 'finish'
    p.split = 55
    p.scenes.verse = scene(newLayer('kora', { octave: 1, zone: 'high', rise: true }), null, null, null)
    expect(readPanel(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })

  it('survives damaged data', () => {
    for (const bad of [null, 3, 'x', [], { scenes: { verse: { layers: 'no' } } }, { scenes: 5, level: NaN, split: 2, scene: 'nope' }]) expect(readPanel(bad)).toEqual(freshPanel())
    expect(readPanel({ scenes: { verse: { knob: 9, layers: [{ sound: 'nothing' }, { sound: 'pad', level: 7 }] } } }).scenes.verse.layers).toEqual([null, newLayer('pad'), null, null, null, null, null, null])
  })

  it('keeps the sound chosen before there were layers', () => {
    const p = readPanel({ sound: 'epiano', under: 'strings', level: 1.2, tonic: 3, ring: true })
    expect(p.scenes.verse.layers.map((l) => l?.sound)).toEqual(['epiano', 'strings', ...Array(6).fill(undefined)])
    expect([p.level, p.tonic, p.ring]).toEqual([1.2, 3, true])
  })

  it('reads the pitch wheel', () => {
    const bend = (lo: number, hi: number): number => parseMidi([0xe0, lo, hi])!.value
    expect(bend(0, 64)).toBe(0)
    expect(bend(127, 127)).toBe(1)
    expect(bend(0, 0)).toBe(-1)
  })

  it('moves untouched old scenes to the concert grand once, and nothing the player made', () => {
    const old = JSON.parse(JSON.stringify(freshPanel()).replaceAll('"concert"', '"piano"'))
    delete old.made
    old.scenes.prayer.knob = 0.9
    old.scenes.chorus.layers[0].level = 0.33
    old.scenes.finish = JSON.parse(JSON.stringify(READY.find((r) => r.name === 'King of Glory')!.scene).replaceAll('"concert"', '"piano"'))
    old.mine = [{ id: 'a', name: 'Mine', scene: old.scenes.verse }]
    for (const l of old.scenes.verse.layers) if (l) l.space = 0
    old.songs = { Song: { on: true, scene: 'verse', scenes: old.scenes } }
    const read = (saved: unknown): HandPanel => bringUpToDate(readPanel(saved), saved, READY.map((r) => r.scene))
    const now = read(old)
    for (const b of [now, now.songs.Song]) {
      expect(b.scenes.prayer.layers[1]?.sound).toBe('concert')
      expect(b.scenes.prayer.knob).toBe(0.9)
      expect(b.scenes.chorus.layers[0]?.sound).toBe('piano')
      expect(b.scenes.verse).toEqual(freshScene('verse'))
      expect(b.scenes.finish.layers[0]?.sound).toBe('concert')
      expect(b.scenes.finish.name).toBe('King of Glory')
    }
    expect(now.mine[0].scene.layers[0]?.sound).toBe('piano')
    // Choosing the old piano afterwards is kept.
    now.scenes.verse.layers[0] = { ...now.scenes.verse.layers[0]!, sound: 'piano' }
    expect(read(JSON.parse(JSON.stringify(now))).scenes.verse.layers[0]?.sound).toBe('piano')
  })

  it('keeps how the keys respond, and mends what is damaged', () => {
    expect(readPanel({ touch: 'firm', strings: 0, noise: 1 })).toMatchObject({ touch: 'firm', strings: 0, noise: 1 })
    expect(readPanel({ touch: 'x', strings: 7, noise: null })).toMatchObject({ touch: 'medium', strings: 0.5, noise: 0.5 })
    expect(touched(0.5, 'medium')).toBe(0.5)
    expect(touched(0.5, 'light')).toBeGreaterThan(0.6)
    expect(touched(0.5, 'firm')).toBeLessThan(0.4)
    for (const t of ['light', 'medium', 'firm'] as const) expect(touched(1, t)).toBe(1)
  })
})
