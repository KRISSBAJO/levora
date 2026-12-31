import { playPercHit, playBassNote, playKeysNote, RotarySpeaker, reverbImpulse } from './assets/instruments.js'
import MAP from './assets/instrument-map.js'

const $ = (s, root = document) => root.querySelector(s)
const make = (tag, cls, props = {}) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, props)
const still = matchMedia('(prefers-reduced-motion: reduce)')
const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

/* ---- Sound ---------------------------------------------------------------- */
let ctx, out, dry, room, rotor
const banks = {}
function wake() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    out = new GainNode(ctx, { gain: .9 })
    out.connect(new DynamicsCompressorNode(ctx, { threshold: -9, ratio: 8, attack: .003, release: .14 }))
      // Nothing leaves louder than this, however many notes are down.
      .connect(new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .25 * Math.tanh((a - .7) / .25)) }) })).connect(ctx.destination)
    dry = new GainNode(ctx); dry.connect(out)
    room = new GainNode(ctx, { gain: .2 })
    const hall = new ConvolverNode(ctx, { buffer: reverbImpulse(ctx, 2.1) })
    dry.connect(room).connect(hall).connect(out)
    rotor = new RotarySpeaker(ctx, dry)
    drawn = BARS.map((_, i) => new GainNode(ctx, { gain: strength(i) }))
    drawn.forEach((g) => g.connect(rotor.input))
  }
  if (ctx.state !== 'running') ctx.resume()
  return ctx
}
/** Fetches one set of recordings. The click at the front says exactly where they begin. */
function load(name) {
  return (banks[name] ??= (async () => {
    const file = await fetch(`assets/play-${name}.mp3`)
    if (!file.ok) throw Error(`${name} did not load`)
    const buffer = await new OfflineAudioContext(name === 'piano' ? 2 : 1, 1, 32000).decodeAudioData(await file.arrayBuffer())
    const x = buffer.getChannelData(0)
    let click = 0
    for (let i = 0; i < 6400; i++) if (Math.abs(x[i]) > Math.abs(x[click])) click = i
    banks[name].ready = { buffer, zero: click / 32000 }
  })().catch((e) => { delete banks[name]; throw e }))
}
/** One recorded note. Null while its recording is still on the way. */
function sample(bank, sound, midi, { at = ctx.currentTime, gain = 1, cut = 20000, loop = false, fall = .09, to = dry } = {}) {
  const from = banks[bank]?.ready
  if (!from) return null
  const [root, start, length] = MAP[bank][sound].reduce((a, b) => (Math.abs(b[0] - midi) < Math.abs(a[0] - midi) ? b : a))
  const src = new AudioBufferSourceNode(ctx, { buffer: from.buffer, playbackRate: 2 ** ((midi - root) / 12) })
  const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cut, Q: .4 }), level = new GainNode(ctx, { gain })
  src.connect(tone).connect(level).connect(to)
  const begin = from.zero + start
  if (loop) {
    Object.assign(src, { loop: true, loopStart: begin + .75, loopEnd: begin + length })
    level.gain.setValueAtTime(0, at); level.gain.linearRampToValueAtTime(gain, at + .07)
    src.start(at, begin)
  } else src.start(at, begin, length)
  return {
    glide(m) { src.playbackRate.setTargetAtTime(2 ** ((m - root) / 12), ctx.currentTime, .018) },
    release(after = fall) {
      const t = Math.max(ctx.currentTime, at)
      level.gain.cancelAndHoldAtTime?.(t)
      level.gain.setTargetAtTime(0, t, after); src.stop(t + after * 7)
    }
  }
}
/** An app voice held until it is let go. */
function held(voice, fall) {
  return { release() { const t = ctx.currentTime; voice.gain.gain.cancelScheduledValues(t); voice.gain.gain.setTargetAtTime(0, t, fall); voice.stop(t + fall * 7) } }
}
const both = (...v) => ({ release: () => v.forEach((x) => x?.release()) })

