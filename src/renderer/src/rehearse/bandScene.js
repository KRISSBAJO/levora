import * as T from '../../../../website/assets/three.js'
import { OUTLINE } from '../guitar/guitarScene.js'
import { SAX } from '../sax/saxScene.js'
import { TRUMPET } from '../sax/trumpetScene.js'
import { workshop } from '../sax/windStage.js'
import { saxView } from '../sax/saxView'
import { PLACES } from './bandView'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const mix = (a, b, t) => a + (b - a) * t
const V = (x, y, z = 0) => new T.Vector3(x, y, z)
/** How tall the picture is at the players' feet, and how far away it is seen from. */
const TALL = 4.1, FAR = 11, EYE = 2.15, MIDDLE = 1.42
const LIGHTS = { organ: 0xff9a4a, keys: 0x5fc8ff, bass: 0xb07bff, guitar: 0xffb648, sax: 0x6fb8ff, trumpet: 0xffd27a, percussion: 0x4fe0b8 }
const BLACK = [1, 3, 6, 8, 10]

/** Joins the parts of a player that never move against each other: hundreds of pieces are drawn as a few. */
function weld(root) {
  const groups = []
  root.traverse((o) => groups.push(o))
  for (const g of groups) {
    const alike = new Map()
    for (const o of g.children) {
      if (!o.isMesh || o.isInstancedMesh || o.children.length || o.userData.moves || Array.isArray(o.material)) continue
      const { position, normal, uv } = o.geometry.attributes
      if (position && normal && uv) alike.set(o.material, [...(alike.get(o.material) ?? []), o])
    }
    for (const [material, parts] of alike) {
      if (parts.length < 2) continue
      const pieces = parts.map((o) => { o.updateMatrix(); return o.geometry.clone().applyMatrix4(o.matrix) })
      const count = pieces.reduce((n, p) => n + p.attributes.position.count, 0), whole = new T.BufferGeometry(), index = []
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const all = new Float32Array(count * size)
        let at = 0
        for (const p of pieces) { all.set(p.attributes[name].array, at); at += p.attributes[name].array.length }
        whole.setAttribute(name, new T.BufferAttribute(all, size))
      }
      let from = 0
      pieces.forEach((p, i) => {
        const n = p.attributes.position.count, flip = parts[i].matrix.determinant() < 0
        const own = p.index ? p.index.array : Array.from({ length: n }, (_, k) => k)
        for (let k = 0; k < own.length; k += 3) index.push(from + own[k], from + own[k + (flip ? 2 : 1)], from + own[k + (flip ? 1 : 2)])
        from += n
      })
      whole.setIndex(index)
      g.remove(...parts)
      g.add(new T.Mesh(whole, material))
    }
  }
}

