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

  const phrase = document.getElementById('phrase')
  const motion = document.getElementById('motion')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const lines = ['Your sound.', 'Your rhythm.', 'Your tempo.', 'Your cue.']
  let phraseIndex = 0, headlineTimer
  function animateTitle() {
    const target = lines[(phraseIndex + 1) % lines.length]
    let deleting = true
    function type() {
      if (deleting) {
        phrase.textContent = phrase.textContent.slice(0,-1)
        if (phrase.textContent === 'Your ') deleting = false
      } else {
        phrase.textContent = target.slice(0,phrase.textContent.length+1)
        if (phrase.textContent === target) {
          phraseIndex = (phraseIndex + 1) % lines.length
          headlineTimer = setTimeout(animateTitle,3600)
          return
        }
      }
      headlineTimer = setTimeout(type,deleting ? 46 : 92)
    }
    type()
  }
  const rig = document.querySelector('.rig')
  const lights = Array.from(rig.querySelectorAll('i'))
  const accents = new Map()
  const palettes = [
    ['#19eeff','#7760ff','#ff58c9','#ffcd73'],
    ['#ff4f83','#ff9f34','#a374ff','#4bfaff'],
    ['#34ffbb','#249fff','#ff6e53','#fff199'],
    ['#bd72ff','#fc429e','#3acaff','#ff9c33']
  ]
  const banks = {
    kick:[1,4,7], snare:[0,6], high:[0,2], mid:[1,5], floor:[4,6],
    hat:[8], open:[8], ride:[7], crash:[2,5,8], splash:[1,3,7]
  }
  function resetLights() {
    for (const animation of accents.values()) animation.cancel()
    accents.clear()
    rig.classList.remove('synced')
    rig.style.removeProperty('--beat')
    rig.style.removeProperty('--wash')
    for (const light of lights) {
      light.style.removeProperty('color')
      light.style.removeProperty('--swing')
    }
  }
  function lightBeat(number, bpm, level) {
    if (motion.classList.contains('paused')) return
    const palette = palettes[Math.floor(number / 4) % palettes.length]
    rig.classList.add('synced')
    rig.style.setProperty('--beat', (60 / bpm) + 's')
    rig.style.setProperty('--wash', (Math.floor(number / 4) % 4 * 85) + 'deg')
    lights.forEach((lamp,index) => {
      const direction = index % 2 ? 1 : -1
      const phase = (number + 1) * Math.PI / 2 + index * .73
      const swing = Math.sin(phase) * direction * (7 + level * 1.7)
      lamp.style.setProperty('--swing', (index === 3 ? swing * .3 : swing) + 'deg')
      lamp.style.color = palette[(index + (number % 4 >= 2 ? 1 : 0)) % 4]
    })
  }
  function accentHit(name, strength) {
    if (motion.classList.contains('paused')) return
    for (const index of banks[name] || []) {
      const lamp = lights[index]
      accents.get(lamp)?.cancel()
      const energy = Math.min(1,strength)
      const pulse = lamp.animate([
        {scale:'1 1'},
        {scale:(1 + .42*energy)+' '+(1 + .18*energy),offset:.12},
        {scale:'1 1'}
      ],{duration:name === 'crash' ? 700 : 330,easing:'ease-out'})
      accents.set(lamp,pulse)
    }
  }
  function setMotion(paused) {
    clearTimeout(headlineTimer)
    phrase.textContent = lines[phraseIndex]
    motion.title = paused ? 'Play hero animations' : 'Pause hero animations'
    document.querySelector('.hero').classList.toggle('still',paused)
    motion.setAttribute('aria-label',motion.title)
    motion.classList.toggle('paused',paused)
    if (paused) resetLights()
    phrase.classList.toggle('typing',!paused)
    if (!paused) headlineTimer = setTimeout(animateTitle,3600)
  }
  motion.hidden = false
  motion.onclick = () => setMotion(!motion.classList.contains('paused'))
  reduced.addEventListener('change',() => setMotion(reduced.matches))
  setMotion(reduced.matches)

  // Backline lamps, reflected light and the curved lip of the drum riser.
  const floor = document.querySelector('.stage-floor')
  function paintFloor() {
    const c = floor.getContext('2d')
    if (!c || !floor.clientWidth || !floor.clientHeight) return
    floor.width = Math.min(2400, floor.clientWidth * 1.5)
    floor.height = Math.round(floor.clientHeight * floor.width / floor.clientWidth)
    c.scale(floor.width / 1400, floor.height / 450)
    const deck = c.createLinearGradient(0,302,0,450)
    ;[[0,'#12103200'],[.18,'#161331c9'],[.7,'#141022ed'],[1,'#09091100']].forEach(([y,color])=>deck.addColorStop(y,color))
    c.fillStyle=deck
    c.fillRect(0,302,1400,148)
    function glow(x,y,w,h,color) {
      c.save()
      c.translate(x,y)
      c.scale(w,h)
      const light=c.createRadialGradient(0,0,0,0,0,1)
      light.addColorStop(0,color);light.addColorStop(1,'transparent')
      c.fillStyle=light
      c.fillRect(-1,-1,2,2)
      c.restore()
    }
    c.globalCompositeOperation='lighter'
    for(const side of [-1,1]){
      const colors=side<0?['#eaafff','#8272ff','#34cdff']:['#ffb55c','#ff557e','#bf4dff']
      for(let i=0;i<3;i++){
        const x=700+side*(285+i*65),color=colors[i]
        glow(x,316,93,85,color+'aa')
        glow(x,316,29,31,color)
        glow(x,316,12,9,'white')
        glow(x,316,54,1.8,'#ffffffbe')
        glow(x,362,28,68,color+'77')
      }
      glow(700+side*194,375,204,41,colors[1]+'90')
    }
    glow(700,373,335,65,'#ffbd77eb')
    const rim=c.createLinearGradient(290,0,1110,0)
    ;['#27cfff00','#56cfff','#af85ff','#ffce92','#ff866f','#ff43a0','#953cff00'].forEach((color,i)=>rim.addColorStop(i/6,color))
    c.strokeStyle=rim
    for(const width of [12,5,1.5]){
      c.globalAlpha=1/width
      c.lineWidth=width
      c.beginPath()
      c.ellipse(700,365,410,43,0,0,Math.PI)
      c.stroke()
    }
  }
  new ResizeObserver(paintFloor).observe(floor)

  // Paint the light trails once per size. CSS moves the layer independently of the audio clock.
  const sky = document.querySelector('.aurora')
  const brush = sky.getContext('2d')
  function paintSky() {
    const scale = Math.min(1.5,window.devicePixelRatio,2200/sky.clientWidth)
    const w = sky.width = Math.round(sky.clientWidth*scale)
    const h = sky.height = Math.round(sky.clientHeight*scale)
    if (!w || !h || !brush) return
    const spectrum = brush.createLinearGradient(0,0,w,0)
    ;['#33efff','#749bff','#bb6dff','#ff8ce9','#ffd682','#ff724d','#ff427a'].forEach((color,i) =>
      spectrum.addColorStop(i/6,color))
    brush.globalCompositeOperation='lighter'
    brush.strokeStyle=spectrum
    for (let i=0;i<74;i++) {
      const f=i/73
      brush.globalAlpha=.018+.14*Math.pow(1-f,8)
      brush.lineWidth=scale*(.75+f*1.4)
      brush.beginPath()
      brush.moveTo(0,h*(.13+f*.44))
      brush.bezierCurveTo(w*.23,h*(.72-f*.3),w*.34,h*(.42+f*.38),w*.53,h*(.62+f*.02))
      brush.bezierCurveTo(w*.73,h*(.83-f*.38),w*.83,h*(.14+f*.6),w,h*(.36-f*.31))
      brush.stroke()
    }
    let seed=213
    const random=()=> (seed=seed*16807%2147483647)/2147483647
    for(let i=0;i<w*.27;i++){
      const x=random()*w,y=random()*h
      brush.fillStyle=i%3===0 ? spectrum : '#fff3df'
      brush.globalAlpha=random()*.62
      brush.beginPath()
      brush.arc(x,y,scale*(.28+random()**4*1.15),0,Math.PI*2)
      brush.fill()
    }
  }
  new ResizeObserver(paintSky).observe(sky)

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
    for (var j=0;j<9;j++){
      var line = document.createElement('i')
      var height = (0.3 + 0.7*Math.pow(Math.cos((s*9+j)*0.14),2)) * (1-0.65*j/9)
      line.style.height = (10 + height * (50 + 50*Math.abs(Math.sin((s*9+j)*24))))+'%'
      cell.appendChild(line)
    }
    stepsEl.appendChild(cell)
  }
  var cells = stepsEl.children

  // x = hit, o = soft hit, . = rest. Each groove has a pattern per intensity tier.
  var GROOVES = {
    fast: { bpm: 138, tiers: [
      {kick:'x..x..x.x..x..x.',snare:'....x.......x...',hat:'x...x...x...x...',open:'..o...o...o...o.',crash:false},
      {kick:'x..x..x.x.x...x.',snare:'....x..o....x..o',hat:'x.o.x.o.x.o.x.o.',open:'..x...x...x...x.',crash:false},
      {kick:'x..x..x.x.xx..x.',snare:'..o.x..o.o..x.oo',hat:'xoxoxoxoxoxoxoxo',open:'..x...x...x...x.',crash:true}
    ]},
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
    ctx = new AC({ latencyHint: 'interactive' })
    perc.prepareTalkingDrum(ctx)
    master = ctx.createGain()
    master.gain.value = 0.55
    var limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 12
    master.connect(limiter)
    limiter.connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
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

  // Manual hits and the sequencer share voices, transport stop and output limiter.
  const kit = document.getElementById('kit')
  const cues = new Set()
  function atOutput(t, callback) {
    const delay = (t - ctx.currentTime + (ctx.outputLatency || 0)) * 1000
    const id = setTimeout(() => {
      cues.delete(id)
      callback()
    }, Math.max(0, delay - 9))
    cues.add(id)
  }
  function tone(t, pitch, endPitch, length, level) {
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.frequency.setValueAtTime(pitch, t)
    oscillator.frequency.exponentialRampToValueAtTime(endPitch, t + 0.065)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(level, t + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    oscillator.connect(gain).connect(master)
    oscillator.start(t)
    keep(oscillator, t + length + 0.01)
  }
  const toms = { high: 176, mid: 127, floor: 85 }
  function strike(name, t, strength) {
    if (name === 'kick') kick(t, 0.9 * strength)
    else if (name === 'snare') snare(t, 0.7 * strength)
    else if (name === 'hat' || name === 'open') {
      hiss(t, 0.25 * strength, name === 'open' ? 0.32 : 0.085, 7200, 'highpass')
      hiss(t, 0.11 * strength, 0.045, 4800, 'bandpass')
    } else if (toms[name]) {
      const f = toms[name]
      tone(t, f * 1.6, f, 0.43 + 24/f, strength * 0.63)
      tone(t, f * 2, f * 1.55, 0.24, strength * 0.17)
      hiss(t, strength * 0.19, 0.049, 2400, 'bandpass')
    } else {
      const ride = name === 'ride'
      const splash = name === 'splash'
      const length = splash ? 0.8 : ride ? 1.85 : 2.25
      hiss(t, strength * (ride ? 0.12 : 0.31), length, splash ? 6600 : 4800, 'highpass')
      const base = ride ? 1520 : splash ? 2710 : 1940
      for (const ratio of [1, 1.414, 2.37, 3.19, 3.84]) {
        tone(t, base * ratio, base * ratio, length / ratio, strength * (ride ? 0.054 : 0.021))
      }
    }
    atOutput(t, () => {
      accentHit(name, strength)
      kit.dispatchEvent(new CustomEvent('strike', {
        detail: { name: name === 'open' ? 'hat' : name, strength }
      }))
    })
  }
  kit.addEventListener('playhit', e => {
    if (!audio()) return
    if (ctx.state !== 'running') ctx.resume()
    const now = ctx.currentTime
    if (!timer) {
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(0.55, now)
    }
    strike(e.detail, now, 1)
  })

  const byId = id => document.getElementById(id)
  const perc = window.LevoraPercussion
  let recordedHands
  perc.handBank().then(bank=>{recordedHands=bank}).catch(()=>console.warn('Using fallback percussion'))
  const hands = perc.drumsFor('nigerian')
  const handLevels = {}
  const handVoices = new Set()
  const handRows = new Map()
  const handLights = {talking:'high',dundun:'floor',bata:'mid',agogo:'ride',ogene:'splash',shekere:'hat',djembe:'snare'}
  const handPlay = byId('hand-play')
  const soloButton = document.createElement('button')
  soloButton.className='talking-solo'
  handPlay.before(soloButton)
  let soloTalking = false
  const talkingSource=byId('talking-source')
  talkingSource.onchange=refreshMix
  soloButton.onclick=()=>{
    if(soloTalking) return stop()
    if(timer) stop()
    choose('fast')
    soloTalking=true
    if(handLevels.talking===0){
      handLevels.talking=1
      handRows.get('talking').level.value=100
    }
    start()
  }
  function refreshMix() {
    const sourceName=talkingSource.value==='recorded'?'Recorded talking drum':'Synthesized Gángan'
    soloButton.textContent=soloTalking?'Stop talking drum solo':'Solo · '+sourceName
    soloButton.setAttribute('aria-pressed',String(soloTalking))
    if(soloTalking){
      byId('hand-count').textContent=sourceName+' solo'
      handPlay.textContent='Play full mix'
      return
    }
    byId('hand-count').textContent = Object.values(hands).filter(Boolean).length + ' selected'
    handPlay.textContent = timer && feel==='fast' ? 'Stop Nigerian Fast Praise' : 'Play Nigerian Fast Praise'
  }
  for(const {id,name} of perc.HAND_DRUMS) {
    if (!handLights[id]) continue
    const row = document.createElement('div')
    const toggle = document.createElement('button')
    const level = document.createElement('input')
    toggle.textContent = name
    toggle.setAttribute('aria-pressed',String(hands[id]))
    toggle.onclick = () => {
      hands[id] = !hands[id]
      toggle.setAttribute('aria-pressed',String(hands[id]))
      refreshMix()
    }
    level.type='range'
    level.setAttribute('aria-label',name+' volume')
    level.value=80
    level.oninput=()=>{handLevels[id]=Number(level.value)/100}
    level.oninput()
    row.append(toggle,level)
    byId('hand-voices').append(row)
    handRows.set(id,{toggle,level})
  }
  byId('hand-reset').onclick=()=>{
    Object.assign(hands,perc.drumsFor('nigerian'))
    for(const [id,{toggle,level}] of handRows){
      toggle.setAttribute('aria-pressed',String(hands[id]))
      level.value=80
      handLevels[id]=.8
    }
    refreshMix()
  }
  handPlay.onclick=()=>{
    if(soloTalking) stop()
    if(timer && feel==='fast') return stop()
    choose('fast')
    if(!timer) start()
  }
  function scheduleHands(t,i) {
    const hits=perc.percussionBar({barIndex:bar,beatsPerBar:4,compound:false,swing:0,
      ensemble:'nigerian',drums:soloTalking?{talking:true}:hands,levels:handLevels,intensity,seed:bar+29,
      part:bar%4===3||bar===fillBar?'fill':'mainA'})
    for(const hit of hits) {
      if(hit.at*4!==i) continue
      const id=perc.drumFor(hit.sound)
      const velocity=soloTalking ? Math.min(1,hit.velocity*1.24) : hit.velocity*.85
      const voice=perc.playPercHit(ctx,master,{...hit,velocity,synthetic:id==='talking' && talkingSource.value==='synth'},t,recordedHands)
      handVoices.add(voice)
      voice.onEnded(()=>handVoices.delete(voice))
      atOutput(t,()=>{
        accentHit(handLights[id],hit.velocity)
        if(!motion.classList.contains('paused')) handRows.get(id).toggle.animate(
          [{backgroundColor:'#a06335'},{backgroundColor:'#412c20'}],{duration:220})
      })
    }
  }
  const stagePlay = byId('stage-play')
  const fill = byId('stage-fill')
  const beats = document.querySelector('.beats')
  for(let n=0;n<16;n++) {
    const column = document.createElement('div')
    column.innerHTML = '<span>' + (n%4 ? '' : 1+n/4) + '</span><i></i><i></i><i></i>'
    beats.appendChild(column)
  }
  function drawPattern() {
    const p = tier()
    byId('cymbal').textContent = intensity >= 4 ? 'Ride' : 'Hi-hat'
    for(let i=0;i<16;i++) {
      const column = beats.children[i]
      column.children[1].className = p.open[i] === '.' ? p.hat[i] : p.open[i]
      column.children[2].className = p.snare[i]
      column.children[3].className = p.kick[i]
    }
  }
  let fillBar = -1
  stagePlay.onclick = () => playBtn.click()
  fill.onclick = () => {
    fillBar = step > 13 ? bar + 1 : bar
    fill.disabled = true
    fill.textContent = 'Queued'
  }
  byId('stage-build').onclick = () => setLevel(intensity+1)
  byId('stage-down').onclick = () => setLevel(intensity-1)
  function schedule(t, i) {
    if (i === 15 && bar === fillBar) {
      atOutput(t, () => { fillBar = -1; fill.disabled = false; fill.textContent = 'Fill' })
    }
    if (!soloTalking) scheduleKit(t,i)
    const playingBar = bar
    if (feel==='fast') scheduleHands(t,i)
    const bpm = GROOVES[feel].bpm, level = intensity
    atOutput(t, function () {
      if (i % 4 === 0) lightBeat(playingBar * 4 + i / 4, bpm, level)
      if (i === 0) byId('bar-count').textContent = 'Bar ' + String(playingBar+1).padStart(2,'0')
      beats.children[i].classList.add('on')
      beats.children[(i+15)%16].classList.remove('on')
      for (var c = 0; c < cells.length; c++) cells[c].classList.toggle('on', c === i)
    })
  }
  function scheduleKit(t,i) {
    var p = tier()
    var hit = function (row) {
      var c = row.charAt(i)
      return c === 'x' ? 1 : c === 'o' ? 0.45 : 0
    }
    var lift = 0.7 + intensity * 0.08
    if (hit(p.kick)) strike('kick', t, hit(p.kick) * lift)
    if ((bar % 4 === 3 || bar === fillBar) && i >= 13) {
      strike(['high', 'mid', 'floor'][i - 13], t, lift * (i - 9) / 6)
    } else {
      if (hit(p.snare)) strike('snare', t, hit(p.snare) * lift)
      if (hit(p.open)) strike('open', t, lift)
      else if (hit(p.hat)) strike(intensity >= 4 ? 'ride' : 'hat', t, hit(p.hat) * lift)
    }
    if (i === 0 && bar % 4 === 0) strike(bar % 8 ? 'splash' : 'crash', t, p.crash ? 1 : 0.53)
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
    master.gain.setValueAtTime(soloTalking ? 1.25 : 0.55, ctx.currentTime)
    step = 0
    bar = 0
    nextTime = ctx.currentTime + 0.06
    timer = setInterval(tick, 25)
    tick()
    showPlaying(true)
  }

  function clearLights() {
    for (var c = 0; c < cells.length; c++) cells[c].classList.remove('on')
  }

  /** Stop at once: like Levora's Panic, every sounding voice is cut. */
  function stop() {
    soloTalking=false
    resetLights()
    for(const voice of handVoices) voice.stop(ctx.currentTime+.023)
    handVoices.clear()
    cues.forEach(id => clearTimeout(id))
    cues.clear()
    kit.dispatchEvent(new Event('silence'))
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
    showPlaying(false)
  }

  playBtn.addEventListener('click', function () {
    if (timer) stop()
    else start()
  })
  document.getElementById('demo-panic').addEventListener('click', stop)
  function setLevel(n) {
    intensity = Math.max(1, Math.min(5, n))
    levelEl.textContent = 'Intensity ' + intensity
    byId('status').textContent = timer ? 'Playing' : 'Ready'
    byId('stage-level').textContent = intensity + ' / 5'
    Array.from(byId('energy').children).forEach((cell,i)=>cell.classList.toggle('lit',i<intensity))
    drawPattern()
    byId('stage-build').disabled = intensity === 5
    byId('stage-down').disabled = intensity === 1
  }
  document.getElementById('demo-up').addEventListener('click', function () {
    setLevel(intensity + 1)
  })
  document.getElementById('demo-down').addEventListener('click', function () {
    setLevel(intensity - 1)
  })
  function showPlaying(on) {
    refreshMix()
    root.classList.toggle('playing',on)
    stagePlay.closest('.console').classList.toggle('running',on)
    stagePlay.textContent = on ? 'Stop' : 'Play demo'
    if (!on) {
      fillBar = -1
      fill.textContent = 'Fill'
      byId('bar-count').textContent = 'Bar 01'
      for (const beat of beats.children) beat.classList.remove('on')
    }
    fill.disabled = !on || fillBar !== -1
    setLevel(intensity)
    playBtn.setAttribute('aria-label',on?'Stop groove':'Play groove')
    records.forEach(function(card){
      const active = on && card.dataset.feel === feel
      card.classList.toggle('playing',active)
      card.setAttribute('aria-pressed',String(active))
      card.setAttribute('aria-label',(active?'Stop ':'Play ')+card.querySelector('strong').textContent)
    })
  }
  const records=document.querySelectorAll('[data-feel]')
  const picker=document.getElementById('groove')
  const stagePicker = byId('stage-groove')
  stagePicker.innerHTML = picker.innerHTML
  stagePicker.onchange = () => choose(stagePicker.value)
  function choose(value){
    if(soloTalking && ctx) master.gain.setTargetAtTime(.55,ctx.currentTime,.01)
    soloTalking=false
    stagePicker.value=value
    stagePicker.closest('.console').dataset.track=value
    feel=picker.value=value
    document.getElementById('speed').textContent=GROOVES[feel].bpm
    byId('current').textContent=picker.selectedOptions[0].textContent
    byId('meter').textContent=GROOVES[feel].bpm
    document.querySelector('.hero').dataset.groove=feel
    showPlaying(Boolean(timer))
  }
  picker.onchange=function(){choose(this.value)}
  records.forEach(card=>card.onclick=function(){
    if(timer && feel===card.dataset.feel)return stop()
    choose(card.dataset.feel)
    if(!timer)start()
  })
  choose(picker.value)
  var menu=document.querySelector('.menu')
  function toggleMenu(open){
    menu.setAttribute('aria-expanded',String(open))
    document.querySelector('.nav-links').classList.toggle('open',open)
  }
  menu.onclick=function(){toggleMenu(this.getAttribute('aria-expanded')!=='true')}
  document.querySelector('.nav').addEventListener('click',function(e){if(e.target.closest('a'))toggleMenu(false)})
  document.addEventListener('keydown',function(e){if(e.key==='Escape'){stop();toggleMenu(false)}})
  // Leaving the page stops the sound.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && (timer || voices.length)) stop()
  })
})()