/* The organ: nine tones per key, each through its own drawbar, so a bar moves every note already sounding. */
const BARS = [[.5, 'brown', '16′'], [1.4983, 'brown', '5⅓′'], [1, 'white', '8′'], [2, 'white', '4′'], [2.9966, 'black', '2⅔′'], [4, 'white', '2′'], [5.0397, 'black', '1⅗′'], [5.9932, 'black', '1⅓′'], [8, 'white', '1′']]
let pulled = [8, 8, 8, 0, 0, 0, 0, 0, 4], drawn = []
const open8 = (v) => (v ? 10 ** (((v - 8) * 3) / 20) : 0)
// Pulling everything out is fuller and only a little louder, so big chords stay clean.
const strength = (i) => (open8(pulled[i]) * 1.8) / (1 + pulled.reduce((a, v) => a + open8(v), 0) * .35)
const setBars = (soft = .01) => drawn.forEach((g, i) => g.gain.setTargetAtTime(strength(i), ctx.currentTime, soft))
function organNote(midi) {
  const t = ctx.currentTime, hz = 440 * 2 ** ((midi - 69) / 12)
  const parts = BARS.map(([ratio], i) => {
    let f = hz * ratio
    while (f > 6000) f /= 2
    const osc = new OscillatorNode(ctx, { frequency: f }), key = new GainNode(ctx, { gain: 0 })
    // The contacts of a real key do not all touch at once: that is its click.
    key.gain.setTargetAtTime(.05, t + i * .0007, .0012)
    osc.connect(key).connect(drawn[i]); osc.start(t)
    return [osc, key]
  })
  return { release() { const end = ctx.currentTime; for (const [osc, key] of parts) { key.gain.cancelScheduledValues(end); key.gain.setTargetAtTime(0, end, .005); osc.stop(end + .06) } } }
}

/* ---- The four instruments ------------------------------------------------- */
const RIGS = {
  bass: { title: 'Bass', at: '0% 0%', banks: ['bass'], sounds: { finger: 'Finger', slap: 'Slap', pick: 'Pick' }, surface: neck },
  keys: { title: 'Keys', at: '100% 0%', banks: ['piano', 'soft'], sounds: { piano: 'Grand piano', epiano: 'Electric', strings: 'Strings', pad: 'Warm pad' }, surface: keyboard, low: 48 },
  organ: { title: 'Organ', at: '0% 100%', banks: [], sounds: { gospel: 'Gospel', soft: 'Soft', full: 'Full', spin: 'Spin' }, surface: keyboard, low: 48 },
  percussion: { title: 'Percussion', at: '100% 100%', banks: [], sounds: {}, surface: skins }
}
const PULLS = { gospel: [8, 8, 8, 0, 0, 0, 0, 0, 4], soft: [0, 0, 8, 4, 0, 0, 0, 0, 0], full: [8, 8, 8, 8, 8, 8, 8, 8, 8] }
let id, rig, sound, spin = false, clear = () => {}, chord = null, lightChord = () => {}

function pluck(midi, v) {
  const level = { finger: .85, slap: .8, pick: .75 }[sound] * v ** 1.25
  return sample('bass', sound, midi, { gain: level, cut: 1300 + v * v * 9000, fall: .05 }) ?? held(playBassNote(ctx, dry, { midi, duration: 4, velocity: v, tone: sound }, ctx.currentTime), .03)
}
function press(midi, v) {
  if (id === 'organ') return organNote(midi)
  if (sound === 'pad') return both(held(playKeysNote(ctx, dry, { midi, duration: 60, velocity: v, voice: 'pad' }, ctx.currentTime), .3), sample('soft', 'strings', midi, { gain: .07, loop: true, fall: .35, cut: 1800 }))
  const from = sound === 'piano' ? sample('piano', v > .66 ? 'strong' : 'soft', midi, { gain: 1.9 * v ** 1.5, cut: 2200 + v * v * 15000, fall: midi > 88 ? .5 : .1 })
    : sound === 'epiano' ? sample('soft', 'epiano', midi, { gain: .6 * v ** 1.3, cut: 2400 + v * 7000, fall: .12 })
      : sample('soft', 'strings', midi, { gain: .42 * (.4 + .6 * v), loop: true, fall: .16 })
  return from ?? held(playKeysNote(ctx, dry, { midi, duration: 8, velocity: v, voice: sound }, ctx.currentTime), .06)
}

