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

  const motion = document.getElementById('motion')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function setMotion(paused) {
    motion.title = paused ? 'Play hero animations' : 'Pause hero animations'
    document.querySelector('.hero').classList.toggle('still',paused)
    motion.setAttribute('aria-label',motion.title)
    motion.classList.toggle('paused',paused)
    document.getElementById('kit').dispatchEvent(new CustomEvent('still',{detail:paused}))
  }
  motion.hidden = false
  motion.onclick = () => setMotion(!motion.classList.contains('paused'))
  reduced.addEventListener('change',() => setMotion(reduced.matches))
  setMotion(reduced.matches)

  // The header is clear glass over the hero and turns solid once the page moves.
  const header = document.querySelector('.nav')
  const clear = () => header.classList.toggle('over', scrollY < 24)
  addEventListener('scroll', clear, { passive: true })
  clear()

  /* ---- Groove demo ------------------------------------------------------
     Two short grooves on a 16-step grid, synthesized with Web Audio and
     scheduled ahead on the audio clock (as Levora itself does). */
  var root = document.getElementById('demo')
  if (!root) return
  var stepsEl = document.getElementById('demo-steps')
  var playBtn = document.getElementById('demo-play')
  const title = document.querySelector('.hero h1 em')
  // Five bars of light: touch one to lift the band or bring it down.
  const energyBars = Array.from({ length: 5 }, (_, i) => {
    const bar = document.createElement('button')
    bar.type = 'button'
    bar.setAttribute('aria-label', 'Energy ' + (i + 1) + ' of 5')
    bar.onclick = () => setLevel(i + 1)
    document.getElementById('demo-energy').appendChild(bar)
    return bar
  })
  for (var s = 0; s < 16; s++) {
    var cell = document.createElement('span')
    if (s % 4 === 0) cell.className = 'beat'
    cell.style.setProperty('--at', s / 16 + 'turn')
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
    const when=performance.now()+1000*(t-ctx.currentTime+(ctx.outputLatency||0))
    kit.dispatchEvent(new CustomEvent('swing',{detail:{name:name==='open'?'hat':name,when,strength}}))
    atOutput(t, () => {
      kit.dispatchEvent(new CustomEvent('strike', {
        detail: { name: name === 'open' ? 'hat' : name, open: name === 'open', strength, scheduled:true }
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
        kit.dispatchEvent(new CustomEvent('strike',{detail:{name:handLights[id],strength:hit.velocity*.6,scheduled:true,hands:true}}))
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
  const bandMode=byId('band-mode')
  const bandSources=new Set()
  let fullBand=true, bank, samples, loading
  function prepareBand(){
    if(!loading) loading=Promise.all(['json','flac'].map(async ext=>{
      const response=await fetch('assets/prism-band.'+ext)
      if(!response.ok) throw Error('Unavailable sample bank')
      return ext==='json'?response.json():new OfflineAudioContext(1,1,32000).decodeAudioData(await response.arrayBuffer())
    })).then(([map,buffer])=>{bank=map;samples=buffer;return true}).catch(()=>{
      loading=null;bandMode.textContent='Retry band';return false
    })
    return loading
  }
  prepareBand()
  bandMode.onclick=()=>{
    fullBand=!samples || !fullBand
    bandMode.setAttribute('aria-pressed',String(fullBand))
    bandMode.textContent=fullBand?'Full band':'Rhythm only'
    if(fullBand) prepareBand()
    else {
      for(const src of bandSources)src.stop()
      kit.dispatchEvent(new Event('releaseHorns'))
    }
  }
  function note(name,midi,t,duration,level){
    const [root,offset,len]=bank[name].reduce((a,b)=>Math.abs(a[0]-midi)<Math.abs(b[0]-midi)?a:b)
    const src=ctx.createBufferSource(), amp=ctx.createGain()
    src.buffer=samples
    src.playbackRate.value=2**((midi-root)/12)
    const end=t+Math.min(duration,(len-.01)/src.playbackRate.value)
    amp.gain.setValueAtTime(0,t)
    amp.gain.linearRampToValueAtTime(level,t+.01)
    amp.gain.setValueAtTime(level,end-.055)
    amp.gain.linearRampToValueAtTime(0,end)
    src.connect(amp).connect(master)
    src.start(t,offset)
    bandSources.add(src)
    src.addEventListener('ended',()=>bandSources.delete(src))
    keep(src,end)
    if((name==='trumpet'||name==='alto')&&!motion.classList.contains('paused')){
      atOutput(t,()=>{
        if(!fullBand&&timer)return
        kit.dispatchEvent(new CustomEvent('horn',{detail:name}))
        kit.dispatchEvent(new CustomEvent('blow',{detail:{name,midi,seconds:end-t}}))
        byId(name).animate([{filter:'brightness(1.7)'},{filter:'brightness(1)'}],{duration:320})
      })
    }
  }
  const changes=[[36,55,60,64,67],[41,57,60,65,69],[33,57,60,64,72],[43,55,59,62,71]]
  for(const name of ['alto','trumpet'])byId(name).onclick=async()=>{
    const ac=audio()
    if(!ac)return
    await ac.resume()
    if(!await prepareBand())return
    if(!timer){master.gain.cancelScheduledValues(ac.currentTime);master.gain.value=.55}
    note(name,changes[bar%4||0][name==='alto'?3:4],ac.currentTime+.01,.85,.46)
  }
  function scheduleBand(t,i){
    if(!fullBand||!samples)return
    const beat=60/GROOVES[feel].bpm, soft=feel==='worship'
    const [bass,low,mid,high,lead]=changes[bar%4]
    if((soft?[0,8]:[0,6,10,14]).includes(i))note('finger',bass+(i===10?7:0),t,beat*(soft?1.65:.47),.55)
    if((soft?[0,8]:[2,6,12]).includes(i)){
      ;[low,mid,high].forEach((pitch,k)=>note('piano',pitch,t+k*.008,beat*(soft?1.9:.55),.31))
    }
    if(i===4||(!soft&&i===10)){
      const sax=bar%2===0
      note(sax?'alto':'trumpet',i===4?lead:high,t,beat*(soft?1.6:.64),sax?.36:.25)
    }
  }
  function schedule(t, i) {
    if (i === 15 && bar === fillBar) {
      atOutput(t, () => { fillBar = -1; fill.disabled = false; fill.textContent = 'Fill' })
    }
    if (!soloTalking) {scheduleKit(t,i);scheduleBand(t,i)}
    const playingBar = bar
    if (feel==='fast') scheduleHands(t,i)
    atOutput(t, function () {
      if (i === 0) byId('bar-count').textContent = 'Bar ' + String(playingBar+1).padStart(2,'0')
      beats.children[i].classList.add('on')
      beats.children[(i+15)%16].classList.remove('on')
      for (var c = 0; c < cells.length; c++) cells[c].classList.toggle('on', c === i)
      if (i % 4 === 0 && !motion.classList.contains('paused')) {
        kit.dispatchEvent(new CustomEvent('downbeat',{detail:{beat:playingBar*4+i/4,bpm:GROOVES[feel].bpm}}))
        const deep = i % 8 ? .55 : 1
        playBtn.animate([{boxShadow:'0 0 '+(40+50*deep)+'px '+8*deep+'px #ffa545'},{boxShadow:'0 0 34px 0 #ff9f3f80'}],{duration:480,easing:'ease-out'})
        title.animate([{filter:'drop-shadow(0 0 '+26*deep+'px #ff9d3fb0)'},{filter:'drop-shadow(0 0 14px #ff9d3f40)'}],{duration:620,easing:'ease-out'})
      }
    })
  }
  function scheduleKit(t,i) {
    for (const [name, strength] of kitHits(bar, i)) strike(name, t, strength)
    // The sticks hear of a stroke three steps early, so there is time to lift and reach.
    const ahead = i + 3, when = t + stepsAhead(3)
    for (const [name, strength] of kitHits(bar + (ahead > 15 ? 1 : 0), ahead % 16)) announce(name, when, strength)
  }
  const stepsAhead = steps => steps * 15 / GROOVES[feel].bpm
  function announce(name, t, strength) {
    if (name === 'kick') return
    const when = performance.now() + 1000 * (t - ctx.currentTime + (ctx.outputLatency || 0))
    kit.dispatchEvent(new CustomEvent('swing', { detail: { name: name === 'open' ? 'hat' : name, when, strength } }))
  }
  /** What the kit plays on one step of one bar. */
  function kitHits(bar, i) {
    const hits = []
    const strike = (name, _, strength) => hits.push([name, strength])
    const t = 0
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
    return hits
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
    document.dispatchEvent(new Event('groove'))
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
  function setLevel(n) {
    intensity = Math.max(1, Math.min(5, n))
    energyBars.forEach((bar,i) => {
      bar.classList.toggle('lit',i < intensity)
      bar.setAttribute('aria-pressed',String(i + 1 === intensity))
    })
    byId('status').textContent = timer ? 'Playing' : 'Ready'
    byId('stage-level').textContent = intensity + ' / 5'
    Array.from(byId('energy').children).forEach((cell,i)=>cell.classList.toggle('lit',i<intensity))
    drawPattern()
    byId('stage-build').disabled = intensity === 5
    byId('stage-down').disabled = intensity === 1
  }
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
  // The film further down has a band of its own.
  document.addEventListener('film',function(){if(timer)stop()})
  document.addEventListener('keydown',function(e){if(e.key==='Escape'){stop();toggleMenu(false)}})
  // Leaving the page stops the sound.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && (timer || voices.length)) stop()
  })
})()
