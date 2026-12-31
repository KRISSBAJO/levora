import * as T from '../../../../website/assets/three.js'
import { mountWind } from './windStage'

const mix = (a, b, t) => a + (b - a) * t
const Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1)
const V = (x, y, z = 0) => new T.Vector3(x, y, z)
/** One trumpet in three finishes, one for each thing in its bell. */
const BUILD = {
  open: { body: 0xe0a440, inside: 0xd08a34, keys: 0xe9e3da, trim: 0xffd68c, line: '#4a2204', edge: 0xffd58a, edge2: 0xff8a3a, rough: 0.17 },
  straight: { body: 0xb4bccb, inside: 0xb9a58c, keys: 0xf0bd6c, trim: 0xffd690, line: '#2c2140', edge: 0x9bd8ff, edge2: 0x7f8bff, rough: 0.13 },
  harmon: { body: 0x1c1530, inside: 0x8a4a2a, keys: 0xefb560, trim: 0xffcf85, line: '#ffc873', edge: 0xa678ff, edge2: 0xff5ab4, rough: 0.2 }
}

export const TRUMPET = {
  first: 'open',
  build({ metal, lacquer, mesh, tube, lathe, bar, engraving }, kind, view) {
    const [mute, cup] = kind.split('+')
    const b = BUILD[mute], s = view.scale, L = view.left, R = view.right
    const horn = new T.Group(), parts = []
    // Turned a little, so the bell looks at the player.
    const turned = new T.Group(), g = new T.Group(), pivot = V(mix(L, R, 0.5), view.axis)
    turned.position.copy(pivot); turned.rotation.y = 0.3
    g.position.copy(pivot).negate()
    turned.add(g); horn.add(turned)

    const lo = view.axis - 0.2 * s, H = 2.7 * s, hi = lo + H, pipe = 0.29 * s
    const skin = lacquer(b), bright = metal(b.trim, 0.13), silver = metal(b.keys, 0.2)
    const ring = (x, y, z, r, fat, m = bright, along = V(1, 0, 0)) => { const o = mesh(g, new T.TorusGeometry(r, fat, 14, 60), m, x, y, z); o.quaternion.setFromUnitVectors(Z, along); return o }
    /** A sleeve on a tube that runs across. */
    const ferrule = (x, y, z, r = 0.37 * s, long = 0.34 * s, m = bright) => {
      const o = mesh(g, lathe([[pipe, -long / 2], [r * 0.94, -long / 2], [r, -long * 0.32], [r * 0.93, -long * 0.18], [r * 0.93, long * 0.18], [r, long * 0.32], [r * 0.94, long / 2], [pipe, long / 2]], 44), m, x, y, z)
      o.rotation.y = Math.PI / 2
      return o
    }
    /** Down one row, round a half circle and back along the other. */
    const loop = (from, turnX, way, to, z0, z1, y0 = lo, y1 = hi) => {
      const r = Math.abs(y1 - y0) / 2, up = Math.sign(y1 - y0), c = turnX - way * r, at = []
      for (let i = 0; i <= 10; i++) at.push(V(mix(from, c, i / 10), y0, z0))
      for (let i = 1; i < 14; i++) { const a = (i / 14) * Math.PI; at.push(V(c + way * Math.sin(a) * r, y0 + up * (r - Math.cos(a) * r), mix(z0, z1, i / 14))) }
      for (let i = 0; i <= 14; i++) at.push(V(mix(c, to, i / 14), y1, z1))
      return new T.CatmullRomCurve3(at, false, 'centripetal')
    }

    /* valves stand here: the first is nearest the player */
    const mid = mix(L, R, 0.5) + 0.3 * s, gap = 1.06 * s, vx = [mid + gap, mid, mid - gap]
    const front = 0.82 * s, behind = -0.78 * s

    /* the bell, from the first valve round behind the player's hand and forward */
    const rim = L + 0.5 * s, mouth = 2.02 * s
    const curve = loop(vx[0], R - 0.05 * s, 1, rim, 0.1 * s, front), long = curve.getLength(), flare = 8.6 * s
    const width = (u) => { const q = Math.max(0, 1 - ((1 - u) * long) / flare); return pipe + 0.36 * s * q ** 2 + (mouth - pipe - 0.36 * s) * q ** 9 }
    const cut = 1 - (6.4 * s) / long
    mesh(g, tube(curve, width, 200, 48, 0, cut), skin)
    const at = 0.69
    const art = engraving('#' + new T.Color(b.body).getHexString(), b.line, at, true, 0.6), shine = engraving('#000', b.line, at, true, 0.6)
    mesh(g, tube(curve, width, 160, 96, cut, 1, true), lacquer(b, { color: 0xffffff, map: art, emissive: 0xffffff, emissiveMap: shine, emissiveIntensity: 0.35 }))
    const lining = mesh(g, tube(curve, (u) => width(u) * 0.97, 70, 80, 1 - (3.4 * s) / long, 1), metal(b.inside, 0.28, { side: T.BackSide }))
    lining.castShadow = false
    const out = V(-1, 0, 0), end = V(rim, hi, front)
    ring(rim, hi, front, mouth, 0.07 * s, bright)
    const throat = mesh(g, new T.CircleGeometry(width(1 - (3.2 * s) / long) * 0.98, 48), new T.MeshBasicMaterial({ color: 0x0a0406 }), rim + 3.2 * s, hi, front)
    throat.quaternion.setFromUnitVectors(Z, out); throat.castShadow = false

    /* mouthpiece, leadpipe, tuning slide, third valve */
    const M = Math.min(3.1 * s, view.wide - R - 0.55), tip = R + M
    const bow = L + 3 * s
    mesh(g, tube(loop(tip - 1.5 * s, bow, -1, vx[2], behind, 0, hi, lo), () => pipe, 200, 40), skin)
    // The slide itself is a sleeve over the pipe, up to its joints.
    const slide = bow + H / 2 + 0.9 * s
    for (const [y, z] of [[hi, behind], [lo, behind * 0.4]]) { ferrule(slide, y, z, 0.41 * s, 0.4 * s); ferrule(slide - 0.85 * s, y, z, 0.35 * s, 0.2 * s) }
    bar(g, V(slide - 0.6 * s, lo, behind * 0.4), V(slide - 0.6 * s, hi, behind), 0.075 * s, bright)
    mesh(g, new T.SphereGeometry(0.15 * s, 20, 14), bright, slide - 0.6 * s, (lo + hi) / 2, behind * 0.7)
    // The water key.
    bar(g, V(bow + 0.7 * s, lo + 0.1 * s, 0), V(bow + 2 * s, lo - 0.42 * s, 0.05 * s), 0.05 * s, bright)
    mesh(g, new T.SphereGeometry(0.15 * s, 18, 12), silver, bow + 2 * s, lo - 0.42 * s, 0.05 * s).scale.set(1.3, 0.5, 1)
    ferrule(tip - 1.62 * s, hi, behind, 0.4 * s, 0.72 * s); ferrule(tip - 2.5 * s, hi, behind, 0.35 * s, 0.2 * s)
    const piece = mesh(g, lathe([[0.17, 0], [0.2, 0.5], [0.23, 0.78], [0.3, 0.92], [0.45, 1.06], [0.53, 1.24], [0.56, 1.42], [0.62, 1.47], [0.63, 1.56], [0.55, 1.62], [0.4, 1.58], [0.2, 1.3]].map(([r, y]) => [r * s, y * s]), 56), metal(0xf2efe9, 0.1), tip - 1.45 * s, hi, behind)
    piece.quaternion.setFromUnitVectors(Z, V(1, 0, 0))

    /* braces between the rows */
    const brace = (x, za, zb) => {
      bar(g, V(x, lo, za), V(x, hi, zb), 0.07 * s, bright)
      for (const [y, z] of [[lo + pipe, za], [hi - pipe, zb]]) mesh(g, new T.CylinderGeometry(0.17 * s, 0.17 * s, 0.07 * s, 24), bright, x, y, z)
    }
    brace(R - 1.75 * s, 0.1 * s, front)
    ferrule(R - 1.35 * s, lo, 0.1 * s); ferrule(R - 1.35 * s, hi, front); ferrule(vx[0] + 0.72 * s, lo, 0.1 * s, 0.4 * s)
    for (const x of [vx[0] + 1.1 * s, vx[2] - 1.1 * s]) bar(g, V(x, hi, behind), V(x, hi, front), 0.075 * s, bright)

    /* the slides of each valve */
    const inner = (y) => lo + y * s
    const small = (x, turnX, way, y0, y1, z) => {
      mesh(g, tube(loop(x, turnX, way, x, z, z, inner(y0), inner(y1)), () => 0.23 * s, 120, 32), skin)
      for (const y of [y0, y1]) ferrule(mix(x, turnX, 0.42), inner(y), z, 0.31 * s, 0.24 * s)
    }
    small(vx[2], vx[2] - 3.1 * s, -1, 0.82, 1.78, 0.05 * s)
    small(vx[0], vx[0] + 2.05 * s, 1, 0.92, 1.72, 0.1 * s)
    // The ring and the saddle that move them.
    const finger = mesh(g, new T.TorusGeometry(0.36 * s, 0.065 * s, 14, 48), bright, vx[2] - 1.75 * s, inner(1.78) + 0.5 * s, 0.05 * s)
    finger.rotation.y = 0.25
    const saddle = mesh(g, new T.TorusGeometry(0.34 * s, 0.065 * s, 14, 40, Math.PI), bright, vx[0] + 1.3 * s, inner(1.72) + 0.56 * s, 0.1 * s)
    saddle.rotation.z = Math.PI
    // The middle one comes straight at you.
    {
      const at = [], y = inner(1.3), r = 0.33 * s
      for (let i = 0; i <= 5; i++) at.push(V(vx[1], y - r, mix(0.2, 0.86, i / 5) * s))
      for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI; at.push(V(vx[1], y - Math.cos(a) * r, 0.86 * s + Math.sin(a) * r)) }
      for (let i = 5; i >= 0; i--) at.push(V(vx[1], y + r, mix(0.2, 0.86, i / 5) * s))
      mesh(g, tube(new T.CatmullRomCurve3(at, false, 'centripetal'), () => 0.2 * s, 80, 30), skin)
      for (const y2 of [y - r, y + r]) mesh(g, new T.TorusGeometry(0.21 * s, 0.05 * s, 12, 36), bright, vx[1], y2, 0.72 * s)
    }

    /* the valves */
    const stand = (points, m, x, y) => { const o = mesh(g, lathe(points.map(([r, h]) => [r * s, h * s]), 56), m, x, y, 0); o.rotation.x = -Math.PI / 2; return o }
    const tall = (hi - lo) / s
    vx.forEach((x, i) => {
      stand([[0.42, -0.5], [0.42, 0], [0.45, 0.06], [0.42, 0.12], [0.42, tall * 0.5], [0.42, tall + 0.2], [0.46, tall + 0.26], [0.46, tall + 0.36], [0.42, tall + 0.42], [0.42, tall + 0.62]], silver, x, lo)
      // Caps, cut fine at the edge so fingers can turn them.
      stand([[0, -0.86], [0.16, -0.84], [0.22, -0.72], [0.4, -0.68], [0.49, -0.6], [0.49, -0.42], [0.43, -0.38]], bright, x, lo)
      stand([[0.43, tall + 0.56], [0.5, tall + 0.6], [0.5, tall + 0.8], [0.4, tall + 0.9], [0.17, tall + 0.98], [0.14, tall + 1.06]], bright, x, lo)
      for (const y of [-0.51, tall + 0.7]) for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI - 0.1; mesh(g, new T.BoxGeometry(0.035 * s, 0.17 * s, 0.03 * s), bright, x + Math.cos(a) * 0.49 * s, lo + y * s, Math.sin(a) * 0.49 * s).rotation.y = -a }
      const piston = new T.Group()
      piston.position.set(x, hi + 1 * s, 0)
      bar(piston, V(0, -0.3 * s, 0), V(0, 0.78 * s, 0), 0.095 * s, silver)
      const felt = mesh(piston, new T.CylinderGeometry(0.17 * s, 0.17 * s, 0.09 * s, 26), new T.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 1 }), 0, 0.62 * s, 0)
      felt.castShadow = false
      const button = mesh(piston, lathe([[0.1, 0], [0.32, 0.04], [0.4, 0.1], [0.41, 0.18], [0.36, 0.22], [0.32, 0.19]].map(([r, y]) => [r * s, y * s]), 44), bright, 0, 0.68 * s, 0)
      button.rotation.x = -Math.PI / 2
      const eye = new T.MeshPhysicalMaterial({ color: 0xf2ede2, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.35, iridescenceIOR: 1.4, emissive: 0x000000 })
      const pearl = mesh(piston, lathe([[0.33, 0.17], [0.24, 0.23], [0, 0.26]].map(([r, y]) => [r * s, y * s]), 40), eye, 0, 0.68 * s, 0)
      pearl.rotation.x = -Math.PI / 2
      g.add(piston)
      parts.push({ i, piston, top: piston.position.y, light: eye, at: 0 })
    })
    // Where the little finger holds on.
    const hook = mesh(g, new T.TorusGeometry(0.34 * s, 0.07 * s, 14, 36, Math.PI * 1.15), bright, vx[2] - 0.95 * s, hi + 0.5 * s, behind)
    hook.rotation.z = -0.35

    /* what is in the bell */
    const facing = (o, far = 0) => { o.position.copy(end).addScaledVector(out, far); o.quaternion.setFromUnitVectors(Z, out); g.add(o); return o }
    let reach = 0
    if (mute === 'straight') {
      const m = facing(new T.Group())
      mesh(m, lathe([[0.4, -2.2], [0.62, -1.2], [0.94, -0.1], [1.22, 0.85], [1.26, 0.95]].map(([r, y]) => [r * s, y * s]), 72), metal(0xd7dde8, 0.24))
      mesh(m, lathe([[1.26, 0.94], [1.3, 1], [1.28, 1.12], [1.1, 1.2], [0.5, 1.23], [0, 1.23]].map(([r, y]) => [r * s, y * s]), 72), metal(0xc23a2c, 0.3))
      for (const [r, y] of [[1.265, 0.94], [0.99, 0.08]]) mesh(m, new T.TorusGeometry(r * s, 0.035 * s, 10, 72), bright, 0, 0, y * s)
      for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.6, c = mesh(m, new T.BoxGeometry(0.12 * s, 0.3 * s, 0.9 * s), new T.MeshStandardMaterial({ color: 0xb98a58, roughness: 0.95 }), Math.cos(a) * 0.72 * s, Math.sin(a) * 0.72 * s, -1 * s); c.rotation.z = a }
      reach = 1.25
    } else if (mute === 'harmon') {
      const m = facing(new T.Group())
      mesh(m, lathe([[0.42, -1.9], [0.7, -0.9], [0.9, -0.1], [0.98, 0.06], [1.24, 0.24], [1.36, 0.5], [1.34, 0.78], [1.16, 1], [0.8, 1.12], [0.36, 1.16]].map(([r, y]) => [r * s, y * s]), 80), metal(0xe8c48e, 0.15))
      mesh(m, new T.CylinderGeometry(0.99 * s, 0.94 * s, 0.2 * s, 60).rotateX(Math.PI / 2), new T.MeshStandardMaterial({ color: 0x9c7044, roughness: 0.95 }), 0, 0, -0.06 * s)
      if (!cup) mesh(m, lathe([[0.2, 1], [0.2, 1.5], [0.3, 1.66], [0.4, 1.7]].map(([r, y]) => [r * s, y * s]), 44), bright)
      mesh(m, new T.CircleGeometry(0.34 * s, 40), new T.MeshBasicMaterial({ color: 0x050208 }), 0, 0, 1.165 * s)
      reach = 1.2
    }
    let hand = null
    if (cup) {
      const rubber = new T.MeshPhysicalMaterial({ color: 0x9c2f1e, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4, side: T.DoubleSide })
      const c = facing(new T.Group(), reach * s), big = mute === 'open' ? 1.5 : 1.42
      mesh(c, lathe([[1, 0], [1.04, 0.05], [1, 0.14], [0.94, 0.36], [0.74, 0.62], [0.42, 0.76], [0.3, 0.8], [0.27, 0.95], [0, 0.98]].map(([r, y]) => [r * big * s, y * s]), 72), rubber)
      mesh(c, new T.TorusGeometry(1.01 * big * s, 0.06 * s, 12, 72), rubber, 0, 0, 0.05 * s)
      hand = { c, home: c.position.clone(), turn: c.quaternion.clone(), at: 1, seen: null, tilt: new T.Quaternion() }
    }

    function move(dt, { on, fingers, tint, scale }) {
      let moving = false
      for (const p of parts) {
        const want = on && fingers?.valves.includes(p.i + 1) ? 1 : 0
        if (Math.abs(want - p.at) < 0.004) p.at = want
        else { p.at += (want - p.at) * (1 - Math.exp(-dt * (want ? 60 : 30))); moving = true }
        p.piston.position.y = p.top - 0.46 * scale * p.at
        p.light.emissive.copy(tint).multiplyScalar(1.1 * p.at).addScalar(0.1)
      }
      if (hand) {
        // It shuts as a note begins, then swings away from the bell.
        if (on && hand.seen !== fingers) { hand.seen = fingers; hand.at = Math.min(hand.at, 0.12) }
        if (Math.abs(1 - hand.at) < 0.004) hand.at = 1
        else { hand.at += (1 - hand.at) * (1 - Math.exp(-dt * 7)); moving = true }
        hand.c.position.copy(hand.home).addScaledVector(out, (0.08 + 0.3 * hand.at) * scale).add(V(0, -1.7 * scale * hand.at, 0.3 * scale * hand.at))
        hand.c.quaternion.copy(hand.turn).premultiply(hand.tilt.setFromAxisAngle(Z, 0.95 * hand.at))
      }
      return moving
    }
    const turnedAt = (p) => p.clone().sub(pivot).applyAxisAngle(Y, 0.3).add(pivot)
    return { horn, parts, move, bell: { p: turnedAt(end), d: out.clone().applyAxisAngle(Y, 0.3), r: mouth } }
  }
}
export const mountTrumpet = (canvas, options) => mountWind(canvas, options, TRUMPET)