/* ---- Light ----------------------------------------------------------------- */
const embers = $('.embers'), brush = embers.getContext('2d'), live = []
let glow = 0, frame = 0, last = 0, paint = null
function fit() { const d = Math.min(2, devicePixelRatio); embers.width = innerWidth * d; embers.height = innerHeight * d; brush.setTransform(d, 0, 0, d, 0, 0) }
function shine(x, y, v) {
  glow = Math.min(1, glow + v * .55)
  if (!still.matches) for (let i = 0; i < 5 + v * 12 && live.length < 260; i++) live.push({ x: x + (Math.random() - .5) * 26, y, vx: (Math.random() - .5) * 60, vy: -(50 + Math.random() * 210 * v), r: 1 + Math.random() ** 3 * 4, age: 0, life: .7 + Math.random() * 1.5 })
  run()
}
function run() { if (!frame) { last = performance.now(); frame = requestAnimationFrame(draw) } }
function draw(t) {
  frame = 0
  const step = Math.min(.05, (t - last) / 1000)
  last = t
  glow *= Math.exp(-step * 3.4)
  document.body.style.setProperty('--hit', still.matches ? 0 : glow.toFixed(3))
  brush.clearRect(0, 0, innerWidth, innerHeight)
  brush.globalCompositeOperation = 'lighter'
  for (let i = live.length; i--;) {
    const e = live[i]
    if ((e.age += step) > e.life) { live.splice(i, 1); continue }
    e.vy *= 1 - step * .8; e.x += (e.vx + Math.sin(e.age * 5 + e.r * 9) * 12) * step; e.y += e.vy * step
    const k = (1 - e.age / e.life) ** 2, r = e.r * 3.2, g = brush.createRadialGradient(e.x, e.y, 0, e.x, e.y, r)
    g.addColorStop(0, `rgba(255,240,205,${k})`); g.addColorStop(.3, `rgba(255,160,64,${k * .6})`); g.addColorStop(1, 'transparent')
    brush.fillStyle = g; brush.fillRect(e.x - r, e.y - r, r * 2, r * 2)
  }
  const more = paint?.(t / 1000, step)
  if (live.length || glow > .004 || more) frame = requestAnimationFrame(draw)
}
const say = (text) => { $('#now').textContent = text }

