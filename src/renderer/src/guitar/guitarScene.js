import * as T from '../../../../website/assets/three.js'
import { KNOBS, fingerX, fretX, stringY } from './guitarView'

const NIGHT = 0x080605
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
/** The same "random" every time, so the wood does not change between visits. */
function dice(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}
// Bodies, in string-gaps from where the neck joins: along the strings, and up toward the thin one.
export const OUTLINE = {
  electric: [[-0.6, 3.5], [1.5, 4.0], [2.5, 5.6], [0.9, 8.0], [1.6, 9.5], [4.4, 9.6], [8.2, 7.9], [12, 8.9], [16.6, 11.4], [20.8, 9.4], [22.3, 3], [21.6, -5.4], [17.8, -11.2], [12.2, -11.4], [7.6, -8.7], [2.6, -9.6], [-3, -11], [-4.6, -9.5], [-2.7, -6.5], [-1.2, -4.4], [-0.6, -3.5]],
  acoustic: [[-0.1, 3.6], [0.3, 7.5], [2.2, 10.9], [5.8, 11.9], [9.6, 10.4], [12.6, 10.6], [16.6, 13.6], [21.6, 14.4], [25.2, 10], [26, 0], [25.2, -10], [21.6, -14.4], [16.6, -13.6], [12.6, -10.6], [9.6, -10.4], [5.8, -11.9], [2.2, -10.9], [0.3, -7.5], [-0.1, -3.6]]
}
const THICK = {
  electric: [0.112, 0.096, 0.08, 0.062, 0.052, 0.045],
  steel: [0.12, 0.104, 0.088, 0.07, 0.055, 0.047],
  nylon: [0.118, 0.104, 0.092, 0.108, 0.092, 0.08]
}
const SQUARE = { x: -6, y: -16, size: 34 }