/** The band round the kit: each one lit while they are in it, and moved by the notes they play. */
export function mountBand(canvas, { calm, ratio, onLost }) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' })
  if (!context) return null
  const renderer = new T.WebGLRenderer({ canvas, context })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.autoClear = false
  renderer.setClearColor(0x070509)
  const shop = workshop(), { texture, hall, live, metal, lacquer, mesh, tube, lathe, bar } = shop
  const scene = new T.Scene(), backdrop = new T.Scene(), ground = new T.Scene(), air = new T.Scene()
  const camera = new T.PerspectiveCamera(2 * Math.atan(TALL / 2 / FAR) * 180 / Math.PI, 1, 2, 60)
  camera.position.set(0, EYE, FAR); camera.lookAt(0, MIDDLE, 0)
  const band = new T.Group()
  scene.add(band)
  const front = new T.DirectionalLight(0xfff0dd, 0.55), rim = new T.DirectionalLight(0x7a9cff, 0.5)
  front.position.set(-3, 5, 8); rim.position.set(4, 5, -6)
  scene.add(front, rim)

  const soft = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#ffffff9c'); g.addColorStop(0.55, '#ffffff2c'); g.addColorStop(1, '#fff0')
    c.fillStyle = g; c.fillRect(0, 0, 128, 128)
  })
  const shaft = texture(64, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#ffffffe0'); g.addColorStop(0.55, '#ffffff50'); g.addColorStop(1, '#fff0')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'destination-in'
    const s = c.createLinearGradient(0, 0, w, 0)
    s.addColorStop(0, '#fff0'); s.addColorStop(0.5, '#fff'); s.addColorStop(1, '#fff0')
    c.fillStyle = s; c.fillRect(0, 0, w, h)
  })
  const ringMap = texture(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 88, 128, 128, 126)
    g.addColorStop(0, '#fff0'); g.addColorStop(0.62, '#ffffffc8'); g.addColorStop(0.8, '#ffffff50'); g.addColorStop(1, '#fff0')
    c.fillStyle = g; c.fillRect(0, 0, 256, 256)
  })
  const light = (map, color, opacity = 0) => new T.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, side: T.DoubleSide })

  /* ---------- materials ---------- */

  const grain = (base, dark, burst) => { const t = texture(1024, 1024, (c, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h)
    c.globalAlpha = 0.16; c.strokeStyle = dark
    for (let i = 0; i < 150; i++) { const y = (i / 150) * h; c.lineWidth = 1 + (i * 7 % 5); c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + 26 * Math.sin(i), w * 0.6, y - 30 * Math.cos(i * 1.7), w, y + 12 * Math.sin(i * 0.6)); c.stroke() }
    c.globalAlpha = 1
    if (burst) { const g = c.createRadialGradient(w * 0.5, h * 0.5, w * 0.1, w * 0.5, h * 0.5, w * 0.5); burst.forEach(([at, color]) => g.addColorStop(at, color)); c.fillStyle = g; c.fillRect(0, 0, w, h) }
  }); t.wrapS = t.wrapT = T.RepeatWrapping; return t }
  const gloss = (extra) => new T.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, ...extra })
  const gold = metal(0xf0b868, 0.2), steel = metal(0xdfe3ec, 0.16), iron = metal(0x25222b, 0.42)
  const pearl = gloss({ color: 0xf4efe6, roughness: 0.22 }), ebony = gloss({ color: 0x0b0a0d, roughness: 0.25 })
  const letters = (w, h, size, color, glow) => { const map = texture(w, h, (c) => { c.fillStyle = color; if (glow) { c.shadowColor = color; c.shadowBlur = 14 } c.font = `750 ${size}px Manrope, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Levora', w / 2, h / 2) }); return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: !glow }) }
  /** A box with its edges taken off. */
  function block(parent, w, h, d, m, x = 0, y = 0, z = 0, r = 0.02) {
    const s = new T.Shape(), a = w / 2 - r, b = h / 2 - r
    s.moveTo(-a, -b - r); s.lineTo(a, -b - r); s.absarc(a, -b, r, -Math.PI / 2, 0); s.lineTo(a + r, b); s.absarc(a, b, r, 0, Math.PI / 2); s.lineTo(-a, b + r); s.absarc(-a, b, r, Math.PI / 2, Math.PI); s.lineTo(-a - r, -b); s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5)
    const e = r * 0.5, geo = new T.ExtrudeGeometry(s, { depth: d - 2 * e, bevelEnabled: true, bevelSize: e, bevelThickness: e, bevelSegments: 2, curveSegments: 5 })
    geo.translate(0, 0, -d / 2 + e)
    return mesh(parent, geo, m, x, y, z)
  }

  /* ---------- the players ---------- */

  /** A key bed whose keys go down: C to C, five octaves. */
  function manual(parent, wide, y, z, deep = 0.34) {
    const LO = 36, HI = 96, whites = [], blacks = []
    for (let m = LO; m <= HI; m++) (BLACK.includes(m % 12) ? blacks : whites).push(m)
    const step = wide / whites.length, at = new Map()
    whites.forEach((m, i) => at.set(m, { set: 0, i, x: -wide / 2 + (i + 0.5) * step }))
    blacks.forEach((m, i) => at.set(m, { set: 1, i, x: at.get(m - 1).x + step / 2 }))
    const boxes = [new T.BoxGeometry(step * 0.92, 0.035, deep), new T.BoxGeometry(step * 0.56, 0.045, deep * 0.62)]
    boxes[0].translate(0, 0, deep / 2); boxes[1].translate(0, 0.036, deep * 0.31)
    const sets = [new T.InstancedMesh(boxes[0], pearl.clone(), whites.length), new T.InstancedMesh(boxes[1], ebony.clone(), blacks.length)]
    const pose = new T.Object3D(), color = new T.Color(), plain = [new T.Color(0xffffff), new T.Color(0xffffff)]
    const keys = new Map()
    const put = (m) => {
      const k = at.get(m), down = keys.get(m)?.at ?? 0
      pose.position.set(k.x, y, z); pose.rotation.x = 0.1 * down; pose.updateMatrix()
      sets[k.set].setMatrixAt(k.i, pose.matrix)
      sets[k.set].setColorAt(k.i, color.copy(plain[k.set]).lerp(tintNow, down * 0.85))
    }
    const tintNow = new T.Color(0x9fdcff)
    for (const m of at.keys()) put(m)
    sets.forEach((s) => { s.frustumCulled = false; parent.add(s) })
    return {
      press(midi, seconds) { let m = midi; while (m < LO) m += 12; while (m > HI) m -= 12; keys.set(m, { at: keys.get(m)?.at ?? 0, left: Math.max(0.09, seconds) }) },
      rest() { for (const k of keys.values()) k.left = 0 },
      move(dt) {
        if (!keys.size) return false
        for (const [m, k] of keys) {
          k.left -= dt
          const want = k.left > 0 ? 1 : 0
          k.at += (want - k.at) * (1 - Math.exp(-dt * (want ? 45 : 18)))
          if (!want && k.at < 0.01) { k.at = 0; put(m); keys.delete(m) } else put(m)
        }
        sets.forEach((s) => { s.instanceMatrix.needsUpdate = true; if (s.instanceColor) s.instanceColor.needsUpdate = true })
        return true
      }
    }
  }

  const MAKE = {
    keys() {
      const g = new T.Group(), top = new T.Group()
      const shell = lacquer({ body: 0x14304e, edge: 0x5fd0ff, edge2: 0x7a5cff, rough: 0.25 })
      top.position.set(0, 1.02, 0.1); top.rotation.x = 0.62
      block(top, 1.72, 0.12, 0.6, shell, 0, -0.045, 0.02, 0.05)
      block(top, 1.6, 0.05, 0.2, ebony, 0, 0.045, -0.15, 0.02)
      const bed = manual(top, 1.56, 0.03, -0.04)
      const screen = mesh(top, new T.PlaneGeometry(0.44, 0.13), new T.MeshBasicMaterial({ color: 0x0c2a44 }), 0, 0.073, -0.15); screen.rotation.x = -Math.PI / 2
      const name = mesh(top, new T.PlaneGeometry(0.42, 0.12), letters(512, 146, 96, '#8fe2ff', true), 0, 0.076, -0.15); name.rotation.x = -Math.PI / 2
      for (let i = 0; i < 8; i++) { const x = (i < 4 ? -0.72 : 0.3) + (i % 4) * 0.12; mesh(top, new T.CylinderGeometry(0.026, 0.03, 0.035, 20), i % 3 ? steel : gold, x, 0.085, -0.15) }
      g.add(top)
      for (const z of [0.16, -0.16]) { bar(g, V(-0.62, 0.02, z + 0.1), V(0.6, 0.92, z), 0.026, iron); bar(g, V(0.62, 0.02, z + 0.1), V(-0.6, 0.92, z), 0.026, iron) }
      for (const x of [-0.62, 0.62]) bar(g, V(x, 0.03, -0.2), V(x, 0.03, 0.4), 0.03, iron)
      return { g, hit: (m, v, s) => bed.press(m, s), rest: bed.rest, move: bed.move, centre: V(0, 1.1, 0.2) }
    },
    organ() {
      const g = new T.Group(), wood = gloss({ map: grain('#7a3b1c', '#2a0e04'), roughness: 0.38 })
      const top = new T.Group()
      top.position.set(0, 1.05, 0); top.rotation.x = 0.4
      block(top, 1.62, 0.14, 0.86, wood, 0, -0.11, 0, 0.04)
      block(top, 1.62, 0.1, 0.2, wood, 0, 0.17, -0.36, 0.03)
      for (const x of [-0.8, 0.8]) block(top, 0.09, 0.42, 0.9, wood, x, 0.03, 0, 0.04)
      const low = manual(top, 1.44, 0.0, 0.1, 0.3), high = manual(top, 1.44, 0.1, -0.22, 0.28)
      block(top, 1.46, 0.09, 0.05, wood, 0, 0.04, 0.09, 0.01)
      const bars = []
      for (let i = 0; i < 9; i++) bars.push(mesh(top, new T.BoxGeometry(0.036, 0.03, 0.08), i < 2 ? metal(0x7d3a1c, 0.4) : i % 3 === 1 ? ebony : pearl, -0.2 + i * 0.05, 0.235, -0.3 + ((i * 5) % 4) * 0.018))
      const name = mesh(top, new T.PlaneGeometry(0.4, 0.114), letters(512, 146, 100, '#ffd79a', false), 0.52, 0.226, -0.34); name.rotation.x = -Math.PI / 2
      g.add(top)
      for (const x of [-0.72, 0.72]) for (const z of [-0.26, 0.26]) { const leg = mesh(g, lathe([[0.034, 0], [0.05, 0.05], [0.032, 0.12], [0.044, 0.5], [0.06, 0.84], [0.06, 0.98]], 20), wood, x, 0, z); leg.rotation.x = -Math.PI / 2 }
      block(g, 1.4, 0.36, 0.05, wood, 0, 0.7, -0.24, 0.03)
      for (let i = 0; i < 13; i++) block(g, 0.05, 0.03, 0.42, i % 2 ? ebony : wood, -0.54 + i * 0.09, 0.08, 0.12, 0.01)
      return { g, hit: (m, v, s) => (m < 60 ? low : high).press(m, s), rest() { low.rest(); high.rest() }, move: (dt) => [low.move(dt), high.move(dt)].some(Boolean), centre: V(0, 1.2, 0.2) }
    },
    guitar: () => plucked({ strings: [40, 45, 50, 55, 59, 64], neck: 27, size: 0.037, body: { map: burst([[0, '#ffb44400'], [0.35, '#ff9a2a30'], [0.62, '#c8391c'], [0.86, '#3a0a08'], [1, '#160303']], '#f0a040', '#8a3a0a') }, lean: 0.14, turn: -0.3, trim: steel }),
    bass: () => plucked({ strings: [28, 33, 38, 43], neck: 35, size: 0.037, body: { map: burst([[0, '#7a4cff00'], [0.4, '#5a2ad060'], [0.72, '#2a1070'], [1, '#0a0420']], '#6a3fe0', '#2a1080'), iridescence: 0.5, iridescenceIOR: 1.5 }, lean: -0.13, turn: 0.32, trim: gold }),
    sax() {
      const g = new T.Group(), v = saxView(900, 400), made = SAX.build(shop, 'alto', v)
      const hold = new T.Group(), k = 0.098
      made.horn.position.set(-10.9, 0.4, 0)
      hold.add(made.horn); hold.scale.setScalar(k); hold.rotation.set(0, 0, Math.PI / 2 + 0.16); hold.position.set(0.02, 1.2, 0.06)
      const lean = new T.Group(); lean.add(hold); lean.rotation.y = 0.32
      g.add(lean); legs(g, 0.72, 0.36); bar(g, V(0, 0.7, -0.1), V(0.04, 1.15, -0.05), 0.022, iron)
      return { g, ...blown(made, v, hold, 0x8fc4ff), centre: V(-0.3, 1.2, 0.3) }
    },
    trumpet() {
      const g = new T.Group(), v = saxView(900, 400), made = TRUMPET.build(shop, 'open', v)
      const hold = new T.Group(), k = 0.072
      made.horn.position.set(-10.6, 0.3, 0)
      hold.add(made.horn); hold.scale.setScalar(k); hold.rotation.set(0.1, 0.15, -0.42); hold.position.set(0, 1.42, 0.1)
      g.add(hold); legs(g, 1.14, 0.34); bar(g, V(0, 1.1, 0), V(0.02, 1.3, 0.02), 0.03, iron)
      return { g, ...blown(made, v, hold, 0xffd27a), centre: V(-0.45, 1.65, 0.3) }
    },
    percussion() {
      const g = new T.Group(), hide = () => new T.MeshStandardMaterial({ color: 0xe9d2a8, roughness: 0.75, emissive: 0x000000 })
      const drums = []
      const drum = (x, z, tall, r, map, shape) => {
        const d = new T.Group(); d.position.set(x, 0, z)
        const shell = mesh(d, lathe(shape.map(([a, b]) => [a * r, b * tall]), 56), gloss({ map, roughness: 0.36 })); shell.rotation.x = -Math.PI / 2
        const skin = hide(), head = mesh(d, lathe([[0, 0.012], [r * 0.7, 0.012], [r * 0.97, 0.004], [r * 1.0, -0.03]].map(([a, b]) => [a, tall + b]), 48), skin); head.rotation.x = -Math.PI / 2
        for (const y of [tall - 0.035, tall - 0.12]) { const h = mesh(d, new T.TorusGeometry(r * 1.02, 0.014, 10, 56), gold, 0, y, 0); h.rotation.x = Math.PI / 2 }
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; bar(d, V(Math.cos(a) * r * 1.03, tall - 0.03, Math.sin(a) * r * 1.03), V(Math.cos(a) * r * 1.06, tall - 0.26, Math.sin(a) * r * 1.06), 0.008, gold) }
        d.rotation.x = 0.16
        g.add(d); drums.push({ d, skin, at: 0 })
      }
      const barrel = [[0.7, 0], [0.86, 0.12], [1.12, 0.45], [1.16, 0.62], [1.02, 0.94], [1, 1]]
      const red = grain('#a3301c', '#3a0803'), teal = grain('#0f6a66', '#022a2c'), oak = grain('#8a5226', '#2e1304')
      drum(-0.3, -0.14, 1.04, 0.2, red, barrel); drum(0.2, -0.2, 1.0, 0.23, teal, barrel)
      drum(-0.06, 0.34, 0.78, 0.225, oak, [[0.62, 0], [0.5, 0.18], [0.42, 0.4], [0.56, 0.52], [0.92, 0.74], [1.02, 0.92], [1, 1]])
      let next = 0
      return {
        g, hit(m, v) { drums[next].at = 0.4 + v * 0.6; next = (next + 1 + (v > 0.7 ? 1 : 0)) % 3 }, rest() { drums.forEach((d) => { d.at = 0 }) },
        move(dt) { let on = false; for (const d of drums) { d.d.position.y = -0.02 * d.at; d.skin.emissive.setRGB(0.5 * d.at, 0.34 * d.at, 0.12 * d.at); if (d.at > 0) { on = true; d.at = d.at < 0.01 ? 0 : d.at * Math.exp(-dt * 9) } } return on },
        centre: V(0, 1, 0.3)
      }
    }
  }
  function burst(stops, base, dark) { const t = grain(base, dark, stops); t.repeat.set(1 / 30, 1 / 30); t.offset.set(0.12, 0.5); return t }
  function legs(g, high, wide) {
    bar(g, V(0, 0.2, 0), V(0, high, 0), 0.02, iron)
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; bar(g, V(0, 0.34, 0), V(Math.cos(a) * wide, 0.02, Math.sin(a) * wide), 0.016, iron) }
  }
  function plucked({ strings, neck, size, body, lean, turn, trim }) {
    const g = new T.Group(), p = new T.Group()
    const outline = new T.CatmullRomCurve3(OUTLINE.electric.map(([x, y]) => V(x, y)), true, 'centripetal').getPoints(150)
    const geo = new T.ExtrudeGeometry(new T.Shape(outline.map((q) => new T.Vector2(q.x, q.y))), { depth: 1.7, bevelEnabled: true, bevelSize: 0.55, bevelThickness: 0.55, bevelSegments: 5, curveSegments: 4 })
    geo.translate(0, 0, -2.3)
    mesh(p, geo, gloss({ roughness: 0.28, ...body }))
    const n = strings.length, gap = 5 / n, y = (i) => (i - (n - 1) / 2) * gap
    block(p, neck + 3, 5.8, 1.3, gloss({ map: grain('#3a1c0e', '#120502'), roughness: 0.45 }), 3 - (neck + 3) / 2, 0, -0.1, 0.3)
    for (let f = 1; f < 21; f++) { const x = -neck + (neck + 12) * (1 - 2 ** (-f / 12)); if (x < 2.4) mesh(p, new T.BoxGeometry(0.16, 5.5, 0.12), steel, x, 0, 0.62) }
    for (const f of [3, 5, 7, 9, 12, 15]) { const x = -neck + (neck + 12) * (1 - 2 ** (-(f - 0.5) / 12)); if (x < 2) mesh(p, new T.CircleGeometry(0.42, 20), pearl, x, 0, 0.6) }
    const head = new T.Shape([[0, -2.9], [0, 2.9], [-3, 4], [-8.5, 3], [-9, -1.4], [-3, -3.8]].map(([a, b]) => new T.Vector2(a, b)))
    const hg = new T.ExtrudeGeometry(head, { depth: 0.8, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 3 })
    mesh(p, hg, ebony, -neck, 0, -0.9)
    const name = mesh(p, new T.PlaneGeometry(5.2, 1.5), letters(512, 146, 100, '#ffdca0', false), -neck - 5, 2, 0.2); name.rotation.z = 0.12
    for (let i = 0; i < n; i++) { const x = -neck - 1.6 - i * (6.2 / n), t = mesh(p, new T.CylinderGeometry(0.34, 0.34, 0.9, 18).rotateX(Math.PI / 2), trim, x, -2.3, 0.4); bar(p, V(x, -3, -0.3), V(x, -5, -0.3), 0.18, trim); mesh(p, new T.SphereGeometry(0.62, 16, 12), trim, x, -5.3, -0.3).scale.z = 0.5; t.castShadow = false }
    for (const x of n === 4 ? [6.4, 9.6] : [4.6, 8, 11.2]) { block(p, 1.7, 6.6, 0.7, ebony, x, 0, 0, 0.3); for (let i = 0; i < n; i++) mesh(p, new T.CylinderGeometry(0.22, 0.22, 0.2, 14).rotateX(Math.PI / 2), trim, x, y(i), 0.42) }
    block(p, 2, 7, 0.8, trim, 15, 0, 0, 0.35)
    for (const [x, q] of [[16.5, -7.4], [13.4, -8.4], [19, -6]]) mesh(p, new T.CylinderGeometry(0.72, 0.86, 0.95, 28).rotateX(Math.PI / 2), trim, x, q, 0.2)
    const wires = strings.map((open, i) => {
      const thick = (n === 4 ? 0.15 : 0.1) * (1 - i * (n === 4 ? 0.13 : 0.1))
      const w = mesh(p, new T.CylinderGeometry(thick, thick, neck + 15, 8).rotateZ(Math.PI / 2), i < n / 2 ? gold : steel, (15 - neck) / 2, y(i), 0.95)
      w.userData.moves = true
      return { w, open, y: y(i), at: 0, t: i }
    })
    p.scale.setScalar(size); p.rotation.set(0, 0, -Math.PI / 2 + lean)
    const hold = new T.Group(); hold.add(p); hold.rotation.set(-0.08, turn, 0); hold.position.set(0, 1.02, 0)
    g.add(hold)
    legs(g, 0.6, 0.4); bar(g, V(-0.2, 0.24, 0.12), V(0.2, 0.24, 0.12), 0.024, iron)
    return {
      g, hit(m, v) { const w = wires.reduce((a, b) => (b.open <= m && b.at <= a.at + 0.25 ? b : a)); w.at = 0.35 + v * 0.65 },
      rest() { wires.forEach((w) => { w.at = Math.min(w.at, 0.15) }) },
      move(dt) { let on = false; for (const w of wires) { if (!w.at) continue; on = true; w.t += dt * (70 + w.open); w.at = w.at < 0.012 ? 0 : w.at * Math.exp(-dt * 2.6); w.w.position.y = w.y + Math.sin(w.t) * 0.3 * w.at; w.w.scale.y = 1 + w.at * 1.6 } return on },
      centre: V(0, 0.8, 0.3)
    }
  }
  /** A horn in someone's hands: its keys go down and it lifts with the breath. */
  function blown(made, v, hold, tint) {
    const color = new T.Color(tint), rest = hold.position.y, turn = hold.rotation.z
    let left = 0, fingers = null, force = 0, lift = 0
    return {
      hit(m, velocity, seconds, how) { left = Math.max(0.1, seconds); fingers = how; force = velocity },
      rest() { left = 0 },
      move(dt) {
        left -= dt
        const on = left > 0, want = on ? 0.4 + force * 0.6 : 0
        lift += (want - lift) * (1 - Math.exp(-dt * (on ? 9 : 4)))
        hold.position.y = rest + lift * 0.05; hold.rotation.z = turn - lift * 0.05
        const moving = made.move(dt, { on, fingers, tint: color, force, scale: v.scale })
        return moving || on || lift > 0.01
      }
    }
  }

  /* ---------- who stands where ---------- */

  const seats = PLACES.map(({ id, at }) => {
    const made = MAKE[id](), color = new T.Color(LIGHTS[id])
    band.add(made.g)
    const lamp = new T.SpotLight(color, 0, 9, 0.3, 0.9, 1.1)
    lamp.position.set(0, 4.9, 2.4); lamp.target = made.g
    made.g.add(lamp)
    const mats = new Set()
    made.g.traverse((o) => { o.castShadow = o.receiveShadow = false; if (o.material && !o.material.isMeshBasicMaterial) mats.add(o.material) })
    const beam = new T.Mesh(new T.PlaneGeometry(1.5, 4.6), light(shaft, color)); beam.position.set(0, 2.3, -0.7)
    const p = beam.geometry.attributes.position
    for (let k = 0; k < p.count; k++) if (p.getY(k) > 0) p.setX(k, p.getX(k) * 0.18)
    const pool = new T.Mesh(new T.PlaneGeometry(2.1, 1.5), light(soft, color)); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.012
    const halo = new T.Mesh(new T.PlaneGeometry(1.9, 1.9), light(soft, color)); halo.position.copy(made.centre).setZ(-0.5)
    const place = new T.Group(); place.add(beam, pool, halo); air.add(place)
    return { id, at, made, color, lamp, mats: [...mats], beam, pool, halo, place, on: false, level: 0, pulse: 0, lead: false }
  })
  // Everyone's own copy of a shared metal, so one can stand in the dark while another shines.
  const owners = new Map()
  for (const s of seats) {
    s.mats = s.mats.map((m) => {
      if (!owners.has(m)) { owners.set(m, s); m.envMap = hall; return m }
      const own = m.clone(); own.onBeforeCompile = m.onBeforeCompile; own.envMap = hall
      s.made.g.traverse((o) => { if (o.material === m) o.material = own })
      return own
    })
  }
  for (const s of seats) weld(s.made.g)
  const rings = Array.from({ length: 14 }, () => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), light(ringMap, 0xffffff)); m.userData.age = 9; air.add(m); return m })
  let nextRing = 0

  // The hall behind them, and a floor that shines.
  const wash = [0, 1, 2].map((i) => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), light(soft, 0xffffff, 0.3)); m.position.set(0, 2.2, -7 - i); backdrop.add(m); return m })
  const sweeps = Array.from({ length: 6 }, (_, i) => {
    const geo = new T.PlaneGeometry(1.5, 8); geo.translate(0, -4, 0)
    const q = geo.attributes.position; for (let k = 0; k < q.count; k++) if (q.getY(k) > -1) q.setX(k, q.getX(k) * 0.12)
    const m = new T.Mesh(geo, light(shaft, 0xffffff, 0.08)); m.position.set(0, 6.2, -5); m.userData.i = i; backdrop.add(m); return m
  })
  const floor = new T.Mesh(new T.PlaneGeometry(60, 16), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tint: { value: new T.Color(0x0b0710) } },
    vertexShader: 'varying vec3 p; void main(){ vec4 w = modelMatrix*vec4(position,1.); p = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'varying vec3 p; uniform vec3 tint; void main(){ gl_FragColor = vec4(tint, mix(.74,.97,smoothstep(-.5,2.6,p.z))); }' }))
  floor.rotation.x = -Math.PI / 2; floor.position.z = 0; ground.add(floor)

  /* ---------- running ---------- */

  const PACE = 28
  let w = 0, h = 0, gone = false, frame = 0, last = 0, playing = false, praise = false, energy = 2, clock = 0, warm = 0, quality = 2, slow = 0, seen = 0, pace = PACE, eased = 0
  const cold = [0x3b3bb8, 0x6a2fa8, 0x1f5fa8].map((c) => new T.Color(c)), hot = [0xc8601c, 0xa8204a, 0xe09030].map((c) => new T.Color(c)), mixed = new T.Color()
  function resize() {
    if (!w || !h) return
    renderer.setPixelRatio(quality === 2 ? ratio : 1)
    renderer.setSize(w, h, false)
    camera.aspect = w / h; camera.updateProjectionMatrix()
    const wide = TALL * camera.aspect, k = clamp(wide / 10.6, 0.72, 1.12)
    for (const s of seats) {
      const z = s.id === 'organ' || s.id === 'trumpet' ? -0.5 : s.id === 'percussion' ? 0.3 : 0
      s.made.g.position.set((s.at - 0.5) * wide * ((FAR - z) / FAR), 0, z); s.made.g.scale.setScalar(k)
      s.place.position.copy(s.made.g.position); s.place.scale.setScalar(k)
      if (s.id === 'organ' || s.id === 'keys') s.made.g.rotation.y = s.id === 'organ' ? 0.42 : 0.24
      if (s.id === 'percussion') s.made.g.rotation.y = -0.2
    }
    wash.forEach((m, i) => { m.position.x = (i - 1) * wide * 0.42; m.scale.set(wide * 0.95, 7.5, 1) })
    sweeps.forEach((m, i) => { m.position.x = (i / 5 - 0.5) * wide * 1.35 })
  }
  function step(dt) {
    let moving = playing && !calm
    clock += dt * (playing ? 0.6 + energy * 0.14 : 0)
    const to = praise ? 1 : 0
    if (Math.abs(to - warm) > 0.004) { warm += (to - warm) * (1 - Math.exp(-dt * 2)); moving = true }
    wash.forEach((m, i) => { m.material.color.copy(mixed.copy(cold[i]).lerp(hot[i], warm)); m.material.opacity = (playing ? 0.34 + energy * 0.035 : 0.3) })
    sweeps.forEach((m, i) => { m.rotation.z = Math.sin(clock * 0.5 + i * 1.7) * 0.2 + (2.5 - i) * -0.05; m.material.color.copy(mixed.copy(cold[i % 3]).lerp(hot[i % 3], warm)).multiplyScalar(1.6); m.material.opacity = playing ? 0.12 + energy * 0.02 : 0.08 })
    for (const s of seats) {
      const want = s.on ? 1 : 0
      if (Math.abs(want - s.level) > 0.004) { s.level += (want - s.level) * (1 - Math.exp(-dt * 5)); moving = true } else s.level = want
      if (s.pulse) { s.pulse = s.pulse < 0.01 ? 0 : s.pulse * Math.exp(-dt * 4.5); moving = true }
      if (s.made.move(dt)) moving = true
      const l = s.level, lead = s.lead ? 1.5 : 1
      s.lamp.intensity = l * (34 + 40 * s.pulse) * lead
      for (const m of s.mats) m.envMapIntensity = 0.26 + l * 1.15
      s.beam.material.opacity = l * (0.13 + 0.2 * s.pulse) * lead
      s.pool.material.opacity = l * (0.3 + 0.35 * s.pulse) * lead
      s.halo.material.opacity = l * 0.34 * s.pulse
    }
    for (const r of rings) {
      const d = r.userData
      if (d.age > 1) { r.material.opacity = 0; continue }
      d.age += dt * 1.25; moving = true
      r.scale.setScalar(0.35 + d.age * 1.6 * d.size); r.material.opacity = Math.max(0, (1 - d.age) ** 2 * 0.55 * d.force)
    }
    live.value += ((playing ? 0.35 : 0) - live.value) * Math.min(1, dt * 3)
    return moving
  }
  function draw() {
    renderer.clear()
    renderer.render(backdrop, camera)
    if (quality) {
      band.scale.y = -1; renderer.clearDepth(); renderer.render(scene, camera); band.scale.y = 1
      band.updateMatrixWorld(true)
    }
    renderer.clearDepth()
    renderer.render(ground, camera)
    renderer.render(scene, camera)
    renderer.render(air, camera)
  }
  function loop(now) {
    frame = 0
    if (gone || !w) return
    // The sound comes first: thirty pictures a second show every move, for half the work.
    if (now - last < pace) return wake()
    if (eased && now > eased) { eased = 0; pace = PACE }
    const gap = (now - last) / 1000, dt = Math.min(0.08, gap)
    last = now
    // A slow computer gets a plainer picture rather than a late one.
    if (!eased && gap < 0.3) { slow += gap; if (++seen === 40) { if (slow / 40 > 0.045 && quality) { quality--; resize() } slow = seen = 0 } }
    const moving = step(dt)
    draw()
    if (moving) wake()
  }
  const wake = () => { if (!frame && !gone) { frame = requestAnimationFrame(loop) } }
  const start = () => { if (!frame) { last = performance.now() - 34; seen = slow = 0 } wake() }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gone = true; onLost() })
  return {
    size(a, b) { if (a < 2 || b < 2) return; w = a; h = b; resize(); start() },
    players(on, lead) { for (const s of seats) { s.on = !!on[s.id]; s.lead = lead === s.id } start() },
    mood(a, b, c) { playing = a; praise = b; energy = c; start() },
    note(who, midi, velocity, length, fingers) {
      const s = seats.find((x) => x.id === who)
      if (!s) return
      s.made.hit(midi, velocity, length / 1000, fingers)
      const strong = s.pulse < 0.45
      s.pulse = Math.min(1, Math.max(s.pulse, 0.3 + velocity * 0.6))
      if (strong && !calm) {
        const r = rings[nextRing++ % rings.length]
        r.material.color.copy(s.color); r.position.copy(s.made.centre).multiplyScalar(s.made.g.scale.x).add(s.made.g.position)
        Object.assign(r.userData, { age: 0, force: 0.4 + velocity * 0.6, size: 0.8 + velocity * 0.5 })
      }
      start()
    },
    /** The computer is short of time for the sound: a plainer picture, and fewer of them for a while. */
    ease() { if (quality) { quality = 0; resize() } pace = 62; eased = performance.now() + 10000; wake() },
    silence() { for (const s of seats) s.made.rest(); start() },
    dispose() { gone = true; if (frame) cancelAnimationFrame(frame); renderer.dispose() }
  }
}