/* ---- Bass ------------------------------------------------------------------- */
const OPEN = [43, 38, 33, 28] // G D A E, as you look down at them
function neck(root, signal) {
  const c = make('canvas', 'neck', { tabIndex: 0 }), g = c.getContext('2d')
  c.setAttribute('role', 'application')
  c.setAttribute('aria-label', 'Bass neck, four strings. Tap a string between two frets. On a keyboard the four rows are the four strings.')
  root.append(c)
  let w, h, frets, first = 0, lines = [], wood
  const strings = OPEN.map(() => ({ power: 0, fret: 0, time: 0, voice: null }))
  const nut = () => (first ? 0 : Math.max(44, w * .055))
  function layout() {
    const d = Math.min(2, devicePixelRatio)
    w = c.clientWidth; h = c.clientHeight; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0)
    frets = Math.max(5, Math.min(14, Math.round(w / 92)))
    const all = 1 - 2 ** (-frets / 12)
    lines = Array.from({ length: frets + 1 }, (_, i) => nut() + ((1 - 2 ** (-i / 12)) / all) * (w - nut()))
    // Rosewood, painted once.
    wood = document.createElement('canvas'); wood.width = Math.max(1, w); wood.height = Math.max(1, h)
    const p = wood.getContext('2d'), base = p.createLinearGradient(0, 0, 0, h)
    ;[[0, '#1d0e07'], [.12, '#4a2715'], [.5, '#5a301a'], [.88, '#43220f'], [1, '#160a05']].forEach(([a, b]) => base.addColorStop(a, b))
    p.fillStyle = base; p.fillRect(0, 0, w, h)
    let seed = 7
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < w * 1.1; i++) { p.fillStyle = i % 3 ? '#1a0a0433' : '#a5673a22'; p.fillRect(rand() * w, rand() * h, 30 + rand() * 190, .6 + rand() * 1.3) }
    run()
  }
  paint = () => {
    if (!w) return false
    let busy = false
    const now = performance.now() / 1000
    g.drawImage(wood, 0, 0, w, h)
    const dot = (x, y) => { const r = Math.min(13, h * .042), m = g.createRadialGradient(x - r * .3, y - r * .4, 0, x, y, r); m.addColorStop(0, '#fffdf2'); m.addColorStop(1, '#bfb59f'); g.fillStyle = m; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
    lines.forEach((x, i) => {
      const n = i + first, mid = i ? (x + lines[i - 1]) / 2 : 0
      if (i && [3, 5, 7, 9, 15, 17].includes(n)) dot(mid, h / 2)
      if (i && n % 12 === 0) { dot(mid, h * .25); dot(mid, h * .75) }
    })
    lines.forEach((x, i) => {
      const thick = !i && !first ? 9 : 5
      g.fillStyle = '#0008'; g.fillRect(x + thick * .5, 0, 5, h)
      const m = g.createLinearGradient(x - thick / 2, 0, x + thick / 2, 0)
      ;(thick === 9 ? ['#8f8570', '#fff8e6', '#a79c85'] : ['#4f4a44', '#fdf6e8', '#6b645b']).forEach((q, k) => m.addColorStop(k / 2, q))
      g.fillStyle = m; g.fillRect(x - thick / 2, 0, thick, h)
    })
    strings.forEach((s, i) => {
      const y = h * (i + .5) / 4, thick = 2.4 + i * 1.35, age = now - s.time, power = s.power * Math.exp(-age * (s.voice ? 1.1 : 9))
      const from = s.fret > first ? lines[Math.min(frets, s.fret - first)] : 0
      if (chord) for (let f = first; f <= first + frets; f++) if (f - first ? true : !first) {
        const pc = (OPEN[i] + f) % 12
        if (!chord.includes(pc)) continue
        const x = f === first ? nut() / 2 : (lines[f - first] + lines[f - first - 1]) / 2, rootNote = pc === chord[0]
        const m = g.createRadialGradient(x, y, 0, x, y, 21); m.addColorStop(0, rootNote ? '#ffe2ab' : '#ffb45ccc'); m.addColorStop(.3, rootNote ? '#ff9a2fe0' : '#ff8b1f66'); m.addColorStop(1, 'transparent')
        g.fillStyle = m; g.fillRect(x - 21, y - 21, 42, 42)
      }
      const trace = (dy, style, width) => {
        g.strokeStyle = style; g.lineWidth = width; g.beginPath(); g.moveTo(0, y + dy); g.lineTo(from, y + dy)
        if (power < .01) g.lineTo(w, y + dy)
        else { const span = (w - from) * 1.5; for (let x = from; x <= w; x += 12) g.lineTo(x, y + dy + Math.sin(((x - from) / span) * Math.PI) * power * h * .06 * Math.sin(now * (74 + (3 - i) * 13))) }
        g.stroke()
      }
      trace(6 + i, '#0007', thick)
      if (power > .01) { busy = true; g.shadowColor = '#ff9b35'; g.shadowBlur = 26 * power }
      trace(0, '#7d7266', thick); trace(-thick * .22, power > .01 ? '#ffe9c4' : '#efe6d6', thick * .42)
      g.shadowBlur = 0
      if (s.voice) {
        const x = s.fret === first && !first ? nut() / 2 : s.fret > first ? lines[s.fret - first] - Math.min(24, (lines[s.fret - first] - lines[s.fret - first - 1]) / 2) : 0
        const m = g.createRadialGradient(x, y, 0, x, y, 34); m.addColorStop(0, '#fff3da'); m.addColorStop(.35, '#ffab49bb'); m.addColorStop(1, 'transparent')
        g.fillStyle = m; g.fillRect(x - 34, y - 34, 68, 68)
      }
    })
    return busy
  }
  const place = (e) => {
    const box = c.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, n = lines.findIndex((q) => x < q)
    return { string: Math.max(0, Math.min(3, Math.floor((y / h) * 4))), fret: first + (n < 0 ? frets : n), v: Math.min(1, .6 + (x / w) * .35) }
  }
  function strike(string, fret, v, x) {
    const s = strings[string]
    wake(); s.voice?.release()
    Object.assign(s, { voice: pluck(OPEN[string] + fret, v), fret, power: v, time: performance.now() / 1000 })
    const box = c.getBoundingClientRect()
    say(NOTES[(OPEN[string] + fret) % 12]); shine(x ?? box.left + (lines[Math.max(0, Math.min(frets, fret - first))] || 30), box.top + h * (string + .5) / 4, v)
  }
  const stop = (string) => { const s = strings[string]; s.voice?.release(); s.voice = null; s.power *= .5; s.time = performance.now() / 1000; run() }
  const fingers = new Map(), on = (type, fn) => c.addEventListener(type, fn, { signal })
  on('pointerdown', (e) => { if (e.button) return; e.preventDefault(); c.focus({ preventScroll: true }); c.setPointerCapture(e.pointerId); const p = place(e); fingers.set(e.pointerId, p); strike(p.string, p.fret, p.v, e.clientX) })
  on('pointermove', (e) => {
    const was = fingers.get(e.pointerId)
    if (!was) return
    const p = place(e)
    if (p.string !== was.string) { stop(was.string); strike(p.string, p.fret, p.v, e.clientX) }
    else if (p.fret !== was.fret) {
      const s = strings[p.string]
      if (s.voice?.glide) { s.voice.glide(OPEN[p.string] + p.fret); s.fret = p.fret; say(NOTES[(OPEN[p.string] + p.fret) % 12]); run() } else strike(p.string, p.fret, p.v, e.clientX)
    }
    fingers.set(e.pointerId, p)
  })
  const up = (e) => { const p = fingers.get(e.pointerId); if (p) { fingers.delete(e.pointerId); stop(p.string) } }
  on('pointerup', up); on('pointercancel', up)
  const rows = ['1234567890', 'qwertyuiop', 'asdfghjkl;', 'zxcvbnm,./'], down = new Map()
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const string = rows.findIndex((r) => r.includes(e.key.toLowerCase()))
    if (string < 0) return
    e.preventDefault()
    down.set(e.code, string); strike(string, first + rows[string].indexOf(e.key.toLowerCase()), .8)
  }, { signal })
  addEventListener('keyup', (e) => { if (down.has(e.code)) { const s = down.get(e.code); down.delete(e.code); if (![...down.values()].includes(s)) stop(s) } }, { signal })
  const watch = new ResizeObserver(() => { layout(); moves() })
  watch.observe(c)
  const moves = shifter(root, () => { const top = 14 - frets; return { back: first > 0, on: first < top, go: (d) => { first = Math.max(0, Math.min(top, first + d * 4)); layout() } } })
  lightChord = run
  return () => { watch.disconnect(); strings.forEach((s) => s.voice?.release()); paint = null }
}
/** Two arrows that move along a neck or keyboard too long for the screen. */
function shifter(root, state) {
  const box = make('div', 'shift'), pair = [-1, 1].map((d) => {
    const b = make('button', '', { type: 'button', textContent: d < 0 ? '‹' : '›' })
    b.setAttribute('aria-label', d < 0 ? 'Lower notes' : 'Higher notes')
    b.onclick = () => { state().go(d); show() }
    return b
  })
  box.append(...pair); root.append(box)
  const show = () => { const s = state(); box.hidden = !s.back && !s.on; pair[0].disabled = !s.back; pair[1].disabled = !s.on }
  return show
}