/** A guitar close enough to touch, lit like a stage. Draws only while something moves. */
export function mountGuitar(canvas, { calm, ratio, onLost }) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' })
  if (!context) return null
  const renderer = new T.WebGLRenderer({ canvas, context })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  scene.background = new T.Color(NIGHT)
  const camera = new T.PerspectiveCamera(20, 1, 5, 200)

  function texture(w, h, paint, color = true) {
    const c = new OffscreenCanvas(w, h)
    paint(c.getContext('2d'), w, h)
    const t = new T.CanvasTexture(c)
    if (color) t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
    return t
  }
  // Long lamps over a dark stage, for the lacquer and the metal to reflect.
  const hall = texture(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#46352a'); g.addColorStop(0.45, '#17110f'); g.addColorStop(1, '#050404')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.filter = 'blur(6px)'
    for (const [x, y, a, b, color] of [[40, 90, 150, 30, '#ffd9a0'], [240, 40, 250, 30, '#fff4e2'], [540, 120, 130, 26, '#ffb867'], [735, 60, 220, 28, '#fff'], [940, 150, 60, 110, '#ff9a4a'], [180, 200, 8, 130, '#ffe6c2'], [470, 170, 10, 150, '#fff'], [700, 180, 8, 130, '#c9d6ff'], [0, 236, 1024, 5, '#8b6648']]) { c.fillStyle = color; c.fillRect(x, y, a, b) }
    // What metal facing the player sees: a tall soft window with darker bars, so it reads as metal.
    c.filter = 'blur(12px)'
    const front = c.createLinearGradient(660, 170, 880, 330)
    for (const [at, color] of [[0, '#2a1d15'], [0.2, '#e9cfa6'], [0.36, '#6d533c'], [0.5, '#fff3dd'], [0.64, '#8f6d4b'], [0.8, '#e8cda4'], [1, '#241812']]) front.addColorStop(at, color)
    c.fillStyle = front; c.fillRect(676, 168, 186, 176)
  })
  hall.mapping = T.EquirectangularReflectionMapping
  scene.environment = hall
  scene.environmentIntensity = 1.35
  const key = new T.DirectionalLight(0xfff0dc, 2.9)
  key.castShadow = true
  key.shadow.mapSize.set(4096, 2048)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.012
  const rim = new T.DirectionalLight(0xffa050, 1.5)
  const glow = new T.PointLight(0xffb85c, 0, 30, 1.6)
  scene.add(key, key.target, rim, rim.target, glow)

  const mat = (color, roughness, metalness = 0, extra = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...extra })
  const gloss = (extra) => new T.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.09, ...extra })
  const chrome = mat(0xf2ece2, 0.18, 1)
  const gold = mat(0xe3ac55, 0.24, 1)
  const bone = mat(0xefe4cd, 0.42)
  const black = mat(0x0d0c0c, 0.4, 0, { envMap: hall, envMapIntensity: 0.4 })
  const mesh = (parent, geo, m, x = 0, y = 0, z = 0) => {
    const a = new T.Mesh(geo, m)
    a.position.set(x, y, z)
    a.castShadow = a.receiveShadow = true
    parent.add(a)
    return a
  }
  const rounded = (w, h, r) => {
    const s = new T.Shape()
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2)
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
    return s
  }
  /** A plate facing the player, its edges softly turned over; z is its face. */
  const plate = (parent, shape, deep, edge, m, x, y, z) => {
    const g = new T.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelOffset: -edge, bevelSegments: 5, curveSegments: 24 })
    g.translate(0, 0, -deep - edge)
    return mesh(parent, g, m, x, y, z)
  }
  const post = (parent, r, deep, m, x, y, z, n = 32) => {
    const g = new T.CylinderGeometry(r * 0.96, r, deep, n)
    g.rotateX(Math.PI / 2)
    g.translate(0, 0, -deep / 2)
    return mesh(parent, g, m, x, y, z)
  }
  const smooth = (points, closed = true) => new T.CatmullRomCurve3(points.map(([x, y]) => new T.Vector3(x, y, 0)), closed, 'centripetal').getPoints(points.length * 12).map((p) => new T.Vector2(p.x, p.y))

  /* ---------- wood ---------- */

  /** Paints a body's face; the painter gets a canvas already measured in string-gaps, and the outline to follow. */
  const face = (points, seed, paint) => {
    const t = texture(2048, 2048, (c, w) => {
      c.setTransform(w / SQUARE.size, 0, 0, -w / SQUARE.size, (-SQUARE.x * w) / SQUARE.size, w + (SQUARE.y * w) / SQUARE.size)
      const path = new Path2D()
      points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)))
      path.closePath()
      paint(c, path, dice(seed), w / SQUARE.size)
    })
    t.repeat.set(1 / SQUARE.size, 1 / SQUARE.size)
    t.offset.set(-SQUARE.x / SQUARE.size, -SQUARE.y / SQUARE.size)
    return t
  }
  const grain = (c, r, dark, light, many, wave = 0.12) => {
    for (let i = 0; i < many; i++) {
      c.strokeStyle = i % 3 ? dark : light
      c.lineWidth = 0.012 + r() * 0.05
      const y = SQUARE.y + r() * SQUARE.size, p = r() * 9
      c.beginPath()
      for (let x = SQUARE.x; x <= SQUARE.x + SQUARE.size; x += 0.7) c.lineTo(x, y + wave * Math.sin(x * 0.23 + p) + wave * 0.5 * Math.sin(x * 0.61 + y))
      c.stroke()
    }
  }
  const edge = (c, path, color, width, soft) => { c.save(); c.clip(path); c.filter = soft ? `blur(${soft}px)` : 'none'; c.strokeStyle = color; c.lineWidth = width; c.stroke(path); c.restore() }
  const sunburst = (c, path, r) => {
    c.fillStyle = '#d98a2b'; c.fillRect(SQUARE.x, SQUARE.y, SQUARE.size, SQUARE.size)
    // Flamed maple: soft bars of light across the grain.
    c.save(); c.filter = 'blur(9px)'
    for (let x = SQUARE.x; x < SQUARE.x + SQUARE.size; x += 0.42 + r() * 0.5) {
      c.strokeStyle = r() > 0.5 ? '#ffd27a66' : '#7a350f55'; c.lineWidth = 0.16 + r() * 0.34
      c.beginPath()
      for (let y = SQUARE.y; y <= SQUARE.y + SQUARE.size; y += 1) c.lineTo(x + 0.5 * Math.sin(y * 0.55 + x) + 0.3 * Math.sin(y * 1.3), y)
      c.stroke()
    }
    c.restore()
    grain(c, r, '#5b240a22', '#ffe0a014', 420)
    edge(c, path, '#a02c0bcc', 6.8, 70); edge(c, path, '#3d0b04e6', 4, 52); edge(c, path, '#0a0302', 1.7, 30)
    edge(c, path, '#f3dfb4', 0.62, 0); edge(c, path, '#1a0803', 0.2, 0)
  }
  const softwood = (base, dark, light, rings) => (c, path, r) => {
    c.fillStyle = base; c.fillRect(SQUARE.x, SQUARE.y, SQUARE.size, SQUARE.size)
    // A top is two halves of one board, opened like a book.
    grain(c, r, dark, light, 1500, 0.03)
    c.strokeStyle = '#0002'; c.lineWidth = 0.03; c.beginPath(); c.moveTo(SQUARE.x, 0); c.lineTo(30, 0); c.stroke()
    edge(c, path, '#5b2b0e99', 3.4, 60)
    edge(c, path, '#160a05', 1.25, 0); edge(c, path, '#f2e2bf', 0.86, 0)
    for (const [radius, width, color] of rings) { c.beginPath(); c.arc(7.4, 0, radius, 0, 7); c.strokeStyle = color; c.lineWidth = width; c.stroke() }
  }
  const board = (base, dark, light) => {
    const t = texture(2048, 512, (c, w, h) => {
      const r = dice(11)
      c.fillStyle = base; c.fillRect(0, 0, w, h)
      for (let i = 0; i < 2600; i++) { c.fillStyle = i % 4 ? dark : light; c.fillRect(r() * w, r() * h, 30 + r() * 260, 0.7 + r() * 1.5) }
    })
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(1 / 24, 1 / 7); t.offset.set(0, 0.5)
    return t
  }
  const wound = (color, line) => {
    const t = texture(8, 8, (c) => { c.fillStyle = color; c.fillRect(0, 0, 8, 8); c.fillStyle = line; c.fillRect(0, 0, 8, 3) })
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(1, 330)
    return t
  }
  const soft = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#fff'); g.addColorStop(0.22, '#ffffffb0'); g.addColorStop(0.55, '#ffffff30'); g.addColorStop(1, '#fff0')
    c.fillStyle = g; c.fillRect(0, 0, 128, 128)
  })

  /* ---------- state ---------- */

  let view = null, guitar = 'electric', bench = null, gone = false, frame = 0, last = 0
  const tint = new T.Color('#ffb85c')
  let capoAt = 0, knobs = { gain: 0.3, tone: 0.5, pickup: 1 }, held = [], guide = []
  const strings = []
  const lamps = []
  let energy = 0
  const marks = new T.Group(), dots = new T.Group()
  const back = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: 0.34, toneMapped: false }))
  back.position.z = -12
  scene.add(back, marks, dots)

  // Sparks that leave the strings.
  const SPARKS = 220
  const sparkAt = new Float32Array(SPARKS * 3).fill(-99), sparkColor = new Float32Array(SPARKS * 3)
  const sparkLife = Array.from({ length: SPARKS }, () => ({ age: 9, life: 1, vx: 0, vy: 0 }))
  const sparkGeo = new T.BufferGeometry()
  sparkGeo.setAttribute('position', new T.BufferAttribute(sparkAt, 3)); sparkGeo.setAttribute('color', new T.BufferAttribute(sparkColor, 3))
  const sparks = new T.Points(sparkGeo, new T.PointsMaterial({ size: 0.42, map: soft, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }))
  sparks.frustumCulled = false
  scene.add(sparks)
  let nextSpark = 0

  const names = new Map()
  const label = (text) => {
    if (!names.has(text)) names.set(text, texture(128, 128, (c) => {
      const g = c.createRadialGradient(50, 42, 4, 64, 64, 60)
      g.addColorStop(0, '#fff6e2'); g.addColorStop(0.55, '#ffbe62'); g.addColorStop(1, '#e8842a')
      c.beginPath(); c.arc(64, 64, 58, 0, 7); c.fillStyle = g; c.fill(); c.lineWidth = 4; c.strokeStyle = '#fff3d8'; c.stroke()
      c.fillStyle = '#2b1204'; c.font = `800 ${text.length > 1 ? 54 : 64}px Manrope, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 64, 69)
    }))
    return names.get(text)
  }
  const drop = (group) => { for (const c of [...group.children]) { group.remove(c); c.geometry?.dispose(); if (c.userData.own) c.material.dispose() } }

  /* ---------- building ---------- */

  function empty(group) {
    group.traverse((o) => {
      o.geometry?.dispose()
      for (const m of [o.material].flat()) if (m && m.userData.own) { m.map?.dispose(); m.dispose() }
    })
    scene.remove(group)
  }
  const own = (m) => { m.userData.own = true; return m }

  function build() {
    if (bench) empty(bench)
    bench = new T.Group()
    strings.length = 0
    const v = view, el = guitar === 'electric', nylon = guitar === 'nylon', J = v.join
    const body = new T.Group()
    body.position.x = J
    bench.add(body)
    const top = el ? -1 : -0.8

    const points = smooth(OUTLINE[el ? 'electric' : 'acoustic'])
    const skin = own(gloss({
      map: face(points, el ? 5 : nylon ? 8 : 3, el ? sunburst
        : nylon ? softwood('#b8662b', '#6b2c0c30', '#ffcf9022', [[4.95, 0.12, '#1c0d06'], [4.55, 0.62, '#2f6b52'], [4.55, 0.3, '#c9522b'], [4.12, 0.12, '#1c0d06'], [3.9, 0.1, '#ead5a6']])
          : softwood('#e2ac62', '#9a5a1c2a', '#fff0c626', [[4.9, 0.1, '#1c0d06'], [4.6, 0.36, '#d8efe6'], [4.6, 0.05, '#5b8b88'], [4.3, 0.1, '#1c0d06'], [3.95, 0.16, '#1c0d06']])),
      roughness: el ? 0.34 : 0.5, clearcoat: el ? 1 : 0.65, clearcoatRoughness: el ? 0.06 : 0.16, envMap: hall, envMapIntensity: el ? 0.42 : 0.6
    }))
    const side = own(gloss({ color: el ? 0x1c0604 : nylon ? 0x3a1609 : 0x4a2411 }))
    const slab = new T.ExtrudeGeometry(new T.Shape(points), { depth: el ? 2.2 : 5, bevelEnabled: true, bevelThickness: el ? 0.55 : 0.16, bevelSize: el ? 0.5 : 0.14, bevelOffset: el ? -0.5 : -0.14, bevelSegments: el ? 8 : 3, curveSegments: 8 })
    slab.translate(0, 0, -(el ? 2.75 : 5.16))
    mesh(body, slab, [skin, side], 0, 0, top)

    // The fretboard, a little wider toward the body, and the neck's edge under it.
    const long = el ? 1.5 : 3.1, end = J + long
    const wide = (x) => 2.92 + 0.32 * clamp((x - v.nut) / (J - v.nut), 0, 1.3)
    const plank = (grow) => new T.Shape([[v.nut, -wide(v.nut) - grow], [end, -wide(end) - grow], [end, wide(end) + grow], [v.nut, wide(v.nut) + grow]].map(([x, y]) => new T.Vector2(x, y)))
    const rosewood = own(new T.MeshStandardMaterial({ map: el ? board('#3b1c10', '#1808044d', '#8a4a2a30') : nylon ? board('#17100d', '#0605044d', '#4a352a2c') : board('#2a140c', '#0f05034d', '#6b3a2230'), roughness: 0.55 }))
    plate(bench, plank(0), 0.4, 0.08, rosewood, 0, 0, -0.25)
    plate(bench, plank(0.07), 0.7, 0.05, el ? bone : own(gloss({ color: nylon ? 0x4a2310 : 0xe9d3a6 })), 0, 0, -0.42)
    const wire = nylon ? gold : chrome
    const total = v.frets + (el ? 2 : 5)
    for (let n = 1; n <= total; n++) {
      const x = fretX(v, n)
      if (x > end - 0.1) break
      const g = new T.CapsuleGeometry(0.075, wide(x) * 2 - 0.16, 4, 10)
      mesh(bench, g, wire, x, 0, -0.2)
    }
    const pearl = own(gloss({ color: 0xf4efe4, roughness: 0.18, metalness: 0.15 }))
    for (const n of [3, 5, 7, 9, 12, 15, 17]) {
      const x = (fretX(v, n) + fretX(v, n - 1)) / 2
      if (x > end - 0.3) break
      const gap = fretX(v, n) - fretX(v, n - 1)
      const dot = (y) => { const g = new T.CircleGeometry(Math.min(0.3, gap * 0.28), 32); mesh(bench, g, pearl, x, y, -0.243).castShadow = false }
      if (nylon) continue
      if (n === 12) { dot(1.5); dot(-1.5) } else dot(0)
    }
    // The nut, and the beginning of the head.
    plate(bench, rounded(0.34, 6.1, 0.08), 0.4, 0.05, bone, v.nut - 0.17, 0, 0.02)
    const head = own(gloss({ color: el ? 0x120807 : nylon ? 0x2a1109 : 0x1a0e09, clearcoat: 1, envMap: hall, envMapIntensity: 0.4 }))
    plate(bench, new T.Shape([[v.nut - 0.3, -3], [v.nut - 0.3, 3], [v.nut - 2.2, 4.3], [-7, 5], [-7, -5], [v.nut - 2.2, -4.3]].map(([x, y]) => new T.Vector2(x, y))), 0.8, 0.12, head, 0, 0, -0.75)

    if (el) dressElectric(body, top)
    else dressAcoustic(body, top, nylon)

    // Strings: real tubes, so they catch the light and lay a shadow on the frets.
    const from = -3, to = v.bridge
    for (let i = 0; i < 6; i++) {
      const r = THICK[guitar][i], thickOnes = i < (nylon ? 3 : el ? 3 : 4)
      const m = own(nylon && !thickOnes
        ? new T.MeshPhysicalMaterial({ color: 0xfff1dc, roughness: 0.22, transparent: true, opacity: 0.82, clearcoat: 1 })
        : thickOnes ? mat(0xffffff, 0.34, 0.9, { map: wound(guitar === 'steel' ? '#d99a55' : '#f3ede2', guitar === 'steel' ? '#bb8348' : '#c2bbb0') }) : mat(0xf6f1e8, 0.2, 1))
      const g = new T.CylinderGeometry(r, r, to - from, 8, 110)
      g.rotateZ(-Math.PI / 2)
      g.translate((from + to) / 2, stringY(i), 0)
      const s = mesh(bench, g, m)
      s.frustumCulled = false
      const still = g.attributes.position.array.slice()
      const halo = new T.Mesh(new T.PlaneGeometry(1, 1.5, 1, 1), own(new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        uniforms: { power: { value: 0 }, color: { value: new T.Color(tint) } },
        vertexShader: 'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec2 p;uniform float power;uniform vec3 color;void main(){float e=sin(p.x*3.14159);float y=(p.y-.5)*1.5;float w=.035+.24*power*e;float b=exp(-y*y/(w*w));float g=exp(-abs(y)*7.);gl_FragColor=vec4(mix(color,vec3(1.),b*.45)*(b*.85+g*.5*e)*power,1.);}'
      })))
      halo.position.set(0, stringY(i), 0.12)
      halo.visible = false
      bench.add(halo)
      strings.push({ mesh: s, still, halo, power: 0, fall: 1, start: v.nut, phase: i, lamp: null })
      // From the bridge to where the string is tied.
      const tailTo = el ? J + 16.3 : nylon ? J + 14.5 : J + 14.7
      const tail = new T.CylinderGeometry(r, r, tailTo - to, 8)
      tail.rotateZ(-Math.PI / 2)
      mesh(bench, tail, m, (to + tailTo) / 2, stringY(i), el ? -0.02 : -0.2).rotation.y = el ? 0 : 0.28
    }
    scene.add(bench)
    turnKnobs(); putCapo(); putMarks(); putGuide()
    renderer.shadowMap.needsUpdate = true
  }

  function dressElectric(body, top) {
    const guard = own(gloss({ color: 0x140907, roughness: 0.4, clearcoat: 1, envMap: hall, envMapIntensity: 0.32 }))
    plate(body, new T.Shape(smooth([[1.7, -3.7], [3, -3.55], [8, -3.55], [12, -3.7], [16.6, -3.9], [18, -5.4], [17, -8], [13.6, -8.4], [10, -7.5], [6.6, -7.3], [3, -7.8], [0.6, -7.4], [0.4, -5.2]])), 0.12, 0.05, guard, 0, 0, top + 0.2)
    for (const x of [3.9, 9.5]) {
      plate(body, rounded(3.5, 7.7, 0.35), 0.3, 0.08, black, x, 0, top + 0.3)
      plate(body, rounded(2.7, 6.9, 0.3), 0.5, 0.12, gold, x, 0, top + 0.62)
      for (let i = 0; i < 6; i++) post(body, 0.17, 0.2, chrome, x - 0.62, stringY(i), top + 0.68, 20)
    }
    // The bridge with a saddle for each string, and the bar that holds their ends.
    plate(body, rounded(1.5, 7.4, 0.5), 0.5, 0.12, gold, 13.7, 0, top + 0.72)
    for (let i = 0; i < 6; i++) plate(body, rounded(0.8, 0.62, 0.1), 0.2, 0.06, chrome, 13.7, stringY(i), -0.04)
    plate(body, rounded(1.25, 8, 0.6), 0.6, 0.2, gold, 16.9, 0, top + 0.96)
    for (const y of [-4.1, 4.1]) post(body, 0.52, 0.4, chrome, 16.9, y, top + 1.02)
    bench.userData.knobs = ['gain', 'tone'].map((id) => {
      const g = new T.Group()
      g.position.set(KNOBS[id].x, KNOBS[id].y, top + 0.2)
      const cap = new T.CylinderGeometry(0.86, 1.02, 0.9, 48, 1)
      const at = cap.attributes.position
      // Ridges for the fingers.
      for (let i = 0; i < at.count; i++) { const a = Math.atan2(at.getZ(i), at.getX(i)), k = 1 + 0.018 * Math.cos(a * 24); at.setX(i, at.getX(i) * k); at.setZ(i, at.getZ(i) * k) }
      cap.rotateX(Math.PI / 2); cap.translate(0, 0, 0.45); cap.computeVertexNormals()
      mesh(g, cap, gold)
      post(g, 0.72, 0.1, own(gloss({ color: 0x1a0d08 })), 0, 0, 0.98, 40)
      mesh(g, new T.BoxGeometry(0.1, 0.5, 0.04), bone, 0, 0.42, 1)
      body.add(g)
      return [id, g]
    })
    plate(body, rounded(3, 0.4, 0.2), 0.1, 0.03, black, KNOBS.pickup.x, KNOBS.pickup.y, top + 0.24)
    const lever = new T.Group()
    lever.position.set(KNOBS.pickup.x, KNOBS.pickup.y, top + 0.2)
    const stick = new T.CylinderGeometry(0.2, 0.3, 1.2, 20)
    stick.rotateX(Math.PI / 2); stick.translate(0, 0, 0.6)
    mesh(lever, stick, bone)
    body.add(lever)
    bench.userData.lever = lever
  }
  function dressAcoustic(body, top, nylon) {
    // The sound hole: dark, with the far edge of the wood just catching light.
    const hole = mesh(body, new T.CircleGeometry(3.62, 72), new T.MeshBasicMaterial({ color: 0x0a0504 }), 7.4, 0, top + 0.012)
    hole.castShadow = false
    const lip = mesh(body, new T.TorusGeometry(3.62, 0.07, 10, 90), own(gloss({ color: nylon ? 0x7a3d17 : 0xc58a45 })), 7.4, 0, top + 0.01)
    lip.castShadow = false
    const dark = own(gloss({ color: nylon ? 0x2a120a : 0x1b0e09, roughness: 0.5, clearcoat: 0.4, envMap: hall, envMapIntensity: 0.45 }))
    if (!nylon) plate(body, new T.Shape(smooth([[3.8, -4.2], [6, -4.5], [8.8, -4.3], [11.2, -3.9], [13, -5.4], [12.8, -8.6], [10.4, -10.2], [7.4, -9], [4.6, -6.8]])), 0.04, 0.03, own(gloss({ color: 0x120806, roughness: 0.3, envMap: hall, envMapIntensity: 0.35 })), 0, 0, top + 0.08)
    plate(body, new T.Shape(smooth(nylon ? [[12.5, -9], [12.5, 9], [15.4, 9], [15.4, -9]] : [[12.6, -5], [12.3, -9.2], [14.4, -7.8], [15.7, -4], [16, 0], [15.7, 4], [14.4, 7.8], [12.3, 9.2], [12.6, 5]])), 0.4, 0.12, dark, 0, 0, top + 0.62)
    plate(body, rounded(0.26, 6.6, 0.08), 0.7, 0.06, bone, 13.6, 0, 0)
    for (let i = 0; i < 6; i++) {
      if (nylon) mesh(body, new T.TorusGeometry(0.17, 0.06, 8, 16), bone, 14.6, stringY(i), top + 0.68)
      else { const p = new T.SphereGeometry(0.27, 20, 14); mesh(body, p, bone, 14.9, stringY(i), top + 0.72); mesh(body, new T.SphereGeometry(0.1, 10, 8), black, 14.9, stringY(i), top + 0.95) }
    }
    if (nylon) plate(body, rounded(1.1, 6.6, 0.1), 0.2, 0.06, own(gloss({ color: 0xd9b27a })), 14.7, 0, top + 0.7)
  }
  function turnKnobs() {
    for (const [id, g] of bench?.userData.knobs ?? []) g.rotation.z = (135 - knobs[id] * 270) * Math.PI / 180
    if (bench?.userData.lever) bench.userData.lever.position.x = view.join + KNOBS.pickup.x - view.join + (knobs.pickup - 1) * 0.95
  }

  let clampOn = null
  function putCapo() {
    if (clampOn) { empty(clampOn); clampOn = null }
    if (!capoAt || !view) return
    clampOn = new T.Group()
    const x = fingerX(view, capoAt) + 0.12
    plate(clampOn, rounded(0.52, 7.1, 0.25), 0.24, 0.1, black, x, 0.1, 0.42)
    plate(clampOn, rounded(0.24, 6.3, 0.1), 0.1, 0.05, chrome, x, 0.1, 0.5)
    plate(clampOn, rounded(0.9, 1, 0.4), 0.5, 0.15, chrome, x, 3.75, 0.5)
    scene.add(clampOn)
    renderer.shadowMap.needsUpdate = true
  }
  function putMarks() {
    drop(marks)
    if (!view) return
    for (const f of held) {
      if (f.fret - capoAt <= 0) {
        // An open string that is part of the chord: a ring at the nut.
        const ring = new T.Mesh(new T.RingGeometry(0.17, 0.26, 32), new T.MeshBasicMaterial({ color: f.muted ? 0x6b4b3a : 0xffc067, transparent: true, opacity: f.muted ? 0.8 : 1, toneMapped: false }))
        ring.userData.own = true
        ring.position.set(capoAt ? fingerX(view, capoAt) - 0.45 : view.nut - 0.75, stringY(f.string), 0.6)
        marks.add(ring)
        continue
      }
      const halo = new T.Mesh(new T.PlaneGeometry(2.3, 2.3), new T.MeshBasicMaterial({ map: soft, color: 0xff9a2e, transparent: true, opacity: 0.55, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }))
      const disc = new T.Mesh(new T.PlaneGeometry(0.92, 0.92), new T.MeshBasicMaterial({ map: label(f.name), transparent: true, depthWrite: false, toneMapped: false }))
      halo.userData.own = disc.userData.own = true
      halo.position.set(fingerX(view, f.fret), stringY(f.string), 0.1); disc.position.set(fingerX(view, f.fret), stringY(f.string), 0.16)
      disc.renderOrder = 3
      marks.add(halo, disc)
    }
  }
  function putGuide() {
    drop(dots)
    if (!view) return
    for (const g of guide) {
      if (g.fret > view.frets) continue
      const d = new T.Mesh(new T.CircleGeometry(g.root ? 0.25 : 0.16, 24), new T.MeshBasicMaterial({ color: g.root ? 0xffab42 : 0x4fd6bd, transparent: true, opacity: 0.88, toneMapped: false }))
      d.userData.own = true
      d.position.set(fingerX(view, g.fret), stringY(g.string), -0.05)
      dots.add(d)
    }
  }

  /* ---------- drawing ---------- */

  function shake(s, now) {
    const at = s.mesh.geometry.attributes.position, span = view.bridge - s.start, size = s.power * 0.13
    const swing = Math.sin(now * 0.071 + s.phase) * size, turn = Math.cos(now * 0.083 + s.phase * 2) * size * 0.5
    for (let i = 0; i < at.count; i++) {
      const x = s.still[i * 3], k = (x - s.start) / span
      const e = k > 0 && k < 1 ? Math.sin(k * Math.PI) + 0.25 * Math.sin(k * Math.PI * 2) * Math.cos(now * 0.05) : 0
      at.setY(i, s.still[i * 3 + 1] + swing * e)
      at.setZ(i, s.still[i * 3 + 2] + turn * e)
    }
    at.needsUpdate = true
  }
  let slow = 0, sharp = ratio
  function draw(now) {
    frame = 0
    if (gone || !bench) return
    const dt = last ? now - last : 16
    // A slower computer gets a softer picture, not a late one.
    slow = dt > 30 && dt < 200 ? slow + 1 : Math.max(0, slow - 0.5)
    if (slow > 14 && sharp > 1) { sharp = Math.max(1, sharp - 0.35); slow = 0; resize() }
    const step = Math.min(60, dt) / 1000
    let moving = false
    for (const s of strings) {
      if (!s.power) continue
      s.power *= Math.exp(-step * s.fall)
      if (s.power < 0.006) s.power = 0
      if (!calm || !s.power) shake(s, now)
      s.halo.visible = s.power > 0
      s.halo.material.uniforms.power.value = Math.min(1, s.power)
      moving = true
    }
    for (let i = lamps.length; i--;) {
      const l = lamps[i]
      l.material.opacity *= Math.exp(-step * 5)
      if (l.material.opacity < 0.02) { scene.remove(l); l.geometry.dispose(); l.material.dispose(); lamps.splice(i, 1) }
      moving = true
    }
    energy *= Math.exp(-step * 2.4)
    if (energy < 0.004) energy = 0
    else moving = true
    glow.intensity = energy * 60
    back.material.opacity = 0.3 + energy * 0.36
    sparkLife.forEach((s, i) => {
      if (s.age >= s.life) return
      s.age += step
      s.vy *= 1 - step
      sparkAt[i * 3] += (s.vx + Math.sin(s.age * 5 + i) * 0.5) * step
      sparkAt[i * 3 + 1] += s.vy * step
      const k = Math.max(0, 1 - s.age / s.life) ** 2
      sparkColor.set([(0.5 + tint.r) * k, (0.35 + tint.g * 0.8) * k, (0.12 + tint.b) * k], i * 3)
      moving = true
    })
    sparkGeo.attributes.position.needsUpdate = sparkGeo.attributes.color.needsUpdate = true
    renderer.render(scene, camera)
    if (moving) { last = now; frame = requestAnimationFrame(draw) } else last = 0
  }
  function refresh() { if (!frame && !gone) frame = requestAnimationFrame(draw) }
  function resize() { renderer.setPixelRatio(sharp); renderer.setSize(view.w, view.h, false) }
  canvas.addEventListener('webglcontextlost', () => { gone = true; onLost() })

  return {
    size(next) {
      const again = !view || Math.abs(next.wide - view.wide) > 0.05 || Math.abs(next.high - view.high) > 0.05
      view = next
      resize()
      if (!again) return refresh()
      const far = next.high / 2 / Math.tan((10 * Math.PI) / 180)
      camera.aspect = next.w / next.h
      camera.position.set(next.wide / 2, next.drop, far)
      camera.updateProjectionMatrix()
      const c = next.wide / 2
      key.position.set(c - 9, 17, 24); key.target.position.set(c, 0, 0)
      Object.assign(key.shadow.camera, { left: -next.wide / 2 - 4, right: next.wide / 2 + 4, top: 12, bottom: -12, near: 5, far: 60 })
      key.shadow.camera.updateProjectionMatrix()
      rim.position.set(next.wide + 8, -8, 9); rim.target.position.set(next.join, 0, 0)
      glow.position.set(next.join + 1, 4, 8)
      back.scale.set(next.wide * 1.7, next.high * 2.6, 1); back.position.x = next.join * 0.7; back.position.y = next.drop + 2
      build()
      refresh()
    },
    dress(kind, color) {
      const same = kind === guitar
      guitar = kind
      tint.set(color); glow.color.copy(tint); back.material.color.copy(tint)
      for (const s of strings) s.halo.material.uniforms.color.value.copy(tint)
      if (view && !same) build()
      refresh()
    },
    knobs(next) { knobs = next; if (bench) { turnKnobs(); renderer.shadowMap.needsUpdate = true } refresh() },
    capo(at) { capoAt = at; putCapo(); putMarks(); refresh() },
    hold(fingers) { held = fingers; putMarks(); refresh() },
    guide(list) { guide = list; putGuide(); refresh() },
    pluck(string, fret, power, muted) {
      const s = strings[string]
      if (!s) return
      s.start = fret > 0 ? fretX(view, fret) : view.nut
      s.halo.scale.x = view.bridge - s.start; s.halo.position.x = (view.bridge + s.start) / 2
      s.power = muted ? power * 0.6 : 0.35 + power * 0.65
      s.fall = muted ? 14 : 0.9 + string * 0.12
      energy = Math.min(1, energy + power * 0.3)
      const lamp = new T.Mesh(new T.PlaneGeometry(3.4, 3.4), new T.MeshBasicMaterial({ map: soft, color: tint, transparent: true, opacity: 0.35 + power * 0.5, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }))
      lamp.position.set(fingerX(view, fret), stringY(string), 0.2)
      if (lamps.length < 24) { lamps.push(lamp); scene.add(lamp) }
      if (!calm) for (let n = 0; n < 3 + power * 5; n++) {
        const i = nextSpark = (nextSpark + 1) % SPARKS
        const x = n % 2 ? view.join + 5 + Math.random() * 4 : fingerX(view, fret)
        sparkAt.set([x + Math.random() - 0.5, stringY(string), 0.4], i * 3)
        Object.assign(sparkLife[i], { age: 0, life: 0.6 + Math.random() * 1.3, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 6 * power })
      }
      refresh()
    },
    still(string) { const s = strings[string]; if (s) s.fall = 13 },
    dispose() { gone = true; cancelAnimationFrame(frame); renderer.dispose() }
  }
}
