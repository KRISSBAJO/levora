import * as T from '../../../../website/assets/three.js'
import { noteX } from './saxView'

/**
 * The stage a horn is played on: its hall, lamps, beams, the notes to touch and
 * the sound that leaves its bell. The horn itself is given: saxScene.js builds
 * the saxophones and trumpetScene.js the trumpet.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
function dice(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
}
/** What every instrument here is made with: its metals, tubes and turnings, and the hall they shine in. */
export function workshop() {
  function texture(w, h, paint, color = true) {
    const c = new OffscreenCanvas(w, h)
    paint(c.getContext('2d'), w, h)
    const t = new T.CanvasTexture(c)
    if (color) t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
    return t
  }
  // A dark hall with long lamps: what polished brass shows is mostly the room.
  const hall = texture(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#3c3550'); g.addColorStop(0.42, '#14111c'); g.addColorStop(0.55, '#0a080d'); g.addColorStop(1, '#1b0f22')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.filter = 'blur(5px)'
    for (const [x, y, a, b, color] of [[30, 78, 190, 26, '#ffe2b4'], [250, 36, 240, 24, '#fff'], [540, 104, 150, 20, '#ffc98a'], [720, 52, 230, 24, '#fff6e8'], [960, 120, 40, 120, '#8f6bff'], [170, 210, 9, 120, '#7fd8ff'], [470, 190, 9, 110, '#fff'], [0, 330, 1024, 8, '#4a2b7a'], [560, 372, 330, 16, '#3a4fb8']]) { c.fillStyle = color; c.fillRect(x, y, a, b) }
    // Straight ahead of the player: soft windows with dark between them, so round metal reads as round.
    c.filter = 'blur(10px)'
    const front = c.createLinearGradient(0, 130, 0, 350)
    for (const [at, color] of [[0, '#0000'], [0.12, '#fff4de'], [0.24, '#6a5340'], [0.4, '#1a1420'], [0.62, '#2a2140'], [0.8, '#5f6fd8'], [1, '#0000']]) front.addColorStop(at, color)
    c.fillStyle = front; c.fillRect(640, 130, 260, 220)
  })
  hall.mapping = T.EquirectangularReflectionMapping
  /** Leaves and the maker's name, cut into the bell: lines are low, so light catches their edges. */
  const engraving = (ground, line, where, mirrored, wide = 1.12) => { const t = texture(2048, 2048, (c, w, h) => {
    c.fillStyle = ground; c.fillRect(0, 0, w, h)
    const r = dice(77)
    c.strokeStyle = c.fillStyle = line; c.lineCap = 'round'
    const leaf = (x, y, a, s) => {
      c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s)
      c.lineWidth = 2.2; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(26, -20, 58, 0); c.quadraticCurveTo(26, 20, 0, 0); c.moveTo(4, 0); c.lineTo(50, 0)
      for (let i = 1; i < 5; i++) { c.moveTo(i * 10, 0); c.lineTo(i * 10 + 7, -8); c.moveTo(i * 10, 0); c.lineTo(i * 10 + 7, 8) }
      c.stroke(); c.restore()
    }
    {
      const cx = w * where, cy = h * 0.5
      c.font = '750 210px Manrope, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.save(); c.translate(cx, cy); c.scale(wide, 1); c.fillText('Levora', 0, 0); c.restore()
      c.save(); c.translate(cx, 0); c.scale(Math.min(1, wide * 1.2), 1); c.translate(-cx, 0)
      for (const way of [-1, 1]) for (const up of [-1, 1]) {
        c.lineWidth = 4; c.beginPath()
        let px = cx + way * 20, py = cy + up * 190
        c.moveTo(px, py)
        for (let i = 0; i < 46; i++) {
          const t = i / 45
          px = cx + way * (20 + 330 * t); py = cy + up * (190 + 50 * Math.sin(t * 7) + 20 * t)
          c.lineTo(px, py)
          if (i % 4 === 2) { leaf(px, py, (way < 0 ? Math.PI : 0) + (r() - 0.5) * 1.1 - 0.7 * up * way, 0.8 + r() * 0.4); leaf(px, py, (way < 0 ? Math.PI : 0) + 0.8 * up * way, 0.6 + r() * 0.3) }
        }
        c.stroke()
      }
      c.restore()
    }
  }); t.wrapS = t.wrapT = T.RepeatWrapping; if (mirrored) t.repeat.x = -1; else t.repeat.y = -1; t.offset.set(mirrored ? 1 : 0, 0.5); return t }
  const metal = (color, roughness, extra = {}) => new T.MeshStandardMaterial({ color, roughness, metalness: 1, ...extra })
  /** Lacquer with a line of light where it turns away, as on the kit. */
  function lacquer(b, extra = {}) {
    const m = new T.MeshPhysicalMaterial({ color: b.body, roughness: b.rough, metalness: 0.94, clearcoat: 1, clearcoatRoughness: 0.07, ...extra })
    m.onBeforeCompile = (s) => {
      s.uniforms.edgeA = { value: new T.Color(b.edge) }
      s.uniforms.edgeB = { value: new T.Color(b.edge2) }
      s.uniforms.live = live
      s.fragmentShader = 'uniform vec3 edgeA; uniform vec3 edgeB; uniform float live;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float turned = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 3.2);
        totalEmissiveRadiance += turned * mix(edgeB, edgeA, smoothstep(-.6, .6, normal.y)) * (.5 + live * 1.1);`)
    }
    return m
  }
  const live = { value: 0 }
  const mesh = (parent, geo, m, x = 0, y = 0, z = 0) => {
    const a = new T.Mesh(geo, m)
    a.position.set(x, y, z)
    a.castShadow = a.receiveShadow = true
    parent.add(a)
    return a
  }
  /** A round tube along a curve, its width given at each point. */
  function tube(curve, radius, along, around, from = 0, to = 1, lengthwise = false) {
    const pos = [], uv = [], at = []
    const normal = new T.Vector3(0, 0, 1), p = new T.Vector3(), t = new T.Vector3(), side = new T.Vector3(), n = new T.Vector3()
    for (let i = 0; i <= along; i++) {
      const u = mix(from, to, i / along)
      curve.getPointAt(clamp(u, 0, 1), p); curve.getTangentAt(clamp(u, 0, 1), t)
      side.crossVectors(t, normal).normalize(); n.crossVectors(side, t).normalize()
      normal.copy(n)
      const r = radius(u)
      for (let j = 0; j <= around; j++) {
        const a = (j / around) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
        pos.push(p.x + (n.x * c + side.x * s) * r, p.y + (n.y * c + side.y * s) * r, p.z + (n.z * c + side.z * s) * r)
        if (lengthwise) uv.push(i / along, j / around); else uv.push(j / around, i / along)
      }
    }
    for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j, b = a + around + 1
      at.push(a, a + 1, b, b, a + 1, b + 1)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(at)
    g.computeVertexNormals()
    // The seam, where the last side meets the first.
    const N = g.attributes.normal
    for (let i = 0; i <= along; i++) {
      const a = i * (around + 1), b = a + around
      const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1
      N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l)
    }
    return g
  }
  const Z = new T.Vector3(0, 0, 1), Y = new T.Vector3(0, 1, 0)
  /** Turned on a lathe, from its foot to its top, so the outside is outside. */
  const lathe = (points, n = 40) => { if (points[0][1] > points.at(-1)[1]) points = [...points].reverse(); const g = new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), n); g.rotateX(Math.PI / 2); return g }
  /** A thin bar from one place to another. */
  function bar(parent, a, b, r, m) {
    const d = b.clone().sub(a), g = new T.CylinderGeometry(r, r, d.length(), 14)
    const c = mesh(parent, g, m, ...a.clone().add(b).multiplyScalar(0.5).toArray())
    c.quaternion.setFromUnitVectors(Y, d.normalize())
    return c
  }
  return { texture, hall, live, metal, lacquer, mesh, tube, lathe, bar, engraving }
}

/** An instrument close enough to touch, lit like a stage. Draws only while something moves. */
export function mountWind(canvas, { calm, ratio, onLost }, design) {
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' })
  if (!context) return null
  const renderer = new T.WebGLRenderer({ canvas, context })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  scene.background = new T.Color(0x060509)
  const camera = new T.PerspectiveCamera(22, 1, 5, 200)

  const { texture, hall, ...tools } = workshop()
  const { live } = tools
  const Z = new T.Vector3(0, 0, 1)
  scene.environment = hall
  scene.environmentIntensity = 1.5
  const key = new T.DirectionalLight(0xfff1dc, 2.5)
  key.castShadow = true
  key.shadow.mapSize.set(4096, 2048)
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.02
  const rim = new T.DirectionalLight(0x7aa8ff, 1.7), under = new T.DirectionalLight(0xff7ad0, 0.7)
  const mouth = new T.PointLight(0xffffff, 0, 14, 1.7)
  const front = new T.DirectionalLight(0xffe6c4, 0.9)
  scene.add(key, key.target, rim, rim.target, under, under.target, front, front.target)

  const soft = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#fff'); g.addColorStop(0.2, '#ffffffb8'); g.addColorStop(0.5, '#ffffff36'); g.addColorStop(1, '#fff0')
    c.fillStyle = g; c.fillRect(0, 0, 128, 128)
  })
  /* ---------- state ---------- */

  let view = null, kind = design.first, gone = false, frame = 0, last = 0, horn = null
  const tint = new T.Color('#7fb4ff')
  let list = [], sounding = null, fingers = null
  let force = 0, air = 0, lifted = 0, since = 9
  let bellAt = null, move = () => false
  const beads = new T.Group()
  const back = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, opacity: 0.3, toneMapped: false }))
  back.position.z = -14
  const back2 = back.clone(); back2.material = back.material.clone(); back2.position.z = -13
  scene.add(back, back2, beads, mouth)
  // Beams from above the stage.
  const shaft = texture(64, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#ffffffd0'); g.addColorStop(0.5, '#ffffff42'); g.addColorStop(1, '#fff0')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'destination-in'
    const s = c.createLinearGradient(0, 0, w, 0)
    s.addColorStop(0, '#fff0'); s.addColorStop(0.5, '#fff'); s.addColorStop(1, '#fff0')
    c.fillStyle = s; c.fillRect(0, 0, w, h)
  })
  const beams = [0.1, 0.3, 0.52, 0.74, 0.93].map((at, i) => {
    const g = new T.PlaneGeometry(1, 1)
    g.translate(0, -0.5, 0)
    // Narrow where it leaves the lamp.
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) if (p.getY(k) > -0.1) p.setX(k, p.getX(k) * 0.16)
    const b = new T.Mesh(g, new T.MeshBasicMaterial({ map: shaft, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.1, toneMapped: false }))
    b.position.z = -9 - (i % 2) * 2
    Object.assign(b.userData, { at, lean: (0.5 - at) * 0.9, i })
    scene.add(b)
    return b
  })
  // Rings of sound that leave the bell.
  const ringTexture = texture(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 84, 128, 128, 126)
    g.addColorStop(0, '#fff0'); g.addColorStop(0.62, '#ffffffc8'); g.addColorStop(0.78, '#ffffff66'); g.addColorStop(1, '#fff0')
    c.fillStyle = g; c.fillRect(0, 0, 256, 256)
  })
  const rings = Array.from({ length: 7 }, () => {
    const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: ringTexture, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false }))
    m.userData.age = 9
    scene.add(m)
    return m
  })
  let nextRing = 0, ringWait = 0
  const DUST = 260
  const dustAt = new Float32Array(DUST * 3).fill(-99), dustColor = new Float32Array(DUST * 3)
  const dustLife = Array.from({ length: DUST }, () => ({ age: 9, life: 1, v: new T.Vector3() }))
  const dustGeo = new T.BufferGeometry()
  dustGeo.setAttribute('position', new T.BufferAttribute(dustAt, 3)); dustGeo.setAttribute('color', new T.BufferAttribute(dustColor, 3))
  const dust = new T.Points(dustGeo, new T.PointsMaterial({ size: 0.26, map: soft, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }))
  dust.frustumCulled = false
  scene.add(dust)
  let nextDust = 0, dustWait = 0
  const glowMesh = (size, opacity) => new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map: soft, transparent: true, opacity, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, toneMapped: false }))
  const lamp = glowMesh(3.6, 0), bellLight = glowMesh(1, 0)
  lamp.renderOrder = 6; bellLight.renderOrder = 3
  scene.add(lamp, bellLight)

  /* ---------- building ---------- */

  function build() {
    if (horn) { scene.remove(horn); horn.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.emissiveMap?.dispose(); o.material?.dispose() }) }
    const made = design.build(tools, kind, view)
    horn = made.horn; bellAt = made.bell; move = made.move
    scene.add(horn)
    // It leans about where its weight is.
    const c = new T.Vector3(mix(view.left, view.right, 0.45), view.axis + 0.6 * view.scale, 0)
    horn.children.forEach((o) => o.position.sub(c))
    horn.position.copy(c)
    made.parts.forEach((p) => p.home?.sub(c))
    horn.userData.home = c
    lamp.scale.setScalar(view.scale)
    press(1)
    renderer.shadowMap.needsUpdate = true
    putBeads()
  }
  /** Moves every key toward where the fingers want it. True while something still moves. */
  const press = (dt) => move(dt, { on: sounding !== null, fingers, tint, force, scale: view.scale })
  function putBeads() {
    for (const o of [...beads.children]) { beads.remove(o); o.geometry.dispose(); o.material.dispose() }
    if (!view) return
    const many = list.length, close = (view.right - view.left) / Math.max(1, many)
    list.forEach((z, i) => {
      const size = Math.min(z.root ? 0.2 : 0.135, close * 0.32)
      const d = new T.Mesh(new T.CircleGeometry(size, 28), new T.MeshBasicMaterial({ color: z.root ? 0xffb648 : 0xffffff, transparent: true, opacity: z.root ? 0.95 : 0.6, depthTest: false, depthWrite: false, toneMapped: false }))
      d.position.set(noteX(view, i, many), view.axis - 1.5 * view.scale, 1)
      d.renderOrder = 5
      const h = glowMesh(size * 6.4, z.root ? 0.5 : 0.22)
      h.material.color.set(z.root ? 0xffa030 : 0x9fc4ff); h.position.copy(d.position); h.renderOrder = 4
      d.userData.midi = z.midi
      beads.add(h, d)
    })
  }
  const beadOf = (midi) => {
    if (!list.length) return null
    let a = 0
    list.forEach((z, i) => { if (Math.abs(z.midi - midi) < Math.abs(list[a].midi - midi)) a = i })
    return a
  }

  /* ---------- drawing ---------- */

  let slow = 0, sharp = ratio
  const q = new T.Vector3()
  function draw(now) {
    frame = 0
    if (gone || !horn) return
    const dt = last ? now - last : 16
    slow = dt > 39 && dt < 200 ? slow + 1 : Math.max(0, slow - 0.5)
    if (slow > 14 && sharp > 1) { sharp = Math.max(1, sharp - 0.35); slow = 0; resize() }
    const step = Math.min(60, dt) / 1000
    const s = view.scale
    let moving = press(step)
    if (moving) renderer.shadowMap.needsUpdate = true
    const want = sounding === null ? 0 : force
    air += (want - air) * (1 - Math.exp(-step * (want > air ? 16 : 6)))
    since = sounding === null ? since + step : 0
    const up = since < 1.4 ? 1 : 0
    lifted += (up - lifted) * (1 - Math.exp(-step * (up ? 4 : 1.8)))
    if (air < 0.004 && !want) air = 0
    if (lifted < 0.004 && !up) lifted = 0
    if (air || lifted || sounding !== null) moving = true
    live.value = air
    if (!calm) {
      // The horn breathes with the player: it rises for the phrase and leans into each note.
      horn.position.copy(horn.userData.home)
      horn.position.y += (0.05 * lifted + 0.06 * air + 0.035 * Math.sin(now / 620) * lifted) * s
      horn.rotation.set(0.035 * Math.sin(now / 830) * lifted, 0.03 * Math.sin(now / 1100) * lifted, 0.013 * lifted + 0.016 * air + 0.006 * Math.sin(now / 540) * lifted)
    }
    mouth.color.copy(tint); mouth.intensity = air * 44
    bellLight.material.opacity = air * 0.62
    bellLight.material.color.copy(tint)
    lamp.material.color.copy(tint)
    lamp.material.opacity += ((sounding === null ? 0 : 0.55 + force * 0.35) - lamp.material.opacity) * (1 - Math.exp(-step * 18))
    back.material.opacity = 0.26 + air * 0.3
    back2.material.opacity = 0.16 + air * 0.16
    for (const b of beams) {
      b.rotation.z = b.userData.lean + (calm ? 0 : 0.05 * Math.sin(now / 1900 + b.userData.i * 1.7) * lifted)
      b.material.opacity = 0.085 + air * 0.13 * (0.7 + 0.3 * Math.sin(now / 300 + b.userData.i))
    }
    if (bellAt && !calm) {
      ringWait -= step
      if (sounding !== null && ringWait < 0) {
        const r = rings[nextRing = (nextRing + 1) % rings.length]
        r.userData.age = 0; r.userData.force = force
        ringWait = 0.3 - force * 0.14
      }
      dustWait -= step
      while (sounding !== null && dustWait < 0) {
        const i = nextDust = (nextDust + 1) % DUST, a = Math.random() * 6.28, m = Math.sqrt(Math.random()) * bellAt.r * 0.8
        q.crossVectors(bellAt.d, Z).normalize()
        const w = new T.Vector3().crossVectors(q, bellAt.d)
        const p = bellAt.p.clone().addScaledVector(q, Math.cos(a) * m).addScaledVector(w, Math.sin(a) * m)
        dustAt.set(p.toArray(), i * 3)
        dustLife[i].v.copy(bellAt.d).multiplyScalar((2 + Math.random() * 4) * force * s).add(new T.Vector3(Math.random() - 0.5, Math.random() * 1.1, Math.random() - 0.5))
        Object.assign(dustLife[i], { age: 0, life: 0.9 + Math.random() * 1.6 })
        dustWait += 0.05 - force * 0.03
      }
    }
    for (const r of rings) {
      const u = r.userData
      if (u.age > 1.5) { r.material.opacity = 0; continue }
      u.age += step
      const t = u.age / 1.5
      r.position.copy(bellAt.p).addScaledVector(bellAt.d, t * 4.6 * s)
      r.quaternion.setFromUnitVectors(Z, bellAt.d)
      r.scale.setScalar(bellAt.r * (1.08 + t * 1.5))
      r.material.color.copy(tint)
      r.material.opacity = 0.42 * u.force * (1 - t) ** 1.6 * Math.min(1, t * 8)
      moving = true
    }
    dustLife.forEach((d, i) => {
      if (d.age >= d.life) return
      d.age += step
      d.v.multiplyScalar(1 - step * 1.1)
      for (let k = 0; k < 3; k++) dustAt[i * 3 + k] += d.v.getComponent(k) * step
      const k = Math.max(0, 1 - d.age / d.life) ** 1.6
      dustColor.set([(0.45 + tint.r) * k, (0.4 + tint.g * 0.8) * k, (0.35 + tint.b) * k], i * 3)
      moving = true
    })
    dustGeo.attributes.position.needsUpdate = dustGeo.attributes.color.needsUpdate = true
    renderer.render(scene, camera)
    if (moving) { last = now; frame = requestAnimationFrame(draw) } else last = 0
  }
  function refresh() { if (!frame && !gone) frame = requestAnimationFrame(draw) }
  function resize() { renderer.setPixelRatio(sharp); renderer.setSize(view.w, view.h, false) }
  canvas.addEventListener('webglcontextlost', () => { gone = true; onLost() })

  return {
    size(next) {
      const again = !view || Math.abs(next.wide - view.wide) > 0.03
      view = next
      resize()
      if (!again) return refresh()
      const far = next.high / 2 / Math.tan((11 * Math.PI) / 180), c = next.wide / 2
      camera.aspect = next.w / next.h
      camera.position.set(c, 0, far)
      camera.updateProjectionMatrix()
      key.position.set(c - 7, 15, 20); key.target.position.set(c, 0, 0)
      Object.assign(key.shadow.camera, { left: -next.wide / 2 - 3, right: next.wide / 2 + 3, top: 9, bottom: -9, near: 5, far: 50 })
      key.shadow.camera.updateProjectionMatrix()
      front.position.set(c + 3, 3.5, 24); front.target.position.set(c, 0, 0)
      rim.position.set(c + 12, 6, -9); rim.target.position.set(c, 0, 0)
      under.position.set(c - 4, -12, 6); under.target.position.set(c, 0, 0)
      back.scale.set(next.wide * 1.5, 26, 1); back.position.set(next.wide * 0.3, 2, -14)
      back2.scale.set(next.wide * 1.2, 20, 1); back2.position.set(next.wide * 0.86, -3, -13); back2.material.color.set(0x8a3bff)
      for (const b of beams) { b.position.x = mix(-2, next.wide + 2, b.userData.at); b.position.y = 8.4; b.scale.set(5.4, 17, 1) }
      build()
      mouth.position.copy(bellAt.p).addScaledVector(bellAt.d, -1.2 * next.scale)
      bellLight.position.copy(bellAt.p); bellLight.scale.setScalar(bellAt.r * 4.4)
      refresh()
    },
    dress(next, color) {
      const same = design.same ? design.same(next, kind) : next === kind
      kind = next
      tint.set(color); back.material.color.copy(tint)
      for (const b of beams) b.material.color.copy(tint).lerp(new T.Color(b.userData.i % 2 ? 0x9a6bff : 0xfff0d8), 0.45)
      if (view && !same) {
        sounding = null
        build()
        mouth.position.copy(bellAt.p).addScaledVector(bellAt.d, -1.2 * view.scale)
        bellLight.position.copy(bellAt.p); bellLight.scale.setScalar(bellAt.r * 4.4)
      }
      refresh()
    },
    zones(next) { list = next; putBeads(); refresh() },
    blow(midi, how, power) {
      sounding = midi
      fingers = how
      force = power
      const i = beadOf(midi)
      if (view && i !== null) lamp.position.set(noteX(view, i, list.length), view.axis - 1.5 * view.scale, 1.1)
      ringWait = Math.min(ringWait, 0)
      refresh()
    },
    breath(power) { force = power; refresh() },
    rest() { sounding = null; refresh() },
    dispose() { gone = true; cancelAnimationFrame(frame); renderer.dispose() }
  }
}
