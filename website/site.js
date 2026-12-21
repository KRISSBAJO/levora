/* Levora website: applies config.js, and the playable groove demo. */
;(function () {
  'use strict'
  var cfg = window.LEVORA_SITE || {}

  /* ---- Config ---------------------------------------------------------- */
  var email = cfg.contactEmail ? 'mailto:' + cfg.contactEmail : ''
  var links = {
    downloadWindows: cfg.downloadWindows,
    downloadMac: cfg.downloadMac,
    downloadLinux: cfg.downloadLinux,
    guideUrl: cfg.guideUrl,
    email: email,
    pilot: cfg.pilotUrl || email
  }
  document.querySelectorAll('[data-link]').forEach(function (a) {
    var url = links[a.getAttribute('data-link')]
    if (url) a.setAttribute('href', url)
    else a.hidden = true
  })
  document.querySelectorAll('[data-text]').forEach(function (el) {
    var value = cfg[el.getAttribute('data-text')]
    if (typeof value === 'string' && value) el.textContent = value
    else if (el.hasAttribute('data-hide-empty')) el.hidden = true
  })
  document.querySelectorAll('[data-needs]').forEach(function (el) {
    if (!links[el.getAttribute('data-needs')]) el.hidden = true
  })
  var year = document.getElementById('year')
  if (year) year.textContent = String(new Date().getFullYear())

  /* ---- Groove demo ------------------------------------------------------
     Two short grooves on a 16-step grid, synthesized with Web Audio and
     scheduled ahead on the audio clock (as Levora itself does). */
  var root = document.getElementById('demo')
  if (!root) return
  var stepsEl = document.getElementById('demo-steps')
  var playBtn = document.getElementById('demo-play')
  var levelEl = document.getElementById('demo-level')
  for (var s = 0; s < 16; s++) {
    var cell = document.createElement('span')
    if (s % 4 === 0) cell.className = 'beat'
    stepsEl.appendChild(cell)
  }
  var cells = stepsEl.children

  // x = hit, o = soft hit, . = rest. Each groove has a pattern per intensity tier.
  var GROOVES = {
    worship: {
      bpm: 68,
      tiers: [
        { kick: 'x.........x.....', snare: '....o.......o...', hat: 'o...o...o...o...', open: '................', crash: false },
        { kick: 'x.........x.....', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.', open: '................', crash: false },
        { kick: 'x......x..x.....', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.o.', open: '..............x.', crash: true }
      ]
    },
    praise: {
      bpm: 118,
      tiers: [
        { kick: 'x.......x.......', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.', open: '................', crash: false },
        { kick: 'x..x....x.x.....', snare: '....x.......x..o', hat: 'x.o.x.o.x.o.x.o.', open: '......x.......x.', crash: false },
        { kick: 'x..x..x.x.x...x.', snare: '....x..o....x.oo', hat: 'xoxoxoxoxoxoxoxo', open: '..x...x...x...x.', crash: true }
      ]
    }
  }
  var feel = 'worship'
  var intensity = 2
  var ctx = null
  var master = null
  var noise = null
  var timer = null
  var nextTime = 0
  var step = 0
  var bar = 0
  var voices = []

  function tier() {
    return GROOVES[feel].tiers[intensity <= 2 ? 0 : intensity <= 3 ? 1 : 2]
  }

  function audio() {
    if (ctx) return ctx
    var AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0.55
    var limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 12
    master.connect(limiter)
    limiter.connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    var d = noise.getChannelData(0)
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return ctx
  }

  function keep(node, end) {
    voices.push(node)
    node.onended = function () {
      var i = voices.indexOf(node)
      if (i >= 0) voices.splice(i, 1)
    }
    node.stop(end)
  }

  function kick(t, v) {
    var o = ctx.createOscillator()
    var g = ctx.createGain()
    o.frequency.setValueAtTime(140, t)
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38)
    o.connect(g).connect(master)
    o.start(t)
    keep(o, t + 0.4)
  }

  function hiss(t, v, length, freq, type) {
    var src = ctx.createBufferSource()
    src.buffer = noise
    var f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    var g = ctx.createGain()
    g.gain.setValueAtTime(v, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    src.connect(f).connect(g).connect(master)
    src.start(t, Math.random() * 0.5)
    keep(src, t + length + 0.02)
  }

  function snare(t, v) {
    hiss(t, v * 0.8, feel === 'worship' && intensity <= 2 ? 0.08 : 0.18, 1800, 'bandpass')
    var o = ctx.createOscillator()
    var g = ctx.createGain()
    o.frequency.setValueAtTime(220, t)
    g.gain.setValueAtTime(v * 0.5, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    o.connect(g).connect(master)
    o.start(t)
    keep(o, t + 0.1)
  }

  function schedule(t, i) {
    var p = tier()
    var hit = function (row) {
      var c = row.charAt(i)
      return c === 'x' ? 1 : c === 'o' ? 0.45 : 0
    }
    var lift = 0.7 + intensity * 0.08
    var k = hit(p.kick)
    if (k) kick(t, 0.9 * k * lift)
    var sn = hit(p.snare)
    if (sn) snare(t, 0.7 * sn * lift)
    var h = hit(p.hat)
    if (h) hiss(t, 0.22 * h * lift, 0.035, 8000, 'highpass')
    if (hit(p.open)) hiss(t, 0.18 * lift, 0.22, 7000, 'highpass')
    if (p.crash && i === 0 && bar % 4 === 0) hiss(t, 0.3, 1.4, 5000, 'highpass')
    var delay = Math.max(0, (t - ctx.currentTime) * 1000)
    setTimeout(function () {
      if (!timer) return
      for (var c = 0; c < cells.length; c++) cells[c].classList.toggle('on', c === i)
    }, delay)
  }

  function tick() {
    var sixteenth = 60 / GROOVES[feel].bpm / 4
    while (nextTime < ctx.currentTime + 0.12) {
      schedule(nextTime, step)
      nextTime += sixteenth
      step = (step + 1) % 16
      if (step === 0) bar++
    }
  }

  function start() {
    if (!audio()) {
      playBtn.textContent = 'Not supported'
      return
    }
    ctx.resume()
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setValueAtTime(0.55, ctx.currentTime)
    step = 0
    bar = 0
    nextTime = ctx.currentTime + 0.06
    timer = setInterval(tick, 25)
    tick()
    playBtn.textContent = 'Stop'
  }

  function clearLights() {
    for (var c = 0; c < cells.length; c++) cells[c].classList.remove('on')
  }

  /** Stop at once: like Levora's Panic, every sounding voice is cut. */
  function stop() {
    if (timer) clearInterval(timer)
    timer = null
    if (ctx) {
      var now = ctx.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0, now + 0.02)
      voices.slice().forEach(function (v) {
        try {
          v.stop(now + 0.025)
        } catch (e) {
          /* already stopped */
        }
      })
    }
    clearLights()
    playBtn.textContent = 'Play'
  }

  playBtn.addEventListener('click', function () {
    if (timer) stop()
    else start()
  })
  document.getElementById('demo-panic').addEventListener('click', stop)
  function setLevel(n) {
    intensity = Math.max(1, Math.min(5, n))
    levelEl.textContent = 'Intensity ' + intensity
  }
  document.getElementById('demo-up').addEventListener('click', function () {
    setLevel(intensity + 1)
  })
  document.getElementById('demo-down').addEventListener('click', function () {
    setLevel(intensity - 1)
  })
  root.querySelectorAll('[data-feel]').forEach(function (b) {
    b.addEventListener('click', function () {
      feel = b.getAttribute('data-feel')
      root.querySelectorAll('[data-feel]').forEach(function (x) {
        x.setAttribute('aria-checked', String(x === b))
      })
    })
  })
  // Leaving the page stops the sound.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && timer) stop()
  })
})()
