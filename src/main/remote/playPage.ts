/**
 * A phone or iPad as an instrument: the drum pads and a keyboard, played over
 * the local network and heard from the computer. Self-contained, served by
 * RemoteServer at /drums and /keys. Text from the server is set with textContent.
 */
import { DRUM_COLOURS, DRUM_PICTURES } from '@shared/drumPictures'
import type { InstrumentId } from '@shared/kit'
import photo from './assets/band.webp?inline'
import font from './assets/manrope.woff2?inline'
import piano from './assets/piano.webp?inline'

/** Laid out as a drummer sees them: cymbals on top, the kick under the hands. */
const PADS: [InstrumentId, string][] = [
  ['crash', 'Crash'], ['splash', 'Splash'], ['ride', 'Ride'], ['crash2', 'Crash 2'],
  ['hatOpen', 'Open hat'], ['tomHigh', 'High tom'], ['tomMid', 'Mid tom'], ['tomFloor', 'Floor tom'],
  ['hatClosed', 'Closed hat'], ['snare', 'Snare'], ['rim', 'Rim'], ['cowbell', 'Cowbell'],
  ['hatPedal', 'Hat pedal'], ['kick', 'Kick'], ['tambourine', 'Tambourine'], ['shaker', 'Shaker']
]

const CSS = `
@font-face{font-family:Manrope;src:url(${font}) format('woff2');font-weight:200 800}
:root{--bg:#0a0706;--text:#fff8f0;--muted:#b3a79d;--line:#fff8f01f;--gold:#ffb45e;--ink:#231204;color-scheme:dark}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none}
[hidden]{display:none!important}
html,body{margin:0;height:100%;overflow:hidden;overscroll-behavior:none;background:var(--bg);color:var(--text);font:600 16px/1.3 Manrope,system-ui,sans-serif;-webkit-font-smoothing:antialiased;touch-action:manipulation}
button,input{font:inherit;color:inherit}
button{cursor:pointer;border:0;background:none}
:focus-visible{outline:3px solid var(--gold);outline-offset:3px}

#pair{position:relative;isolation:isolate;height:100dvh;overflow:auto;display:flex;flex-direction:column;justify-content:flex-end;gap:14px;padding:24px max(22px,calc(50vw - 230px)) max(26px,env(safe-area-inset-bottom))}
#pair::before{content:'';position:fixed;inset:0;z-index:-1;background:linear-gradient(0deg,#0a0706 24%,#0a070626 80%),url(${photo}) 50% 0/cover}
#pair h1{font-size:clamp(40px,11vw,60px);font-weight:760;line-height:1;letter-spacing:-.05em;margin:0}
#pair p{margin:0;color:#fff8f0d0;font-size:18px}
#pair .bad{color:#ffc4b8}
#pair input{height:62px;border-radius:18px;border:1px solid #fff8f038;background:#0a0706b0;font-size:28px;font-weight:750;letter-spacing:.3em;text-align:center;width:100%;user-select:text;-webkit-user-select:text}
#go{height:62px;border-radius:99px;background:linear-gradient(105deg,#ffd294,#ffab55);color:var(--ink);font-size:19px;font-weight:800}

#room{position:relative;isolation:isolate;overflow:hidden;height:100dvh;display:grid;gap:10px;align-items:center;grid-template:auto minmax(0,1fr)/auto 1fr auto auto;grid-template-areas:'which . delay full' 'play play play play';padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
#room[data-tab=keys]{grid-template:auto minmax(0,1fr) auto auto minmax(180px,46dvh)/auto 1fr auto auto;grid-template-areas:'which . delay full' 'sound sound sound sound' 'scenes scenes scenes scenes' 'oct sustain sustain sustain' 'bed bed bed bed'}
#room[data-tab=keys]::before{content:'';position:absolute;inset:-30px;z-index:-1;background:linear-gradient(#0a0706a0,#0a0706e0),url(${piano}) 50% 40%/cover;filter:blur(18px)}
.group{display:flex;align-items:center;height:48px;padding:4px;border-radius:99px;background:#fff8f017;box-shadow:inset 0 0 0 1px #fff8f012}
.group button{height:100%;border-radius:99px;font-weight:720;color:#fff8f0c0}
#which{grid-area:which}
#which button{display:flex;align-items:center;gap:8px;padding:0 18px}
#which svg,#full svg,#sustain svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
#which [aria-selected=true],#scenes [aria-pressed=true]{background:linear-gradient(120deg,#ffcb85,#ffab55);color:var(--ink);box-shadow:0 3px 14px #ffab5540}
#delay{grid-area:delay;display:flex;align-items:center;gap:7px;font-size:14px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
#delay i{width:9px;height:9px;border-radius:9px;background:#fff8f040}#delay.on i{background:#46d39a;box-shadow:0 0 10px #46d39a}
#full{grid-area:full;display:grid;place-items:center;width:48px;height:48px;border-radius:99px;background:#fff8f017}

#drums{grid-area:play;align-self:stretch;height:100%;min-height:0;display:grid;grid-template:repeat(4,minmax(0,1fr))/repeat(4,minmax(0,1fr));gap:8px;touch-action:none}
.pad{position:relative;overflow:hidden;min-width:0;padding:6px 4px 8px;border-radius:20px;border:1px solid var(--line);background:radial-gradient(circle at 50% 38%,#4a2b18,#1d130d 78%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;touch-action:none}
.pad svg{width:min(108%,190px);flex:0 1 auto;min-height:0;max-height:74%;pointer-events:none;overflow:visible}
.pad span{font-size:clamp(11px,2.9vmin,17px);font-weight:700;white-space:nowrap;pointer-events:none}
.pad::after{content:'';position:absolute;inset:0;background:radial-gradient(circle,#ffd9a0,#ffab55aa 60%,#ffab5533);opacity:0;transition:opacity .28s;pointer-events:none;mix-blend-mode:screen}
.pad.hit::after{opacity:var(--v,.8);transition:none}

#sound{grid-area:sound;align-self:stretch;height:100%;min-height:0;overflow:hidden;border-radius:26px;display:flex;align-items:flex-end;padding:18px 20px;background:linear-gradient(0deg,#0a0706d8,#0a070600 70%),url(${piano}) 50% 45%/cover}
#name{font-size:clamp(34px,8vmin,68px);font-weight:760;letter-spacing:-.045em;line-height:1.08}
#scenes{grid-area:scenes;min-width:0}
#scenes button{flex:1 1 auto;min-width:0;padding:0 8px;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#oct{grid-area:oct}#oct button{width:44px;font-size:21px;line-height:1}#oct button:active:enabled{background:#fff8f026}#oct button:disabled{opacity:.3}
#where{min-width:32px;text-align:center;font-weight:720;font-size:15px}
#sustain{grid-area:sustain;display:flex;align-items:center;justify-content:center;gap:9px;height:48px;padding:0 18px;border-radius:99px;background:#fff8f017;box-shadow:inset 0 0 0 1px #fff8f012;font-weight:720;color:#fff8f0d8}
#sustain[aria-pressed=true]{background:linear-gradient(120deg,#ffcb85,#ffab55);color:var(--ink);box-shadow:0 0 22px #ffab5566}
/* The keyboard: a lacquered rail, red felt, then ivory. */
#bed{grid-area:bed;align-self:stretch;position:relative;height:100%;min-height:0;display:flex;touch-action:none;overflow:hidden;border-radius:12px 12px 16px 16px;border:solid #1a100b;border-width:9px 3px 3px;background:#050302;box-shadow:0 0 0 1px #ffb45e2e,0 18px 44px #000a}
#bed::after{content:'';position:absolute;inset:0 0 auto;height:14px;z-index:2;pointer-events:none;background:linear-gradient(#a8261a 3px,#0008 4px,#0000)}
.white{flex:1 1 0;border-radius:0 0 9px 9px;margin:0 .75px;background:linear-gradient(90deg,#0000 82%,#7a65501f),linear-gradient(#e6dfd6,#fffefb 26%,#fbf6ee 91%,#d9cfc3 97%,#efe8de);display:flex;align-items:flex-end;justify-content:center;padding-bottom:13px;color:#8a7b6e;font-size:13px;font-weight:750}
.black{position:absolute;top:0;z-index:1;height:60%;border-radius:0 0 6px 6px;background:linear-gradient(90deg,#fff2 0,#0000 14% 86%,#0006),linear-gradient(#17120f,#2c2521 82%,#6a5d53 85%,#1c1613 89%,#0c0908);box-shadow:0 7px 9px #0009,2px 0 5px #0005}
.white.down{background:linear-gradient(#ffd9a3,#ffb661 60%,#ff9f3d);color:var(--ink);box-shadow:0 0 26px #ffab5599}
.black.down{height:59%;background:linear-gradient(#7a3f0b,#ffab55 84%,#ffd9a3 87%,#d97f24);box-shadow:0 0 20px #ffab5588}
#shut{grid-area:play;height:100%;display:grid;place-content:center;justify-items:center;gap:10px;text-align:center;padding:24px;border-radius:26px;background:linear-gradient(0deg,#0a0706d0,#0a070680),url(${piano}) 50% 45%/cover}
#shut b{font-size:clamp(26px,7vmin,46px);letter-spacing:-.04em;line-height:1.1;max-width:14ch}#shut span{color:#fff8f0c8;max-width:32ch}
#lost{position:fixed;left:50%;top:max(70px,env(safe-area-inset-top));transform:translateX(-50%);background:#ffc65c;color:#211500;border-radius:99px;padding:12px 22px;font-weight:750;z-index:2;width:max-content;max-width:92vw}
#tip{position:fixed;inset:0;z-index:3;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;text-align:center;background:#0a0706d8;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
#tip b{font-size:clamp(26px,7vmin,40px);letter-spacing:-.04em}#tip p{margin:0;max-width:34ch;color:#fff8f0d0;font-size:17px}#tip button{height:50px;padding:0 28px;border-radius:99px;background:linear-gradient(105deg,#ffd294,#ffab55);color:var(--ink);font-weight:800}

@media(max-width:639px){#unit{display:none}#oct{justify-content:space-between}#which button{padding:0 14px}}
@media(max-width:385px){#room{column-gap:7px}#which button{padding:0 10px;gap:6px}}

/* Sideways and on an iPad: every control in one bar, and the rest is keyboard. */
@media(min-width:640px){
 #room[data-tab=keys]{grid-template:auto minmax(0,1fr) minmax(0,54dvh)/auto minmax(0,1fr) auto auto auto auto;grid-template-areas:'which scenes oct sustain delay full' 'sound sound sound sound sound sound' 'bed bed bed bed bed bed'}
}
@media(min-width:640px) and (max-height:520px){
 #room{gap:7px 8px;padding-top:max(7px,env(safe-area-inset-top))}
 #room[data-tab=keys]{grid-template:auto minmax(0,1fr)/auto minmax(0,1fr) auto auto auto auto;grid-template-areas:'which scenes oct sustain delay full' 'bed bed bed bed bed bed'}
 #sound{display:none!important}
 .group,#sustain,#full{height:42px}#full{width:42px}#oct button{width:36px}
 #room[data-tab=keys] #which button{padding:0 12px}#room[data-tab=keys] #which span,#unit{display:none}
 #scenes button{font-size:14px;padding:0 6px}#sustain{padding:0 14px;font-size:14px;gap:7px}
 #drums{grid-template:repeat(2,minmax(0,1fr))/repeat(8,minmax(0,1fr));gap:7px}
}
@media(min-width:640px) and (max-width:759px) and (max-height:520px){#room[data-tab=keys] :is(#sustain,#delay){font-size:0;gap:0}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`