/* ---- Keys and organ ----------------------------------------------------------- */
const WHITE = [0, 2, 4, 5, 7, 9, 11], TYPING = 'awsedftgyhujkolp;'
function keyboard(root, signal) {
  const bed = make('div', 'keybed')
  bed.setAttribute('role', 'group'); bed.setAttribute('aria-label', 'Keyboard. The letter keys from A play it too.')
  root.append(bed)
  let low = rig.low, count = 0, els = new Map()
  const sounding = new Map()
  function layout() {
    const n = Math.max(8, Math.min(22, Math.floor(root.clientWidth / 58)))
    const top = low + Math.ceil(n / 7) * 12
    if (n === count && els.has(low)) return
    count = n; stopAll(); bed.replaceChildren(); els = new Map()
    const whites = []
    for (let m = low; whites.length < n && m < top + 24; m++) if (WHITE.includes(m % 12)) whites.push(m)
    whites.forEach((m, i) => {
      for (const midi of WHITE.includes((m + 1) % 12) || i === n - 1 ? [m] : [m, m + 1]) {
        const b = make('button', 'key ' + (midi === m ? 'w' : 'b'), { type: 'button', tabIndex: midi === low ? 0 : -1 })
        b.dataset.midi = midi; b.setAttribute('aria-label', NOTES[midi % 12] + (Math.floor(midi / 12) - 1))
        if (midi !== m) { b.style.width = `calc((100% - 2 * clamp(0px,2vw,30px)) / ${n} * .6)`; b.style.left = `calc(clamp(0px,2vw,30px) + (100% - 2 * clamp(0px,2vw,30px)) / ${n} * ${i + .7})` }
        bed.append(b); els.set(midi, b)
      }
    })
    lightChord()
  }
  lightChord = () => els.forEach((b, m) => b.classList.toggle('chord', Boolean(chord?.includes(m % 12))))
  function strike(midi, v) {
    if (midi > 108) return
    wake(); sounding.get(midi)?.release()
    sounding.set(midi, press(midi, v))
    const b = els.get(midi)
    b?.classList.add('on')
    const r = (b ?? bed).getBoundingClientRect()
    say([...sounding.keys()].sort((a, c) => a - c).map((m) => NOTES[m % 12]).join('  '))
    shine(r.left + r.width / 2, bed.getBoundingClientRect().top + 14, v)
  }
  const stop = (midi) => { sounding.get(midi)?.release(); sounding.delete(midi); els.get(midi)?.classList.remove('on') }
  const stopAll = () => [...sounding.keys()].forEach(stop)
  const fingers = new Map()
  const under = (e) => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.key'); if (!b || !bed.contains(b)) return null; const r = b.getBoundingClientRect(); return { midi: Number(b.dataset.midi), v: Math.max(.35, Math.min(1, .38 + ((e.clientY - r.top) / r.height) * .62)) } }
  const on = (type, fn) => bed.addEventListener(type, fn, { signal })
  on('pointerdown', (e) => { if (e.button) return; e.preventDefault(); bed.setPointerCapture(e.pointerId); const p = under(e); if (p) { fingers.set(e.pointerId, p.midi); strike(p.midi, p.v) } })
  on('pointermove', (e) => { if (!fingers.has(e.pointerId)) return; const p = under(e), was = fingers.get(e.pointerId); if (p && p.midi !== was) { if (was !== null) stop(was); fingers.set(e.pointerId, p.midi); strike(p.midi, p.v) } })
  const up = (e) => { const m = fingers.get(e.pointerId); fingers.delete(e.pointerId); if (m !== undefined) stop(m) }
  on('pointerup', up); on('pointercancel', up)
  // For anyone who moves about with the Tab, Enter and arrow keys.
  on('keydown', (e) => {
    const m = Number(e.target.dataset?.midi)
    if (!m) return
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); strike(m, .75); setTimeout(() => stop(m), 500) }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') els.get(m + (e.key === 'ArrowLeft' ? -1 : 1))?.focus()
  })
  const down = new Map()
  addEventListener('keydown', (e) => {
    const n = TYPING.indexOf(e.key.toLowerCase())
    if (n < 0 || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const base = low + (els.size > 20 ? 12 : 0)
    down.set(e.code, base + n); strike(base + n, .75)
  }, { signal })
  addEventListener('keyup', (e) => { if (down.has(e.code)) { stop(down.get(e.code)); down.delete(e.code) } }, { signal })
  const moves = shifter(root, () => ({ back: low > 24, on: low + (count / 7) * 12 < 96, go: (d) => { low += d * 12; layout() } }))
  const watch = new ResizeObserver(() => { layout(); moves() })
  watch.observe(root)
  addEventListener('blur', stopAll, { signal })
  if (id === 'organ') drawbars()
  return () => { watch.disconnect(); stopAll() }
}
function drawbars() {
  const box = make('div', 'bars')
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Drawbars')
  BARS.forEach(([, tint, name], i) => {
    const bar = make('div', 'bar', { tabIndex: 0 })
    bar.append(make('i')); bar.dataset.tint = tint
    bar.setAttribute('role', 'slider'); bar.setAttribute('aria-label', name); bar.setAttribute('aria-orientation', 'vertical'); bar.setAttribute('aria-valuemin', 0); bar.setAttribute('aria-valuemax', 8)
    bar.show = () => { bar.style.setProperty('--v', pulled[i]); bar.setAttribute('aria-valuenow', pulled[i]) }
    const set = (v) => {
      v = Math.max(0, Math.min(8, Math.round(v)))
      if (v === pulled[i]) return
      pulled = pulled.with ? pulled.with(i, v) : pulled.map((x, k) => (k === i ? v : x))
      sound = null; bar.show(); showSounds()
      if (ctx) setBars()
    }
    let from = null
    bar.onpointerdown = (e) => { bar.setPointerCapture(e.pointerId); from = { y: e.clientY, v: pulled[i] } }
    bar.onpointermove = (e) => { if (from) set(from.v + ((e.clientY - from.y) / (bar.clientHeight - 40)) * 8) }
    bar.onpointerup = bar.onpointercancel = () => { from = null }
    bar.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); set(pulled[i] + d) } }
    bar.show(); box.append(bar)
  })
  $('.extras').append(box)
}

