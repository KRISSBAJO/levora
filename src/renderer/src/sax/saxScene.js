import * as T from '../../../../website/assets/three.js'
import { mountWind } from './windStage'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1), turnQ = new T.Quaternion()
/** Lacquer, keys and how each one is built. `fat`: the tube, `bell`: how wide it opens. */
const BUILD = {
  alto: { body: 0x0d2a86, inside: 0xe2a04a, keys: 0xf0b45c, edge: 0x38d6ff, edge2: 0x8a4dff, rough: 0.2, fat: 1, bell: 1, straight: false },
  tenor: { body: 0xc98a35, inside: 0x7d2f16, keys: 0xf6d290, edge: 0xffb45a, edge2: 0xff5a2a, rough: 0.23, fat: 1.13, bell: 1.1, straight: false },
  soprano: { body: 0xb9bfd0, inside: 0xd9a46a, keys: 0xf1c27c, edge: 0xa9dcff, edge2: 0xff9ad0, rough: 0.16, fat: 0.78, bell: 0.86, straight: true }
}


/** Three saxophones, built from nothing but tubes, cups and rods. */
export const SAX = {
  first: 'alto',
  build({ metal, lacquer, mesh, tube, lathe, bar, engraving }, kind, view) {
    const b = BUILD[kind], s = view.scale, f = b.fat * s, L = view.left, R = view.right, A = view.axis
    const horn = new T.Group(), parts = []
    let octave = null
    const body = lacquer(b)
    const line = b.straight ? '#7a4a22' : kind === 'tenor' ? '#4a2206' : '#ffc873', at = b.straight ? 0.6 : 0.7
    const art = engraving('#' + new T.Color(b.body).getHexString(), line, at, b.straight)
    const shine = engraving('#000', line, at, b.straight)
    const bellSkin = lacquer(b, { color: 0xffffff, map: art, emissive: 0xffffff, emissiveMap: shine, emissiveIntensity: 0.35 })
    const inside = metal(b.inside, 0.3, { side: T.BackSide })
    // Flat cups face the player, where a hall is dark: they are lit a little by themselves.
    const brass = metal(b.keys, 0.27, { emissive: new T.Color(b.keys), emissiveIntensity: 0.05 }), bright = metal(new T.Color(b.keys).lerp(new T.Color(0xffffff), 0.25), 0.13)
    const pearl = () => new T.MeshPhysicalMaterial({ color: 0xf2ede2, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.35, iridescenceIOR: 1.4, emissive: 0x000000 })
    const V = (x, y, z = 0) => new T.Vector3(x, y, z)

    /* the tube: neck joint → bow → bell */
    const points = []
    let bodyEnd, curve, width
    const thin = 0.38 * f, thick = 0.9 * f
    if (b.straight) {
      const tip = L - 0.5 * s
      for (let i = 0; i <= 12; i++) points.push(V(mix(R, tip + 2.4 * s, i / 12), A))
      points.push(V(tip + 1.4 * s, A + 0.04 * s, 0.05 * s), V(tip + 0.5 * s, A + 0.26 * s, 0.34 * s), V(tip - 0.2 * s, A + 0.62 * s, 0.8 * s))
      curve = new T.CatmullRomCurve3(points, false, 'centripetal')
      bodyEnd = 1 - (2.6 * s) / curve.getLength()
      width = (u) => (u < bodyEnd ? mix(thin, thick, u / bodyEnd) : thick + ((u - bodyEnd) / (1 - bodyEnd)) ** 3.1 * 1.05 * s * b.bell)
    } else {
      const turn = 1.72 * s * (0.6 + 0.4 * b.fat), long = clamp((R - L) * 0.4, 3.2 * s, 7.4 * s)
      for (let i = 0; i <= 12; i++) points.push(V(mix(R, L, i / 12), A))
      for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI; points.push(V(L - Math.sin(a) * turn, A + turn - Math.cos(a) * turn, 0.35 * s * ease(i / 10))) }
      for (let i = 0; i <= 5; i++) { const t = i / 5; points.push(V(L + long * t, A + 2 * turn + 0.12 * s * t * t, (0.35 + 1.5 * t ** 2.2) * s)) }
      curve = new T.CatmullRomCurve3(points, false, 'centripetal')
      const all = curve.getLength()
      bodyEnd = (R - L) / all
      const bowEnd = (R - L + Math.PI * turn) / all
      width = (u) => {
        if (u < bodyEnd) return mix(thin, thick, u / bodyEnd)
        if (u < bowEnd) return mix(thick, 1.06 * f, (u - bodyEnd) / (bowEnd - bodyEnd))
        const t = (u - bowEnd) / (1 - bowEnd)
        return 1.06 * f + 0.16 * s * t + (t ** 4.6) * 1.02 * s * b.bell
      }
    }
    const cut = b.straight ? bodyEnd - 0.08 : (bodyEnd + 0.5 * (1 - bodyEnd))
    mesh(horn, tube(curve, width, 190, 72, 0, cut), body)
    mesh(horn, tube(curve, width, 130, 88, cut, 1, true), bellSkin)
    const lining = mesh(horn, tube(curve, (u) => width(u) * 0.97, 60, 72, b.straight ? 0.86 : 0.8, 1), inside)
    lining.castShadow = false
    const end = curve.getPointAt(1), out = curve.getTangentAt(1)
    const lip = mesh(horn, new T.TorusGeometry(width(1), 0.075 * s, 18, 96), bright, ...end.toArray())
    lip.quaternion.setFromUnitVectors(Z, out)
    // Dark down the throat, so the bell is deep.
    const deep = curve.getPointAt(b.straight ? 0.9 : 0.86)
    const throat = mesh(horn, new T.CircleGeometry(width(b.straight ? 0.9 : 0.86) * 0.98, 48), new T.MeshBasicMaterial({ color: 0x0a0406 }), ...deep.toArray())
    throat.quaternion.setFromUnitVectors(Z, curve.getTangentAt(b.straight ? 0.9 : 0.86)); throat.castShadow = false
    const bell = { p: end, d: out, r: width(1) }
    /** A band around the tube. */
    const band = (u, fat, m = bright) => {
      const g = mesh(horn, new T.TorusGeometry(width(u) + 0.015 * s, fat * s, 14, 72), m, ...curve.getPointAt(u).toArray())
      g.quaternion.setFromUnitVectors(Z, curve.getTangentAt(u))
      return g
    }
    band(0.004, 0.11); band(0.02, 0.07)
    if (!b.straight) { band(bodyEnd - 0.012, 0.075); band(bodyEnd + 0.012, 0.05); band(bodyEnd + 0.36 * (1 - bodyEnd), 0.06)
      // The brace that holds bell and body together.
      const u = bodyEnd + 0.62 * (1 - bodyEnd), p = curve.getPointAt(u), base = V(p.x, A + mix(thin, thick, (R - p.x) / (R - L)) * 0.9, 0.1 * s)
      const topAt = p.clone().add(V(0, -width(u), 0))
      const middle = base.clone().add(topAt).multiplyScalar(0.5)
      const gap = topAt.y - base.y
      if (gap > 0.15 * s) {
        bar(horn, base, topAt, 0.07 * s, brass)
        mesh(horn, new T.TorusGeometry(Math.min(0.32 * s, gap * 0.42), 0.055 * s, 12, 40), bright, ...middle.toArray())
      }
    }

    /* neck, cork and mouthpiece */
    const NL = Math.min(3.5 * s, view.wide - R - 0.35)
    const neckCurve = new T.CatmullRomCurve3(b.straight
      ? [V(R, A), V(R + NL * 0.34, A), V(R + NL * 0.68, A - 0.07 * s), V(R + NL, A - 0.26 * s)]
      : kind === 'tenor'
        ? [V(R, A), V(R + NL * 0.2, A + 0.12 * s), V(R + NL * 0.42, A + 0.42 * s), V(R + NL * 0.66, A + 0.2 * s), V(R + NL * 0.82, A - 0.75 * s), V(R + NL * 0.96, A - 1.85 * s)]
        : [V(R, A), V(R + NL * 0.26, A + 0.02 * s), V(R + NL * 0.52, A - 0.1 * s), V(R + NL * 0.76, A - 0.72 * s), V(R + NL * 0.94, A - 1.75 * s)], false, 'centripetal')
    const neckWide = (u) => mix(thin * 0.94, 0.2 * f, u)
    mesh(horn, tube(neckCurve, neckWide, 60, 40, 0, 0.72), lacquer(b))
    mesh(horn, tube(neckCurve, (u) => neckWide(u) * 1.06, 14, 32, 0.7, 0.8), new T.MeshStandardMaterial({ color: 0xb98a58, roughness: 0.95 }))
    const ebony = new T.MeshPhysicalMaterial({ color: 0x0b0a0d, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 })
    const mp = 0.27 * Math.max(f, 0.8 * s)
    mesh(horn, tube(neckCurve, (u) => { const t = (u - 0.76) / 0.24; return t < 0.02 ? mp * 0.92 : mp * (t < 0.45 ? 1 : 1 - ((t - 0.45) / 0.55) ** 1.4 * 0.72) }, 44, 40, 0.76, 1), ebony)
    for (const u of [0.755, 0.845, 0.885]) {
      const g = mesh(horn, new T.TorusGeometry(mp * 1.03, (u < 0.8 ? 0.05 : 0.035) * s, 10, 48), bright, ...neckCurve.getPointAt(u).toArray())
      g.quaternion.setFromUnitVectors(Z, neckCurve.getTangentAt(u))
    }
    const collar = mesh(horn, lathe([[thin * 1.02, 0.2 * s], [thin * 1.24, 0.16 * s], [thin * 1.24, -0.16 * s], [thin * 1.02, -0.2 * s]]), bright, R + 0.08 * s, A, 0)
    collar.rotation.y = Math.PI / 2
    const screw = V(R + 0.08 * s, A + thin * 1.2, 0.12 * s)
    bar(horn, screw, screw.clone().add(V(0, 0.42 * s, 0)), 0.05 * s, brass)
    mesh(horn, new T.SphereGeometry(0.12 * s, 20, 14), bright, screw.x, screw.y + 0.46 * s, screw.z).scale.set(1, 0.8, 0.45)
    // The octave key: a pip on the neck, under a pad that lifts.
    {
      const u = 0.24, p = neckCurve.getPointAt(u), g = new T.Group()
      const top = p.y + neckWide(u)
      mesh(horn, new T.CylinderGeometry(0.06 * s, 0.07 * s, 0.16 * s, 18), bright, p.x, top + 0.06 * s, p.z)
      g.position.set(p.x - 0.62 * s, top + 0.13 * s, p.z)
      bar(g, V(0, 0, 0), V(0.62 * s, 0.05 * s, 0), 0.042 * s, brass)
      mesh(g, new T.CylinderGeometry(0.13 * s, 0.13 * s, 0.07 * s, 24), bright, 0.62 * s, 0.05 * s, 0)
      mesh(g, new T.SphereGeometry(0.08 * s, 16, 12), brass)
      horn.add(g)
      octave = { g, at: 0 }
    }

    /* keys */
    const frameAt = (u, angle) => {
      const p = curve.getPointAt(u), t = curve.getTangentAt(u)
      const up = Z.clone().addScaledVector(t, -Z.dot(t)).normalize(), side = new T.Vector3().crossVectors(t, up).normalize()
      const n = up.multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle)).normalize()
      return { p, t, n, r: width(u) }
    }
    const uOf = (x) => ((R - x) / (R - L)) * bodyEnd
    // Where each hole is: twelve along the body, then the bow and the bell.
    const places = []
    const onBody = b.straight ? 15 : 12, first = R - 1.05 * s, lastX = b.straight ? L + 1.9 * s : L + 0.55 * s
    for (let i = 0; i < onBody; i++) places.push(uOf(mix(first, lastX, (i / (onBody - 1)) ** 0.93)))
    if (!b.straight) for (const t of [0.24, 0.45, 0.6]) places.push(bodyEnd + t * (1 - bodyEnd))
    const gapAt = (i) => (i < onBody ? Math.abs(places[Math.min(onBody - 1, i + 1)] - places[i] || places[i] - places[i - 1]) * curve.getLength() : 9)
    places.forEach((u, i) => {
      const low = i >= onBody
      const at = frameAt(u, low ? 0.1 : i % 2 ? 0.24 : 0.16)
      const r = Math.min(at.r * (low ? 0.72 : 0.74), gapAt(i) * 0.47, 0.72 * s)
      const pivot = new T.Group()
      // Local z leaves the tube; local y points at the hinge.
      const hinge = new T.Vector3().crossVectors(at.n, at.t).normalize()
      const face = new T.Matrix4().makeBasis(new T.Vector3().crossVectors(hinge, at.n), hinge, at.n)
      pivot.quaternion.setFromRotationMatrix(face)
      const lift = at.r + 0.06 * s
      pivot.position.copy(at.p).addScaledVector(at.n, lift).addScaledVector(hinge, r * 1.12)
      horn.add(pivot)
      // The chimney stays on the horn; the cup moves over it.
      const chimney = mesh(horn, lathe([[r * 0.7, -r * 0.4], [r * 0.7, 0.05 * s], [r * 0.8, 0.05 * s], [r * 0.8, -r * 0.55]], 44), bright, ...at.p.clone().addScaledVector(at.n, lift - 0.06 * s).toArray())
      chimney.quaternion.copy(pivot.quaternion)
      const pit = mesh(horn, new T.CircleGeometry(r * 0.72, 36), new T.MeshBasicMaterial({ color: 0x050308 }), ...at.p.clone().addScaledVector(at.n, lift - 0.03 * s).toArray())
      pit.quaternion.copy(pivot.quaternion); pit.castShadow = false
      const cup = mesh(pivot, lathe([[0, 0.24], [0.3, 0.235], [0.36, 0.2], [0.42, 0.13], [0.5, 0.1], [0.62, 0.105], [0.74, 0.14], [0.84, 0.19], [0.9, 0.2], [0.95, 0.17], [0.97, 0.1], [0.97, -0.02], [0, -0.02]].map(([x, y]) => [x * r, y * r + (y > 0 ? 0.03 * s : 0)]), 60), brass, 0, -r * 1.12, 0.02 * s)
      const eye = pearl()
      const stone = mesh(pivot, lathe([[0, 0.055 * s], [r * 0.2, 0.05 * s], [r * 0.29, 0.02 * s], [r * 0.3, -0.01 * s]], 32), eye, 0, -r * 1.12, 0.24 * r + 0.035 * s)
      mesh(pivot, new T.TorusGeometry(r * 0.31, 0.022 * s, 10, 40), bright, 0, -r * 1.12, 0.24 * r + 0.03 * s)
      bar(pivot, V(0, 0.05 * s, 0.05 * s), V(0, -r * 0.82, 0.13 * r + 0.06 * s), 0.055 * s, bright)
      const sleeve = new T.CylinderGeometry(0.085 * s, 0.085 * s, r * 1.15, 18)
      sleeve.rotateZ(Math.PI / 2)
      mesh(pivot, sleeve, bright)
      if (low) {
        // Guards over the big pads.
        const guard = new T.Group()
        guard.position.copy(at.p).addScaledVector(at.n, lift + 0.42 * s).addScaledVector(hinge, -0)
        guard.quaternion.copy(pivot.quaternion)
        mesh(guard, new T.TorusGeometry(r * 0.52, 0.045 * s, 10, 48), bright)
        for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.5; bar(guard, V(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, 0), V(Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12, -0.42 * s), 0.04 * s, brass) }
        horn.add(guard)
      }
      parts.push({ kind: 'cup', i, pivot, base: pivot.quaternion.clone(), open: low ? 0.2 : 0.3, at: 0, light: eye, cup, stone })
    })
    // Long rods on posts, along the back of the keys.
    const rod = (from, to, angle, high) => {
      const put = (x) => { const a = frameAt(uOf(x), angle); return a.p.clone().addScaledVector(a.n, a.r + high * s) }
      const ends = [put(from), put(to)]
      bar(horn, ends[0], ends[1], 0.05 * s, bright)
      const many = Math.max(2, Math.round(Math.abs(from - to) / (1.9 * s)))
      for (let k = 0; k <= many; k++) {
        const x = mix(from, to, k / many), a = frameAt(uOf(x), angle), foot = a.p.clone().addScaledVector(a.n, a.r - 0.03 * s), head = ends[0].clone().lerp(ends[1], k / many)
        bar(horn, foot, head, 0.048 * s, brass)
        mesh(horn, new T.SphereGeometry(0.1 * s, 18, 14), bright, ...head.toArray())
        const disc = mesh(horn, new T.CylinderGeometry(0.15 * s, 0.17 * s, 0.05 * s, 20), brass, ...foot.toArray())
        disc.quaternion.setFromUnitVectors(Y, a.n)
      }
    }
    const lo = b.straight ? L + 1.6 * s : L + 0.7 * s
    rod(R - 0.5 * s, lo, -0.98, 0.2)
    rod(mix(R, L, 0.42), lo, -1.32, 0.3)
    rod(R - 1.2 * s, mix(R, L, 0.52), 1.12, 0.17)
    // Palm keys: teardrops by the neck, which open for the highest notes.
    for (let i = 0; i < 4; i++) {
      const u = uOf(R - (0.75 + i * 0.78) * s), a = frameAt(u, 1.02)
      const g = new T.Group()
      const along = a.t.clone().negate(), hinge = new T.Vector3().crossVectors(a.n, along).normalize()
      g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(along, hinge, a.n))
      g.position.copy(a.p).addScaledVector(a.n, a.r + 0.14 * s)
      const drop = mesh(g, new T.SphereGeometry(0.2 * s, 24, 16), brass, -0.22 * s, 0, 0.05 * s)
      drop.scale.set(1.5, 0.82, 0.38)
      bar(g, V(-0.1 * s, 0, 0.02 * s), V(0.32 * s, 0, 0), 0.045 * s, bright)
      mesh(g, new T.CylinderGeometry(0.15 * s, 0.15 * s, 0.08 * s, 24).rotateX(Math.PI / 2), bright, 0.36 * s, 0, -0.02 * s)
      horn.add(g)
      parts.push({ kind: 'palm', i, pivot: g, base: g.quaternion.clone(), at: 0 })
    }
    // Six pearls for the fingers, under the row.
    const seats = [1, 3, 5, 7, 9, 11].map((k) => (b.straight ? k : Math.min(k, 11)))
    seats.forEach((k, i) => {
      const a = frameAt((places[k] + places[k - 1]) / 2, -0.7)
      const g = new T.Group()
      g.quaternion.setFromUnitVectors(Z, a.n)
      g.position.copy(a.p).addScaledVector(a.n, a.r + 0.2 * s)
      const w = 0.235 * s, eye = pearl()
      mesh(g, lathe([[w * 0.98, 0.07 * s], [w * 1.16, 0.05 * s], [w * 1.12, -0.03 * s], [0, -0.03 * s]], 36), bright)
      mesh(g, lathe([[0, 0.12 * s], [w * 0.55, 0.108 * s], [w, 0.06 * s]], 32), eye)
      bar(g, V(0, 0, -0.02 * s), V(0, 0, -0.24 * s), 0.045 * s, brass)
      horn.add(g)
      parts.push({ kind: 'pearl', need: k + 1, pivot: g, home: g.position.clone(), n: a.n.clone(), at: 0, light: eye })
    })

    function move(dt, { on, fingers, tint, scale }) {
      let moving = false
      const reach = (p, want, up, down) => {
        const k = 1 - Math.exp(-dt * (want > p.at ? down : up))
        if (Math.abs(want - p.at) < 0.004) { p.at = want; return }
        p.at += (want - p.at) * k
        moving = true
      }
      for (const p of parts) {
        if (p.kind === 'cup') {
          // Fingers fall one after another down the horn, a few thousandths apart.
          reach(p, on && p.i < fingers.closed ? 1 : 0, 26, 46 - p.i * 1.1)
          p.pivot.quaternion.copy(p.base).multiply(turnQ.setFromAxisAngle(X, -p.open * (1 - p.at)))
          p.light.emissive.copy(tint).multiplyScalar(0.95 * p.at).addScalar(0.09)
        } else if (p.kind === 'pearl') {
          reach(p, on && fingers.closed >= p.need ? 1 : 0, 30, 52)
          p.pivot.position.copy(p.home).addScaledVector(p.n, -0.13 * scale * p.at)
          p.light.emissive.copy(tint).multiplyScalar(1.1 * p.at).addScalar(0.12)
        } else {
          reach(p, on && p.i < fingers.palm ? 1 : 0, 26, 40)
          p.pivot.quaternion.copy(p.base).multiply(turnQ.setFromAxisAngle(Y, 0.34 * p.at))
        }
      }
      if (octave) { reach(octave, on && fingers.octave ? 1 : 0, 26, 40); octave.g.rotation.z = 0.3 * octave.at }
      return moving
    }
    return { horn, parts, bell, move }
  }
}
export const mountSax = (canvas, options) => mountWind(canvas, options, SAX)