const HTML = `
<svg width="0" height="0" aria-hidden="true" style="position:absolute">${DRUM_COLOURS}</svg>
<main>
  <form id="pair" hidden>
    <h1>Play Levora</h1>
    <p>Type the code on the Levora computer.</p>
    <input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" required aria-label="Code on the Levora computer">
    <p id="pairError" class="bad" role="alert" hidden></p>
    <button id="go" type="submit">Play</button>
  </form>
  <div id="room" hidden>
    <div id="which" class="group" role="tablist" aria-label="Instrument"><button type="button" role="tab" id="toDrums" aria-label="Drums"><svg viewBox="0 0 24 24"><path d="M4 9c0-1.700 3.600-3 8-3s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zM4 9v7c0 1.700 3.600 3 8 3s8-1.300 8-3V9M3 3l6 5M21 3l-6 5"/></svg><span>Drums</span></button><button type="button" role="tab" id="toKeys" aria-label="Keys"><svg viewBox="0 0 24 24"><path d="M3 5h18v14H3zM9 13v6M15 13v6M7.500 5v8h3V5M13.500 5v8h3V5"/></svg><span>Keys</span></button></div>
    <div id="scenes" class="group" role="group" aria-label="Sounds"></div>
    <div id="oct" class="group" role="group" aria-label="Where you play"><button type="button" id="lower" aria-label="Lower">&minus;</button><span id="where"></span><button type="button" id="higher" aria-label="Higher">+</button></div>
    <button type="button" id="sustain" aria-label="Sustain" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M12 3v7M8 21l1.500-11h5L16 21zM9 16h6"/></svg>Sustain</button>
    <span id="delay" title="From your finger to the speakers"><i></i><span id="ms">Connecting</span></span>
    <button type="button" id="full" aria-label="Full screen"><svg viewBox="0 0 24 24"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg></button>
    <div id="drums" role="group" aria-label="Drum kit">${PADS.map(([id, name]) => `<button type="button" class="pad" data-id="${id}"><svg viewBox="0 0 80 60" aria-hidden="true">${DRUM_PICTURES[id]}</svg><span>${name}</span></button>`).join('')}</div>
    <section id="sound"><div id="name"></div></section>
    <div id="bed" role="group" aria-label="Keyboard"></div>
    <div id="shut" hidden><b>Open Keys Studio on the computer</b><span>The keys appear here as soon as it is open. The drums play from anywhere.</span></div>
  </div>
  <div id="lost" role="status" hidden>Reconnecting</div>
  <div id="tip" role="dialog" aria-label="Full screen" hidden><b>Use the whole screen</b><p>Tap Share, then “Add to Home Screen”. Open Levora from there and type the code from the computer once.</p><button type="button" id="gotIt">Got it</button></div>
</main>
`