/* ---- Percussion ------------------------------------------------------------------ */
// Where you strike a drum matters: `far` is 0 at its middle and 1 at its rim; `side` and `high` run 0 to 1.
const DRUMS = [
  ['Talking', 10, '', ({ high }) => ({ sound: 'talking', pitch: high, bend: high > .72 ? 4 : high < .24 ? -4 : 0 })],
  ['Dùndún', 11, '', ({ high }) => ({ sound: 'dundun', pitch: high })],
  ['Djembe', 12, 'zones', ({ far }) => ({ sound: far < .4 ? 'djembeBass' : far < .75 ? 'djembeTone' : 'djembeSlap' })],
  ['Conga', 10, '', ({ far }) => ({ sound: far < .72 ? 'congaOpen' : 'congaSlap' })],
  ['Tumba', 11, '', () => ({ sound: 'tumba' })],
  ['Bongo', 8, '', ({ side }) => ({ sound: side < .5 ? 'bongoHigh' : 'bongoLow' })],
  ['Agogo', 8, 'metal', ({ side }) => ({ sound: side < .5 ? 'agogoHigh' : 'agogoLow' })],
  ['Shekere', 9, 'beads', () => ({ sound: 'shekere' })]
]
function skins(root, signal) {
  const box = make('div', 'skins')
  root.append(box)
  const pads = DRUMS.map(([name, size, cls, choose], i) => {
    const b = make('button', 'skin ' + cls, { type: 'button' })
    b.style.setProperty('--size', size); b.append(make('span', '', { textContent: name }))
    let off
    const strike = (x = .5, y = .5, v = .85) => {
      wake()
      playPercHit(ctx, dry, { velocity: v, ...choose({ far: Math.min(1, Math.hypot(x - .5, y - .5) * 2), side: x, high: 1 - y }) }, ctx.currentTime, hands)
      b.classList.add('on'); clearTimeout(off); off = setTimeout(() => b.classList.remove('on'), 110)
      const r = b.getBoundingClientRect(); say(name); shine(r.left + r.width * x, r.top + r.height * y, v)
    }
    b.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); const r = b.getBoundingClientRect(); strike((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }, { signal })
    b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); strike() } }, { signal })
    addEventListener('keydown', (e) => { if (e.key === String(i + 1) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) strike(.5, .5) }, { signal })
    box.append(b)
    return strike
  })
  // The djembe and the shekere in the picture can be played as well.
  const shot = $('.shot')
  shot.style.cursor = 'pointer'
  shot.addEventListener('pointerdown', (e) => {
    const r = shot.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    if (x > .46 && y > .3) pads[7](.5, .5)
    else if (x > .04 && x < .68 && y < .6) pads[2](.5 + (x - .36) / .6, y < .2 ? .5 : .95)
  }, { signal })
  loadHands()
  return () => { shot.style.cursor = '' }
}
/** Recorded congas, bongos and bells: the same file the front page uses. */
let hands, asked
function loadHands() {
  return (asked ??= new Promise((done) => {
    const s = make('script', '', { src: 'assets/percussion.js' })
    s.onload = () => window.LevoraPercussion.handBank().then((b) => { hands = b; done() }, done)
    s.onerror = done
    document.head.append(s)
  }))
}

