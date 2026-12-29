import { describe, expect, it } from 'vitest'
import { KEY, ORGAN, SYNTH, insideAt, isBlack, layFlat, moveTo, organTabs, overWhites, placeOf, rangeFor, rectOf, synthSpots, stringX, toScreen, viewFor, whitesIn } from '../../src/renderer/src/keys/pianoView'

/** Where a CSS matrix3d puts a point of a flat box. */
function through(css: string, x: number, y: number): { x: number; y: number } {
  const m = css.slice(9, -1).split(',').map(Number)
  const w = m[3] * x + m[7] * y + m[15]
  return { x: (m[0] * x + m[4] * y + m[12]) / w, y: (m[1] * x + m[5] * y + m[13]) / w }
}

describe('the piano in 3D', () => {
  it('shows a whole piano when there is room, and always starts and ends on a white key', () => {
    expect(rangeFor(1620)).toEqual({ first: 21, last: 108 })
    expect(whitesIn(rangeFor(1620))).toBe(52)
    for (const w of [300, 700, 1000, 1300, 1620]) {
      const r = rangeFor(w)
      expect(isBlack(r.first) || isBlack(r.last)).toBe(false)
      expect(r.first <= 60 && r.last >= 72).toBe(true)
    }
    expect(placeOf(60, 48)).toBe(7)
    expect(placeOf(61, 48)).toBe(8)
  })

  it('moves along to a note that is not among the keys', () => {
    const r = { first: 48, last: 84 }
    expect(moveTo(r, 60)).toBe(r)
    expect(moveTo(r, 96)).toEqual({ first: 60, last: 96 })
    expect(moveTo(r, 21)).toEqual({ first: 21, last: 57 })
    expect(moveTo(r, 108)).toEqual({ first: 72, last: 108 })
    for (let m = 21; m <= 108; m++) {
      const to = moveTo(r, m)
      expect(m >= to.first && m <= to.last && !isBlack(to.first) && !isBlack(to.last)).toBe(true)
    }
  })

  it.each([[1120, 565], [1620, 675], [560, 565]])('keeps every tab, knob and button in the picture and apart at %i by %i', (w, h) => {
    const whites = whitesIn(rangeFor(w)), v = viewFor(w, h, whites), mid = whites / 2
    const { dials, buttons } = synthSpots(whites)
    for (const row of [
      organTabs(whites).map((t) => rectOf(v, w, h, ORGAN, mid, t.x, 0.6, t.z, t.wide * 0.9, t.deep)),
      buttons.map((b) => rectOf(v, w, h, SYNTH, mid, b.x, 0.7, b.z, b.wide * 0.9, 1.1)),
      dials.slice(0, 2).concat(dials.slice(4, 6)).map((d) => rectOf(v, w, h, SYNTH, mid, d.x, 1, d.z, d.r * 2, d.r * 2))
    ]) row.forEach((r, i) => {
      expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h).toBe(true)
      if (i) expect(r.x).toBeGreaterThan(row[i - 1].x + row[i - 1].w - 2)
    })
  })

  it('finds the string, damper or pin under a finger', () => {
    const range = rangeFor(1620), whites = whitesIn(range), v = viewFor(1620, 675, whites)
    const at = (midi: number, y: number, z: number) => { const p = toScreen(v, 1620, 675, stringX(midi, range, whites), y, z); return insideAt(v, 1620, 675, p.x, p.y, range, whites) }
    for (const midi of [21, 40, 60, 61, 108]) {
      expect(at(midi, 0.5, -22)).toEqual({ part: 'strings', midi })
      expect(at(midi, 0.9, -19)?.part).toBe('dampers')
      expect(at(midi, -0.2, -11.5)?.part).toBe('pins')
    }
    expect(at(60, 0, -4)).toBeNull()
  })

  it.each([[1120, 565], [1620, 675], [560, 565], [330, 330]])('lays the touchable keys over the drawn ones at %i by %i', (w, h) => {
    const whites = whitesIn(rangeFor(w)), v = viewFor(w, h, whites)
    const tall = (w / whites) * KEY.long
    const css = layFlat(v, w, h, whites, w, tall)
    for (const along of [0, 3, whites / 2, whites]) for (const deep of [0, 0.4, 1]) {
      const page = through(css, (along / whites) * w, deep * tall), drawn = toScreen(v, w, h, along, 0, -KEY.long + deep * KEY.long)
      expect(Math.abs(page.x - drawn.x)).toBeLessThan(0.5)
      expect(Math.abs(page.y - drawn.y)).toBeLessThan(0.5)
      // And all of it is in the picture.
      expect(drawn.x >= 0 && drawn.x <= w && drawn.y >= 0 && drawn.y <= h).toBe(true)
    }
    // A black key stands higher, so its box is moved to where its top is seen.
    for (const middle of [1, whites - 2]) {
      const o = overWhites(v, middle)
      const page = through(css, (o.left / whites) * w, ((o.top + o.long) / KEY.long) * tall)
      const drawn = toScreen(v, w, h, middle - KEY.blackWide / 2, KEY.blackHigh, -KEY.long + KEY.black)
      expect(Math.abs(page.x - drawn.x)).toBeLessThan(0.5)
      expect(Math.abs(page.y - drawn.y)).toBeLessThan(0.5)
    }
  })
})