const JS = `
(() => {
  const KEY = 'levora.remote.token'
  const $ = (id) => document.getElementById(id)
  let token = localStorage.getItem(KEY) || ''
  let line = null, state = null, retry = 0, ping = 0, ways = []
  let tab = location.pathname === '/keys' ? 'keys' : 'drums'
  const say = (text) => { $('pairError').textContent = text; $('pairError').hidden = !text }
  const show = (id) => { $('pair').hidden = id !== 'pair'; $('room').hidden = id !== 'room'; if (id === 'room') build() }
  const send = (text) => { if (line && line.readyState === 1) line.send(text) }

  /* ---------- joining ---------- */
  const scanned = /^#(\\d{6})$/.exec(location.hash)
  if (scanned) history.replaceState(null, '', location.pathname)
  const ua = navigator.userAgent
  const me = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : 'Computer'
  async function pair(code) {
    try {
      const headers = { 'Content-Type': 'application/json' }
      if (token) headers.Authorization = 'Bearer ' + token
      const r = await fetch('/api/pair', { method: 'POST', headers, body: JSON.stringify({ code, name: me, play: true }) })
      const b = await r.json()
      if (!r.ok) throw new Error(b.error || 'That did not work.')
      token = b.token; localStorage.setItem(KEY, token); connect()
    } catch (err) {
      // An old code on a phone that may already play: it does not need one.
      if (token) return connect()
      show('pair'); say(err.message === 'Failed to fetch' || err.name === 'TypeError' ? 'Cannot reach Levora. Is this phone on the same Wi-Fi?' : err.message)
    }
  }
  $('pair').addEventListener('submit', (e) => { e.preventDefault(); say(''); pair($('code').value) })

  /* ---------- the live line ---------- */
  function online(on) { $('delay').classList.toggle('on', on); if (!on) $('ms').textContent = 'Connecting' }
  function connect() {
    show('room'); clearTimeout(retry); clearInterval(ping); ways = []
    if (line) { line.onclose = null; line.close() }
    const mine = line = new WebSocket('ws://' + location.host + '/api/play')
    mine.onopen = () => {
      mine.send('a ' + token)
      ping = setInterval(() => send('t ' + Math.round(performance.now() * 10)), 500)
    }
    mine.onmessage = (e) => {
      if (e.data[0] === 's') {
        const first = !state || $('lost').hidden === false || !$('delay').classList.contains('on')
        state = JSON.parse(e.data.slice(1)); $('lost').hidden = true; online(true)
        if (first && sustain) send('p 1')
        draw()
      } else if (e.data[0] === 't') {
        // Half of there and back, and then the computer's own sound.
        ways.push((performance.now() - Number(e.data.slice(2)) / 10) / 2); if (ways.length > 11) ways.shift()
        const usual = [...ways].sort((a, b) => a - b)[ways.length >> 1]
        $('ms').innerHTML = '<span id="unit">Delay </span>' + Math.round(usual + (state ? state.latency : 0)) + ' ms'
      }
    }
    mine.onclose = (e) => {
      clearInterval(ping); online(false); quiet()
      if (e.code === 4401 || e.code === 4403) {
        if (e.code === 4401) { localStorage.removeItem(KEY); token = '' }
        $('lost').hidden = true; show('pair')
        return say(e.code === 4401 ? '' : 'To play, scan the code in Drum Studio or Keys Studio.')
      }
      $('lost').hidden = false; retry = setTimeout(connect, 900)
    }
  }

  /* ---------- which instrument ---------- */
  function draw() {
    const keys = tab === 'keys', ready = !!(state && state.keys)
    $('toDrums').setAttribute('aria-selected', String(!keys)); $('toKeys').setAttribute('aria-selected', String(keys))
    $('drums').hidden = keys; $('room').dataset.tab = keys && ready ? 'keys' : 'drums'
    for (const id of ['sound', 'scenes', 'oct', 'sustain', 'bed']) $(id).hidden = !keys || !ready
    $('shut').hidden = !keys || ready || !state
    if (!ready) return
    $('name').textContent = state.keys.name
    if ($('scenes').children.length !== state.keys.scenes.length) {
      $('scenes').textContent = ''
      state.keys.scenes.forEach((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.addEventListener('click', () => send('s ' + i)); $('scenes').appendChild(b) })
    }
    ;[...$('scenes').children].forEach((b, i) => { b.textContent = state.keys.scenes[i]; b.setAttribute('aria-pressed', String(i === state.keys.at)) })
  }
  function choose(next) { quiet(); tab = next; history.replaceState(null, '', '/' + next); draw() }
  $('toDrums').addEventListener('click', () => choose('drums'))
  $('toKeys').addEventListener('click', () => choose('keys'))

  /* ---------- drums ---------- */
  function hit(pad, v) {
    send('h ' + pad.dataset.id + ' ' + Math.round(v * 127))
    pad.style.setProperty('--v', String(v)); pad.classList.add('hit')
    clearTimeout(pad.off); pad.off = setTimeout(() => pad.classList.remove('hit'), 70)
  }
  for (const pad of document.querySelectorAll('.pad')) {
    pad.addEventListener('pointerdown', (e) => {
      if (e.button) return
      const r = pad.getBoundingClientRect()
      const far = r.width ? Math.hypot((e.clientX - r.left - r.width / 2) / (r.width / 2), (e.clientY - r.top - r.height / 2) / (r.height / 2)) : 0
      hit(pad, 1 - Math.min(1, far) * .5) // Louder in the middle.
    })
    pad.addEventListener('click', (e) => { if (e.detail === 0) hit(pad, .85) })
  }

  /* ---------- keys ---------- */
  const NAMES = ['C', '', 'D', '', 'E', 'F', '', 'G', '', 'A', '', 'B']
  const fingers = new Map()
  let home = 60, sustain = false, built = 0
  const octaves = () => innerWidth < 560 ? 1 : innerWidth < 1300 ? 2 : 3
  function build() {
    const many = octaves(), mark = many * 1000 + home
    if (mark === built) return
    built = mark; quiet()
    const bed = $('bed'), whites = many * 7 + 1; let at = 0
    bed.textContent = ''
    for (let m = home; m <= home + many * 12; m++) {
      const k = document.createElement('div'); k.dataset.midi = m
      if (NAMES[m % 12]) { k.className = 'white'; if (m % 12 === 0) k.textContent = 'C' + (m / 12 - 1); at++ }
      else { k.className = 'black'; k.style.width = 62 / whites + '%'; k.style.left = (at - .31) * 100 / whites + '%' }
      bed.appendChild(k)
    }
    $('where').textContent = 'C' + (home / 12 - 1)
    $('lower').disabled = home <= 24; $('higher').disabled = home + many * 12 >= 108
  }
  const key = (m) => $('bed').querySelector('[data-midi="' + m + '"]')
  function let_(id) {
    const m = fingers.get(id)
    if (m === undefined) return
    fingers.delete(id)
    if ([...fingers.values()].includes(m)) return
    send('o ' + m); const k = key(m); if (k) k.classList.remove('down')
  }
  function press(id, el, y) {
    const m = Number(el.dataset.midi)
    if (fingers.get(id) === m) return
    let_(id); fingers.set(id, m); el.classList.add('down')
    const r = el.getBoundingClientRect()
    // Nearer the front edge is louder, as with a longer reach.
    const deep = r.height ? Math.max(0, Math.min(1, (y - r.top) / r.height)) : .6
    send('n ' + m + ' ' + Math.round((.42 + deep * .53) * 127))
  }
  function quiet() { for (const id of [...fingers.keys()]) let_(id) }
  const bed = $('bed')
  bed.addEventListener('pointerdown', (e) => {
    const k = e.target.closest('[data-midi]')
    if (!k || e.button) return
    if (k.hasPointerCapture && k.hasPointerCapture(e.pointerId)) k.releasePointerCapture(e.pointerId)
    press(e.pointerId, k, e.clientY)
  })
  // Slide along the keys and each one sounds.
  addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return
    const el = document.elementFromPoint(e.clientX, e.clientY), k = el && el.closest('#bed [data-midi]')
    if (k) press(e.pointerId, k, e.clientY)
  })
  addEventListener('pointerup', (e) => let_(e.pointerId))
  addEventListener('pointercancel', (e) => let_(e.pointerId))
  const shift = (by) => { home = Math.max(24, Math.min(108 - octaves() * 12, home + by)); build() }
  $('lower').addEventListener('click', () => shift(-12)); $('higher').addEventListener('click', () => shift(12))
  $('sustain').addEventListener('click', () => { sustain = !sustain; $('sustain').setAttribute('aria-pressed', String(sustain)); send('p ' + (sustain ? 1 : 0)) })

  /* ---------- the phone itself ---------- */
  // Android and iPad can fill the screen; an iPhone does it from the Home Screen.
  const root = document.documentElement, fill = root.requestFullscreen || root.webkitRequestFullscreen
  $('full').hidden = navigator.standalone === true || (!fill && me !== 'iPhone')
  $('full').addEventListener('click', () => {
    if (!fill) { $('tip').hidden = false; return }
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document)
    else { const p = fill.call(root); if (p && p.catch) p.catch(() => {}) }
  })
  $('gotIt').addEventListener('click', () => { $('tip').hidden = true })
  addEventListener('resize', () => { if (home + octaves() * 12 > 108) home = 108 - octaves() * 12; build() })
  // Put away with a finger down: nothing may ring on.
  document.addEventListener('visibilitychange', () => { if (document.hidden) quiet(); else if (token && line && line.readyState > 1) connect() })
  addEventListener('pagehide', quiet)
  for (const id of ['drums', 'bed']) $(id).addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
  document.addEventListener('gesturestart', (e) => e.preventDefault())
  document.addEventListener('contextmenu', (e) => e.preventDefault())

  draw()
  if (scanned) { show('room'); pair(scanned[1]) } else if (token) connect(); else show('pair')
})()
`

export function playPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0a0706">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="icon" href="/icon.svg">
<link rel="apple-touch-icon" href="/icon.png">
<meta name="apple-mobile-web-app-title" content="Levora">
<title>Play Levora</title>
<style>${CSS}</style>
</head>
<body>${HTML}<script>${JS}</script></body>
</html>`
}
