import * as T from '../../../../website/assets/three.js'
import { KEY, ORGAN, SYNTH, isBlack, organTabs, placeOf, stringX, synthSpots, whitesIn } from './pianoView'

const NIGHT = 0x0b0807
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
/** The same "random" every time, so the wood does not change between visits. */
function dice(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

/** A keyboard seen from the player's seat, with a grand, an organ or a synth behind it. Draws only while something moves. */
export function mountPiano(canvas, { calm, ratio, onLost }) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' })
  if (!context) return null
  const renderer = new T.WebGLRenderer({ canvas, context })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.2
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  scene.background = new T.Color(NIGHT)
  scene.fog = new T.Fog(NIGHT, 60, 110)
  const camera = new T.PerspectiveCamera(30, 1, 1, 400)

  function texture(w, h, paint) {
    const c = new OffscreenCanvas(w, h)
    paint(c.getContext('2d'), w, h)
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    return t
  }
  // A dark hall with long lamps, for the lacquer and the metal to reflect.
  const hall = texture(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#4b3a2c'); g.addColorStop(0.45, '#1a1412'); g.addColorStop(1, '#060505')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.filter = 'blur(5px)'
    for (const [x, y, a, b, color] of [[60, 60, 120, 34, '#ffd9a0'], [250, 30, 210, 26, '#fff4e2'], [520, 74, 150, 30, '#ffb867'], [735, 36, 200, 24, '#fff'], [940, 96, 60, 90, '#ff9a4a'], [0, 170, 1024, 5, '#8b6648'], [330, 120, 8, 120, '#ffe6c2'], [690, 120, 8, 120, '#c9d6ff']]) {
      c.fillStyle = color; c.fillRect(x, y, a, b)
    }
  })
  hall.mapping = T.EquirectangularReflectionMapping
  scene.environment = hall
  scene.environmentIntensity = 2.1
  const key = new T.DirectionalLight(0xfff3e4, 2.7)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 1024)
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.02
  const rim = new T.DirectionalLight(0xffa850, 1.6)
  scene.add(key, key.target, rim, rim.target)

  const mat = (color, roughness, metalness = 0, extra = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...extra })
  const lacquer = mat(0x1d1a19, 0.16, 0.5)
  const felt = mat(0x7a1414, 0.95)
  const blackFelt = mat(0x131111, 0.85)
  const steel = mat(0xffffff, 0.28, 0.9)
  const iron = mat(0xb98235, 0.36, 0.86)
  const wood = mat(0xffffff, 0.42, 0.05, {
    map: texture(1024, 512, (c, w, h) => {
      const r = dice(7)
      c.fillStyle = '#a4642c'; c.fillRect(0, 0, w, h)
      for (let i = 0; i < 900; i++) {
        c.strokeStyle = i % 3 ? '#5b2d0d2b' : '#ffcf8a26'
        c.lineWidth = 0.6 + r() * 2.2
        const x = r() * w
        c.beginPath()
        for (let y = 0; y <= h; y += 16) c.lineTo(x + 5 * Math.sin(y * 0.012 + x * 0.03), y)
        c.stroke()
      }
    })
  })
  const mesh = (parent, geo, m, x = 0, y = 0, z = 0) => {
    const a = new T.Mesh(geo, m)
    a.position.set(x, y, z)
    a.castShadow = a.receiveShadow = true
    parent.add(a)
    return a
  }
  const box = (parent, w, h, d, m, x, y, z) => mesh(parent, new T.BoxGeometry(w, h, d), m, x, y, z)
  /** A long bar with softly rounded edges, lying from left to right. */
  const bar = (parent, w, h, d, r, m, x, y, z) => {
    const s = new T.Shape()
    s.moveTo(-d / 2 + r, -h / 2); s.lineTo(d / 2 - r, -h / 2); s.quadraticCurveTo(d / 2, -h / 2, d / 2, -h / 2 + r)
    s.lineTo(d / 2, h / 2 - r); s.quadraticCurveTo(d / 2, h / 2, d / 2 - r, h / 2); s.lineTo(-d / 2 + r, h / 2)
    s.quadraticCurveTo(-d / 2, h / 2, -d / 2, h / 2 - r); s.lineTo(-d / 2, -h / 2 + r); s.quadraticCurveTo(-d / 2, -h / 2, -d / 2 + r, -h / 2)
    const g = new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 6 })
    g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2)
    return mesh(parent, g, m, x, y, z)
  }
  const spot = new T.Object3D()
  const put = (many, i, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0) => {
    spot.position.set(x, y, z); spot.rotation.set(rx, ry, 0); spot.scale.set(sx, sy, sz); spot.updateMatrix()
    many.setMatrixAt(i, spot.matrix)
  }
  const shade = new T.Color()
  const instances = (parent, geo, m, n) => {
    const a = new T.InstancedMesh(geo, m, Math.max(1, n))
    a.castShadow = a.receiveShadow = true
    a.frustumCulled = false
    parent.add(a)
    return a
  }

  // Keys hang from their far end, where they turn.
  function keyShape(w, l, r, h, bevel) {
    const s = new T.Shape(), x = w / 2 - bevel, a = bevel, b = l - bevel
    s.moveTo(-x, a); s.lineTo(x, a); s.lineTo(x, b - r); s.quadraticCurveTo(x, b, x - r, b); s.lineTo(-x + r, b); s.quadraticCurveTo(-x, b, -x, b - r); s.lineTo(-x, a)
    const g = new T.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 5 })
    g.rotateX(Math.PI / 2)
    g.translate(0, -bevel, 0)
    return g
  }
  /** Paints a shape's corners, so each edge shows where one part ends and the next begins. */
  function painted(g, tone) {
    const at = g.attributes.position, c = new Float32Array(at.count * 3)
    for (let i = 0; i < at.count; i++) c.fill(tone(at.getX(i), at.getY(i), at.getZ(i)), i * 3, i * 3 + 3)
    g.setAttribute('color', new T.BufferAttribute(c, 3))
    return g
  }
  /** A white key, cut away beside the black keys it lies next to. */
  function whiteShape(left, right) {
    const bevel = 0.05, half = 0.47 - bevel, tail = 0.5 - KEY.blackWide / 2 - 0.05 - bevel, r = 0.1
    const a = bevel, notch = KEY.black + 0.07 + bevel, b = KEY.long - bevel
    const s = new T.Shape()
    s.moveTo(left ? -tail : -half, a); s.lineTo(right ? tail : half, a)
    if (right) { s.lineTo(tail, notch); s.lineTo(half, notch) }
    s.lineTo(half, b - r); s.quadraticCurveTo(half, b, half - r, b); s.lineTo(-half + r, b); s.quadraticCurveTo(-half, b, -half, b - r)
    if (left) { s.lineTo(-half, notch); s.lineTo(-tail, notch) }
    s.closePath()
    const g = new T.ExtrudeGeometry(s, { depth: KEY.lip - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 6 })
    g.rotateX(Math.PI / 2)
    g.translate(0, -bevel, 0)
    return painted(g, (x, y, z) => {
      const deep = z < KEY.black ? 0.7 + 0.24 * (z / KEY.black) : 0.94 + 0.06 * ((z - KEY.black) / (KEY.long - KEY.black))
      if (y > -0.004) return deep
      if (z > KEY.long - 0.06) return y > -0.1 ? 0.8 : 0.5
      return deep * (y > -0.06 ? 0.42 : 0.1)
    })
  }
  const whiteKeys = new Map()
  const whiteKey = (left, right) => {
    const id = `${left}${right}`
    if (!whiteKeys.has(id)) whiteKeys.set(id, whiteShape(left, right))
    return whiteKeys.get(id)
  }
  // Narrower at the top than at its foot, with a front that slopes back, as real sharps are.
  const blackKey = keyShape(KEY.blackWide, KEY.black, 0.1, KEY.blackHigh + 0.4, 0.075).translate(0, KEY.blackHigh, 0)
  {
    const at = blackKey.attributes.position
    for (let i = 0; i < at.count; i++) {
      const up = clamp(at.getY(i) / KEY.blackHigh, 0, 1)
      at.setX(i, at.getX(i) * (1 - 0.2 * up))
      if (at.getZ(i) > KEY.black / 2) at.setZ(i, at.getZ(i) - 0.42 * up)
    }
    blackKey.computeVertexNormals()
    painted(blackKey, (x, y) => (y > KEY.blackHigh - 0.004 ? 1.5 : y > KEY.blackHigh - 0.09 ? 3.4 : 0.55))
  }
  const ivory = mat(0xffffff, 0.16, 0, { vertexColors: true }), ebony = mat(0xffffff, 0.34, 0.1, { vertexColors: true })
  const IVORY = new T.Color(0xf1ede5), EBONY = new T.Color(0x121111)

  /* ---------- light over the instrument ---------- */

  const MOST = 72
  const glowGeo = new T.InstancedBufferGeometry()
  glowGeo.setAttribute('position', new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 0, 1, 0.5, 0, 1], 3))
  glowGeo.setIndex([0, 1, 2, 2, 1, 3])
  const placeOfGlow = new T.InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  const colorOfGlow = new T.InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  const highOfGlow = new T.InstancedBufferAttribute(new Float32Array(MOST), 1)
  glowGeo.setAttribute('spot', placeOfGlow); glowGeo.setAttribute('tint', colorOfGlow); glowGeo.setAttribute('high', highOfGlow)
  const glowMat = new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    vertexShader: `attribute vec4 spot; attribute vec4 tint; attribute float high; varying vec2 vAt; varying vec4 vTint; varying float vZ; varying float vLong;
      void main(){ vAt=vec2(position.x*2.,position.z); vTint=tint; vLong=spot.w-spot.z; vZ=mix(spot.z,spot.w,position.z);
      gl_Position=projectionMatrix*viewMatrix*vec4(spot.x+position.x*spot.y,high,vZ,1.); }`,
    fragmentShader: `varying vec2 vAt; varying vec4 vTint; varying float vZ; varying float vLong;
      void main(){ float x=abs(vAt.x); float core=smoothstep(.34,.2,x); float halo=pow(max(0.,1.-x),2.4);
      float d=min(vAt.y,1.-vAt.y)*vLong; float end=smoothstep(0.,.9,d); float far=smoothstep(-34.,-7.,vZ);
      gl_FragColor=vec4(vTint.rgb*(core*.62+halo*.5)+vec3(core*.16*vTint.a),1.)*vTint.a*end*far; }`
  })
  const glow = new T.Mesh(glowGeo, glowMat)
  glow.frustumCulled = false
  glow.renderOrder = 9
  scene.add(glow)

  /* ---------- the instrument, made again when its width changes ---------- */

  let range = { first: 36, last: 84 }
  let W = 29
  let bench = null
  let bodies = {}
  let kind = 'grand', tint = new T.Color('#ffb85c')
  /** midi → where it is, and how it stands now. */
  const keys = new Map()

  function free(group) {
    group?.traverse((o) => { o.geometry && o.geometry !== blackKey && ![...whiteKeys.values()].includes(o.geometry) && o.geometry.dispose(); o.dispose?.() })
    group?.removeFromParent()
  }
  function build() {
    free(bench)
    Object.values(bodies).forEach((b) => free(b.group))
    bodies = {}
    keys.clear()
    bench = new T.Group()
    scene.add(bench)
    W = whitesIn(range)
    // Each kind of key is one drawing, used again: four white ones by where they are cut, and the black.
    const kinds = new Map()
    for (let midi = range.first; midi <= range.last; midi++) {
      const black = isBlack(midi), n = placeOf(midi, range.first)
      const shape = black ? blackKey : whiteKey(midi > range.first && isBlack(midi - 1), midi < range.last && isBlack(midi + 1))
      if (!kinds.has(shape)) kinds.set(shape, [])
      const all = kinds.get(shape)
      // No two pieces of ivory are quite the same.
      const tone = black ? 1 : 1 - (((midi * 7919) % 13) / 13) * 0.05
      const k = { midi, black, tone, mesh: null, i: all.length, x: black ? n : n + 0.5, down: 0, glow: 0, by: new Map(), color: new T.Color(), at: 0 }
      all.push(k)
      keys.set(midi, k)
    }
    for (const [shape, all] of kinds) {
      const many = instances(bench, shape, shape === blackKey ? ebony : ivory, all.length)
      for (const k of all) { k.mesh = many; stand(k) }
    }
    const mid = W / 2, all = W + KEY.cheek * 2
    // The bed below the keys, the slip in front of them, and the blocks at either end.
    box(bench, W, 0.3, KEY.long + 1, blackFelt, mid, -KEY.lip - 0.5, -KEY.long / 2)
    bar(bench, all, 0.9, 0.55, 0.16, lacquer, mid, -KEY.lip - 0.12, 0.42)
    for (const s of [-1, 1]) {
      const x = s < 0 ? -KEY.cheek / 2 : W + KEY.cheek / 2
      bar(bench, KEY.cheek - 0.04, 2.1, KEY.long + 1.3, 0.3, lacquer, x, -0.45, -KEY.long / 2 + 0.05)
    }
    box(bench, W, 0.16, 0.22, felt, mid, 0.02, -KEY.long + 0.02)
    key.position.set(mid - 14, 30, 10)
    key.target.position.set(mid, 0, -9)
    rim.position.set(mid + 22, 12, -40)
    rim.target.position.set(mid, 0, -6)
    const c = key.shadow.camera
    c.left = -W / 2 - 6; c.right = W / 2 + 6; c.top = 22; c.bottom = -14; c.near = 2; c.far = 80
    c.updateProjectionMatrix()
    dress()
  }

  function board(group, m, name, ink) {
    const mid = W / 2
    const g = new T.Group()
    g.position.set(mid, 0.9, -KEY.long - 0.42)
    g.rotation.x = -0.24
    group.add(g)
    bar(g, W + KEY.cheek * 2, 2.6, 0.5, 0.2, m, 0, 0, 0)
    const label = texture(1024, 160, (c, w, h) => {
      c.clearRect(0, 0, w, h)
      c.textAlign = 'center'; c.textBaseline = 'middle'
      c.font = '600 104px Manrope, Arial'
      c.letterSpacing = '30px'
      const gold = c.createLinearGradient(0, 24, 0, h - 24)
      gold.addColorStop(0, ink[0]); gold.addColorStop(0.5, ink[1]); gold.addColorStop(1, ink[2])
      c.fillStyle = gold
      c.fillText(name, w / 2 + 15, h / 2)
    })
    label.anisotropy = 8
    const wide = clamp(W * 0.23, 6, 9.5)
    const a = new T.Mesh(new T.PlaneGeometry(wide, wide * 0.156), new T.MeshBasicMaterial({ map: label, transparent: true, depthWrite: false, toneMapped: false }))
    a.position.set(0, 0.12, 0.262)
    g.add(a)
  }

  const make = {
    grand() {
      const group = new T.Group(), mid = W / 2, all = W + KEY.cheek * 2, far = -74
      board(group, lacquer, 'LEVORA', ['#ffe9b8', '#e5b35a', '#8f6124'])
      const planks = wood.map
      planks.wrapS = planks.wrapT = T.RepeatWrapping
      const floor = box(group, all, 0.3, 66, wood, mid, -2.6, far / 2 - 5)
      floor.castShadow = false
      // The iron plate: a solid head that holds the pins, then ribs with the soundboard showing between.
      bar(group, all, 0.7, 5.4, 0.22, iron, mid, -0.55, -12.1)
      bar(group, all, 0.75, 0.6, 0.24, iron, mid, 0.05, -15.3)
      const ribs = [0.2, W * 0.28, W * 0.52, W * 0.76, W - 0.2]
      for (const x of ribs) bar(group, 0.62, 0.8, 60, 0.2, iron, x, 0.28, -45)
      for (const s of [-1, 1]) bar(group, 1.1, 3.6, 70, 0.35, lacquer, s < 0 ? -KEY.cheek + 0.55 : W + KEY.cheek - 0.55, 0.1, -43)
      const list = [...keys.values()]
      const lone = (m) => (m < 32 ? 1 : m < 46 ? 2 : 3)
      const count = list.reduce((n, k) => n + lone(k.midi), 0)
      const strings = instances(group, new T.BoxGeometry(1, 1, 1), steel, count)
      strings.castShadow = false
      // A tuning pin: a round foot in its hole, turns of wire round it, and a square head for the key.
      const nickel = mat(0xd2d6de, 0.24, 0.68)
      const holes = instances(group, new T.CylinderGeometry(0.215, 0.215, 0.03, 18), mat(0x1c0f06, 0.9), count)
      const shafts = instances(group, new T.CylinderGeometry(0.115, 0.115, 0.62, 16), nickel, count)
      const coils = instances(group, new T.CylinderGeometry(0.165, 0.165, 0.2, 18), mat(0xffffff, 0.38, 0.5), count)
      const pins = instances(group, new T.CylinderGeometry(0.105, 0.15, 0.42, 4).toNonIndexed(), nickel, count)
      pins.geometry.computeVertexNormals()
      const leads = instances(group, new T.BoxGeometry(1, 1, 1), steel, count)
      holes.castShadow = leads.castShadow = false
      // A damper: pale felt on the strings, a lacquered block on it, and its screw.
      const dampers = instances(group, new T.BoxGeometry(0.27, 0.36, 2.35), mat(0xffffff, 0.95), list.length)
      const heads = instances(group, painted(keyShape(0.37, 2.15, 0.08, 0.5, 0.075).translate(0, 0.25, -1.075), (x, y) => (y > 0.246 ? 1.5 : y > 0.16 ? 4.2 : 0.7)), mat(0x1a1716, 0.24, 0.25, { vertexColors: true }), list.length)
      const screws = instances(group, new T.CylinderGeometry(0.075, 0.075, 0.05, 14), mat(0xe0b060, 0.3, 0.6), list.length)
      const CREAM = new T.Color(0xe9dcc4)
      const wires = new Map(), tuned = []
      let n = 0
      list.forEach((k, i) => {
        const x = stringX(k.midi, range, W)
        const own = []
        const c = lone(k.midi)
        for (let s = 0; s < c; s++, n++) {
          const sx = x + (s - (c - 1) / 2) * 0.115
          const thick = c === 1 ? 0.13 : c === 2 ? 0.085 : 0.042
          put(strings, n, sx, 0.5, -45, thick, thick, 62)
          strings.setColorAt(n, shade.set(c < 3 ? 0xb5672f : 0xb9b4ac))
          // Its pins stand one behind another, each clear of the next.
          const px = x + (s - (c - 1) / 2) * 0.16, pz = -10.45 - (k.midi % 2) * 0.62 - (c === 1 ? 1 : s) * 1.32
          tuned.push([px, pz])
          put(holes, n, px, -0.19, pz)
          put(shafts, n, px, 0.1, pz)
          put(coils, n, px, 0.06, pz)
          coils.setColorAt(n, shade.set(c < 3 ? 0xc27a3f : 0xc8c4bc))
          const dx = sx - px, dz = -15.2 - pz
          put(leads, n, px + dx / 2, 0.3, pz + dz / 2, Math.min(thick, 0.06), Math.min(thick, 0.06), Math.hypot(dx, dz), 0, Math.atan2(dx, dz))
          leads.setColorAt(n, shade.set(c < 3 ? 0xb5672f : 0xb9b4ac))
          own.push({ n, x: sx, thick, base: c < 3 ? 0xb5672f : 0xb9b4ac })
        }
        wires.set(k.midi, { own, i, x })
      })
      const lift = (k, w) => {
        const up = Math.max(k.down, held) * 0.55
        put(dampers, w.i, w.x, 0.74 + up, -19)
        put(heads, w.i, w.x, 1.15 + up, -19)
        put(screws, w.i, w.x, 1.42 + up, -18.6)
        dampers.setColorAt(w.i, shade.copy(CREAM).lerp(k.color, Math.min(1, k.glow * 1.4)).multiplyScalar(1 + k.glow * 0.8))
        for (const m of [dampers, heads, screws]) m.instanceMatrix.needsUpdate = true
        dampers.instanceColor.needsUpdate = true
      }
      return {
        group,
        dampers() {
          for (const k of list) lift(k, wires.get(k.midi))
        },
        pins() {
          tuned.forEach(([x, z], i) => put(pins, i, x, 0.6, z, 1, 1, 1, 0, 0.5 * Math.sin(i * 2.4) - turned * 1.9))
          pins.instanceMatrix.needsUpdate = true
        },
        show(k, now) {
          const w = wires.get(k.midi)
          const hum = calm ? 0 : k.glow * 0.075 * Math.abs(Math.sin(now * 0.05 + k.midi))
          for (const s of w.own) {
            put(strings, s.n, s.x, 0.5, -45, s.thick * (1 + k.glow * 0.9) + hum, s.thick, 62)
            strings.setColorAt(s.n, shade.set(s.base).lerp(k.color, Math.min(1, k.glow * 2.2)).multiplyScalar(1 + k.glow * 2.2))
          }
          lift(k, w)
          strings.instanceMatrix.needsUpdate = strings.instanceColor.needsUpdate = true
        }
      }
    },

    organ() {
      const group = new T.Group(), mid = W / 2, all = W + KEY.cheek * 2
      const walnut = mat(0x8b8c90, 0.3, 0.05, { map: wood.map })
      board(group, walnut, 'LEVORA', ['#fff0c8', '#e9bd6c', '#a87a35'])
      const desk = new T.Group()
      desk.position.set(mid, ORGAN.y, ORGAN.z)
      desk.rotation.x = ORGAN.tilt
      group.add(desk)
      bar(desk, all, 0.6, 5.6, 0.2, walnut, 0, 0, 0)
      const places = organTabs(W)
      const slot = instances(desk, new T.BoxGeometry(1, 0.1, 1), blackFelt, places.length)
      const tabs = instances(desk, keyShape(1, 1, 0.12, 0.3, 0.05).translate(0, 0, -0.5), mat(0xffffff, 0.24), places.length)
      const inks = [0xe9a83c, 0xe9a83c, 0xf6f0e2, 0xf6f0e2, 0xc23a24, 0xf6f0e2, 0xc23a24, 0xc23a24, 0xf6f0e2, 0xe9a83c]
      places.forEach((p, i) => put(slot, i, p.x, 0.3, p.z, p.wide * 1.07, 1, p.deep * 1.05))
      const pull = () => {
        places.forEach((p, i) => {
          const on = panelNow[i] > 0.5
          put(tabs, i, p.x, on ? 0.56 : 0.72, p.z, p.wide, 1, p.deep, on ? 0.1 : -0.1)
          tabs.setColorAt(i, shade.set(inks[i]).multiplyScalar(on ? 1.15 : 0.13))
        })
        tabs.instanceMatrix.needsUpdate = tabs.instanceColor.needsUpdate = true
      }
      bar(group, all, 3.4, 1.4, 0.3, walnut, mid, 1.0, -15.4)
      box(group, all, 34, 0.5, mat(0x1b100a, 0.8), mid, 14, -26)
      const tin = mat(0xffffff, 0.2, 0.95)
      const list = [...keys.values()]
      const pipes = instances(group, new T.CylinderGeometry(1, 1, 1, 28), tin, list.length)
      const mouths = instances(group, new T.BoxGeometry(1, 1, 1), mat(0x080605, 0.9), list.length)
      const lips = instances(group, new T.CylinderGeometry(1, 1, 1, 24), mat(0xe2a94f, 0.25, 0.9), list.length)
      const stands = new Map()
      list.forEach((k, i) => {
        const back = i % 2, x = ((i + 0.5) / list.length) * (W + 0.6) - 0.3
        const near = Math.abs((i + 0.5) / list.length - 0.5) * 2
        // Tallest at the ends and in the middle, as organ fronts are built.
        const tall = 9 + 9 * Math.pow(Math.abs(Math.cos(near * Math.PI)), 1.4) + back * 3.4
        const r = Math.min(0.5, (W / list.length) * 0.86), z = -18.4 - back * 1.35
        put(pipes, i, x, 1.6 + tall / 2, z, r, tall, r)
        pipes.setColorAt(i, shade.set(0xc9c3b8))
        put(mouths, i, x, 4.6 + back * 1.5, z + r * 0.82, r * 1.05, 0.62, r * 0.5)
        put(lips, i, x, 1.6 + tall, z, r * 1.06, 0.3, r * 1.06)
        stands.set(k.midi, i)
      })
      return {
        group,
        panel: pull,
        show(k) {
          pipes.setColorAt(stands.get(k.midi), shade.set(0xc9c3b8).lerp(k.color, Math.min(1, k.glow * 1.1)).multiplyScalar(1 + k.glow * 2.2))
          pipes.instanceColor.needsUpdate = true
        }
      }
    },

    synth() {
      const group = new T.Group(), mid = W / 2, all = W + KEY.cheek * 2
      const metal = mat(0x50545e, 0.44, 0.7), ink = tint.clone()
      board(group, metal, 'LEVORA', ['#fff', '#e8e4de', '#b9b2a8'])
      const top = new T.Group()
      top.position.set(mid, SYNTH.y, SYNTH.z)
      top.rotation.x = SYNTH.tilt
      group.add(top)
      bar(top, all, 1.1, 11.6, 0.28, metal, 0, 0, 0)
      for (const s of [-1, 1]) bar(top, 0.5, 1.5, 11.9, 0.2, mat(0xa3a4a8, 0.38, 0.05, { map: wood.map }), s * (all / 2 - 0.25), 0.08, 0)
      const { wide, dials, buttons } = synthSpots(W)
      const face = texture(1024, 420, (c, w, h) => {
        c.fillStyle = '#04060a'; c.fillRect(0, 0, w, h)
        const rgb = `#${ink.getHexString()}`
        for (let s = 0; s < 7; s++) {
          c.strokeStyle = rgb; c.globalAlpha = 0.16 + s * 0.13; c.lineWidth = s === 6 ? 7 : 3
          c.beginPath()
          for (let x = 0; x <= w; x += 6) c.lineTo(x, h / 2 + Math.sin(x * 0.0125 + s * 0.42) * (38 + s * 14) * Math.sin((x / w) * Math.PI))
          c.stroke()
        }
      })
      const glass = box(top, wide, 0.12, 5.2, new T.MeshBasicMaterial({ map: face, toneMapped: false }), 0, 0.6, -0.4)
      glass.castShadow = false
      bar(top, wide + 0.5, 0.16, 5.7, 0.07, mat(0x050506, 0.2, 0.4), 0, 0.55, -0.4)
      const knobs = instances(top, new T.CylinderGeometry(0.86, 1, 0.95, 40), mat(0x2a2c33, 0.32, 0.6), dials.length)
      const marks = instances(top, new T.BoxGeometry(0.13, 0.06, 0.5).translate(0, 0, -0.52), new T.MeshBasicMaterial({ color: ink, toneMapped: false }), dials.length)
      // A ring of lamps round each knob, lit as far as it is turned.
      const LAMPS = 15
      const lamps = instances(top, new T.CylinderGeometry(0.07, 0.07, 0.06, 10), new T.MeshBasicMaterial({ toneMapped: false }), dials.length * LAMPS)
      const steps = instances(top, new T.BoxGeometry(1, 0.26, 1.05), new T.MeshBasicMaterial({ toneMapped: false }), buttons.length)
      const angle = (v) => (1.5 * v - 0.75) * Math.PI
      dials.forEach((d, i) => {
        put(knobs, i, d.x, 0.95, d.z, d.r, 1, d.r)
        for (let n = 0; n < LAMPS; n++) {
          const t = angle(n / (LAMPS - 1))
          put(lamps, i * LAMPS + n, d.x + Math.sin(t) * d.r * 1.3, 0.6, d.z - Math.cos(t) * d.r * 1.3)
        }
      })
      const pull = () => {
        dials.forEach((d, i) => {
          const v = panelNow[i] ?? 0
          put(marks, i, d.x, 1.45, d.z, d.r, 1, d.r, 0, -angle(v))
          for (let n = 0; n < LAMPS; n++) lamps.setColorAt(i * LAMPS + n, shade.copy(ink).multiplyScalar(v > 0.005 && n / (LAMPS - 1) <= v + 0.02 ? 1 : 0.1))
        })
        buttons.forEach((b, i) => {
          const on = panelNow[dials.length + i] > 0.5
          put(steps, i, b.x, on ? 0.6 : 0.66, b.z, b.wide)
          steps.setColorAt(i, shade.copy(ink).multiplyScalar(on ? 1 : 0.1))
        })
        marks.instanceMatrix.needsUpdate = steps.instanceMatrix.needsUpdate = lamps.instanceColor.needsUpdate = steps.instanceColor.needsUpdate = true
      }
      // A wall of light behind it, one column for each key.
      const list = [...keys.values()]
      const wall = instances(group, new T.BoxGeometry(1, 1, 0.3), new T.MeshBasicMaterial({ toneMapped: false }), list.length)
      wall.castShadow = false
      const slim = (all / list.length) * 0.62
      const rest = (i) => shade.copy(ink).multiplyScalar(0.05 + 0.045 * Math.sin(i * 0.55) ** 2)
      const stand2 = (k, i) => put(wall, i, -KEY.cheek + ((i + 0.5) / list.length) * all, 0.5 + (9 + k.glow * 9) / 2, -24, slim, 9 + k.glow * 9, 1)
      list.forEach((k, i) => { stand2(k, i); wall.setColorAt(i, rest(i)) })
      const spotsOf = new Map(list.map((k, i) => [k.midi, i]))
      return {
        group,
        panel: pull,
        show(k) {
          const i = spotsOf.get(k.midi)
          stand2(k, i)
          wall.setColorAt(i, rest(i).lerp(k.color, Math.min(1, k.glow)))
          wall.instanceMatrix.needsUpdate = wall.instanceColor.needsUpdate = true
        }
      }
    }
  }
  function dress() {
    const name = kind === 'synth' ? `synth${tint.getHexString()}` : kind
    for (const [n, b] of Object.entries(bodies)) {
      b.group.visible = n === name
      // Only the synth in use is kept: each has a color of its own.
      if (n !== name && n.startsWith('synth')) { free(b.group); delete bodies[n] }
    }
    if (!bodies[name]) {
      bodies[name] = make[kind]()
      scene.add(bodies[name].group)
    }
    shown = bodies[name]
    keys.forEach((k) => shown.show(k, 0))
    shown.dampers?.()
    shown.pins?.()
    shown.panel?.()
    renderer.shadowMap.needsUpdate = true
    refresh()
  }
  let shown = null
  /** The pedal, now and where it is going, and the turn of the pins. */
  let held = 0, foot = 0, turned = 0
  /** Every tab, knob and button of the panel behind the keys, 0–1. */
  let panelNow = []

  /* ---------- movement ---------- */

  function stand(k) {
    const m = k.mesh
    put(m, k.i, k.x, 0, -KEY.long, 1, 1, 1, k.down * (k.black ? 0.085 : 0.062))
    const base = k.black ? EBONY : IVORY
    m.setColorAt(k.i, shade.copy(base).multiplyScalar(k.tone).lerp(k.color, Math.min(1, k.glow * 1.25)).multiplyScalar(1 + k.glow * (k.black ? 0.9 : 0.35)))
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true
  }
  let ribbons = []
  let size = { w: 1, h: 1 }
  let sharp = ratio
  let frame = 0, last = 0, slow = 0, seenFrames = 0, gone = false
  const SPEED = 0.017
  function paintGlow(now) {
    let n = 0
    const add = (x, wide, from, to, high, color, a) => {
      if (n >= MOST) return
      placeOfGlow.setXYZW(n, x, wide, from, to)
      colorOfGlow.setXYZW(n, color.r, color.g, color.b, a)
      highOfGlow.setX(n++, high)
    }
    ribbons = ribbons.filter((r) => r.to === 0 || (now - r.to) * SPEED < 34)
    for (let i = ribbons.length - 1; i >= 0; i--) {
      const r = ribbons[i]
      const head = -KEY.long - 0.6 - Math.min(34, (now - r.from) * SPEED), tail = -KEY.long - 0.6 - (r.to ? (now - r.to) * SPEED : 0)
      add(r.x, r.black ? 1.5 : 1.9, head, tail, 2.1, r.color, 0.35 + r.power * 0.6)
    }
    // A pool of light on each key that is down.
    for (const k of keys.values()) if (k.glow > 0.03) add(k.x, k.black ? 2.2 : 3, -KEY.long - 0.4, k.black ? -KEY.long + KEY.black + 0.7 : 0.7, k.black ? 0.7 : 0.05, k.color, k.glow * 0.4)
    glowGeo.instanceCount = n
    glow.visible = n > 0
    for (const a of [placeOfGlow, colorOfGlow, highOfGlow]) a.needsUpdate = true
  }
  function draw(now) {
    frame = 0
    if (gone) return
    const dt = last ? now - last : 16
    // Too slow for this computer: draw less, and in the end not at all.
    if (last && dt < 250) {
      seenFrames++
      slow += dt
      if (seenFrames >= 45) {
        if (slow / seenFrames > 36) {
          if (sharp > 0.75) { sharp = sharp > 1 ? 1 : 0.7; resize() } else { gone = true; return onLost() }
        }
        seenFrames = slow = 0
      }
    }
    const step = Math.min(50, dt)
    let moving = false
    if (held !== foot) {
      held += (foot - held) * (1 - Math.exp(-step / 28))
      if (Math.abs(held - foot) < 0.01) held = foot
      shown?.dampers?.()
      moving = true
    }
    for (const k of keys.values()) {
      const top = [...k.by.values()].pop()
      const down = top ? 1 : 0
      const want = top ? top.strength * (0.55 + 0.45 * Math.exp(-(now - top.at) / 900)) : 0
      if (k.down === down && !top && k.glow === 0) continue
      k.down += (down - k.down) * (1 - Math.exp(-step / (down ? 14 : 34)))
      if (Math.abs(k.down - down) < 0.01) k.down = down
      k.glow += (want - k.glow) * (1 - Math.exp(-step / (want > k.glow ? 10 : 150)))
      if (!top && k.glow < 0.01) k.glow = 0
      if (top) k.color.copy(top.color)
      stand(k)
      shown?.show(k, now)
      moving = true
    }
    paintGlow(now)
    renderer.render(scene, camera)
    if (moving || ribbons.length) { last = now; frame = requestAnimationFrame(draw) } else { last = 0; seenFrames = slow = 0 }
  }
  function refresh() { if (!frame && !gone) frame = requestAnimationFrame(draw) }
  function resize() {
    renderer.setPixelRatio(sharp)
    renderer.setSize(size.w, size.h, false)
  }
  canvas.addEventListener('webglcontextlost', () => { gone = true; onLost() })

  return {
    size(w, h, next, view) {
      if (w < 2 || h < 2) return
      const again = !bench || next.first !== range.first || next.last !== range.last
      size = { w, h }
      range = next
      if (again) { ribbons = []; build() }
      resize()
      camera.fov = (Math.atan(view.tanV) * 360) / Math.PI
      camera.aspect = view.aspect
      camera.position.set(...view.eye)
      camera.rotation.set(-view.pitch, 0, 0)
      camera.updateProjectionMatrix()
      const reach = Math.hypot(view.eye[1], view.eye[2])
      scene.fog.near = reach + 24
      scene.fog.far = reach + 66
      refresh()
    },
    body(next, color) {
      const same = next === kind && (next !== 'synth' || tint.getHexString() === new T.Color(color).getHexString())
      kind = next
      tint.set(color)
      if (bench && !same) dress()
    },
    light(midi, color, on, strength, who) {
      const k = keys.get(midi), now = performance.now()
      for (const r of ribbons) if (r.midi === midi && r.who === who && !r.to) r.to = now
      if (!k) return
      if (on) {
        const c = new T.Color(color), power = clamp(strength, 0.15, 1)
        k.by.delete(who)
        k.by.set(who, { color: c, strength: 0.4 + power * 0.6, at: now })
        if (!calm) {
          ribbons.push({ midi, who, x: k.x, black: k.black, color: c, power, from: now, to: 0 })
          if (ribbons.length > 48) ribbons.shift()
        }
      } else k.by.delete(who)
      refresh()
    },
    panel(values) {
      panelNow = values
      shown?.panel?.()
      refresh()
    },
    inside(to, tune) {
      foot = clamp(to, 0, 1)
      if (turned !== tune) {
        turned = tune
        shown?.pins?.()
      }
      refresh()
    },
    clear(who) {
      const now = performance.now()
      for (const r of ribbons) if (r.who === who && !r.to) r.to = now
      keys.forEach((k) => k.by.delete(who))
      refresh()
    },
    dispose() {
      gone = true
      cancelAnimationFrame(frame)
      renderer.dispose()
    }
  }
}