/* ---- The band that plays along ------------------------------------------------------ */
const SONG = [[0, 4, 7], [7, 11, 2], [9, 0, 4], [5, 9, 0]], ROOTS = [36, 31, 33, 29], BPM = 84
let playing = null
function band(on) {
  if (playing) { clearInterval(playing.timer); playing.later.forEach(clearTimeout); playing.bus.gain.setTargetAtTime(0, ctx.currentTime, .02); const { bus } = playing; setTimeout(() => bus.disconnect(), 1500) }
  playing = null; chord = null
  $('.along').setAttribute('aria-pressed', String(on)); $('.along span').textContent = on ? 'Stop the band' : 'Play with the band'
  if (on) {
    wake()
    load('drums').catch(() => {})
    const bus = new GainNode(ctx, { gain: .8 }), eighth = 30 / BPM
    bus.connect(dry)
    const me = playing = { bus, later: new Set(), step: 0, next: ctx.currentTime + .15 }
    const hit = (name, take, gain, at) => sample('drums', name, take, { at, gain, to: bus })
    const tick = () => {
      // After the computer slept, carry on from now and not from then.
      if (me.next < ctx.currentTime - .3) me.next = ctx.currentTime + .05
      while (me.next < ctx.currentTime + .18) {
        const at = me.next, i = me.step % 8, bar = Math.floor(me.step / 8), k = bar % 4
        if (i === 0 || i === 5 || (i === 3 && k % 2)) hit('kick', 4 + bar % 4, i ? .6 : .8, at)
        if (i === 2 || i === 6) hit('snare', 4 + bar % 4, .52, at)
        if (k === 3 && i === 7) hit('snare', 6, .3, at)
        hit('hatClosed', 4 + me.step % 4, i % 2 ? .13 : .22, at)
        if (id !== 'bass' && (i === 0 || i === 3 || i === 5)) playBassNote(ctx, bus, { midi: ROOTS[k], duration: eighth * 1.7, velocity: i ? .62 : .8, tone: 'finger' }, at)
        if (i === 0) {
          if (id !== 'keys' || sound !== 'pad') SONG[k].forEach((pc) => playKeysNote(ctx, bus, { midi: 60 + pc - (pc > 7 ? 12 : 0), duration: eighth * 8, velocity: .5, voice: 'pad' }, at))
          const t = setTimeout(() => { me.later.delete(t); chord = SONG[k]; lightChord() }, Math.max(0, (at - ctx.currentTime) * 1000))
          me.later.add(t)
        }
        me.step++; me.next += eighth
      }
    }
    tick(); me.timer = setInterval(tick, 40)
  }
  lightChord()
}

/* ---- The page ------------------------------------------------------------------------ */
function showSounds() { for (const b of $('.sounds').children) b.setAttribute('aria-pressed', String(b.value === 'spin' ? spin : b.value === sound)) }
function choose(value) {
  if (value === 'spin') { spin = !spin; wake(); rotor.set(spin ? 'fast' : 'slow', ctx.currentTime) }
  else {
    sound = value
    if (id === 'organ') { pulled = [...PULLS[value]]; if (ctx) setBars(.015); $('.extras').querySelectorAll('.bar').forEach((b) => b.show()) }
  }
  showSounds()
}
let leaving
function open() {
  const to = Object.hasOwn(RIGS, location.hash.slice(1)) ? location.hash.slice(1) : 'bass'
  if (to === id) return
  clear(); leaving?.abort(); leaving = new AbortController()
  id = to; rig = RIGS[id]; sound = Object.keys(rig.sounds)[0] ?? null
  if (id === 'organ') pulled = [...PULLS[sound]]
  drawn.forEach((g, i) => { g.gain.value = strength(i) })
  document.title = `${rig.title} · Levora`
  document.body.className = 'room ' + id
  document.body.style.setProperty('--spot', rig.at)
  $('h1').textContent = rig.title; say('')
  $('.extras').replaceChildren(); $('.surface').replaceChildren(); $('.surface').setAttribute('aria-label', rig.title)
  $('.sounds').replaceChildren(...Object.entries(rig.sounds).map(([value, textContent]) => make('button', '', { type: 'button', value, textContent, onclick: () => choose(value) })))
  showSounds()
  for (const a of $('.picker').children) a.hash === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  lightChord = () => {}
  clear = rig.surface($('.surface'), leaving.signal)
  rig.banks.forEach((b) => load(b).catch(() => {}))
  lightChord(); run()
}
$('.picker').append(...Object.entries(RIGS).map(([key, r]) => { const a = make('a', '', { href: '#' + key, title: r.title }); a.setAttribute('aria-label', r.title); a.style.setProperty('--at', r.at); return a }))
$('.along').onclick = () => band(!playing)
addEventListener('keydown', (e) => { if (e.key === 'Escape' && ctx) { band(false); const g = out.gain; g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(0, ctx.currentTime); g.setValueAtTime(.9, ctx.currentTime + 1.2) } })
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) band(false) })
addEventListener('hashchange', open); addEventListener('resize', () => { fit(); run() })
addEventListener('contextmenu', (e) => { if (e.target.closest('.surface')) e.preventDefault() })
fit(); open()
