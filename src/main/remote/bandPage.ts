/**
 * The page a musician keeps on their music stand: the chords, what comes next
 * and how soon, and messages from the leader. Self-contained, served by
 * RemoteServer. All text from the server is set with textContent.
 */

import photo from './assets/band.webp?inline'
import font from './assets/manrope.woff2?inline'

export const BAND_MANIFEST = JSON.stringify({
  name: 'Levora Band',
  short_name: 'Band',
  start_url: '/band',
  display: 'fullscreen',
  background_color: '#0a0706',
  theme_color: '#0a0706',
  icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }]
})

const CSS = `
@font-face{font-family:Manrope;src:url(${font}) format('woff2');font-weight:200 800}
:root{--bg:#0a0706;--text:#fff8f0;--muted:#ab9f95;--faint:#fff8f01f;--gold:#ffbd6b;--ink:#231204;--tint:#ffb45e;color-scheme:dark}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
html,body{margin:0;height:100%;background:var(--bg);color:var(--text);font:500 16px/1.3 Manrope,system-ui,sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased}
body{user-select:none;-webkit-user-select:none;touch-action:manipulation}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:3px solid var(--gold);outline-offset:3px}
.cut{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}

#pair{position:relative;isolation:isolate;height:100dvh;overflow:auto;display:flex;flex-direction:column;justify-content:flex-end;gap:14px;padding:24px max(22px,calc(50vw - 270px)) max(26px,env(safe-area-inset-bottom))}
#pair::before{content:'';position:fixed;inset:0;z-index:-1;background:linear-gradient(0deg,#0a0706 34%,#0a070699 62%,#0a070626),url(${photo}) 50% 0/auto 74dvh no-repeat}
@media(min-aspect-ratio:1/1){#pair::before{background:linear-gradient(0deg,#0a0706 12%,#0a070688),url(${photo}) 50% 30%/cover}}
#pair h1{font-size:clamp(42px,12vw,64px);font-weight:760;line-height:1;letter-spacing:-.05em;margin:0}
#pair p{margin:0 0 4px;color:#e6d9cd;font-size:18px}
#who{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
#who button{display:grid;justify-items:center;align-content:center;gap:7px;min-height:88px;border-radius:22px;border:1px solid #fff8f024;background:#1b1410c9;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);font-weight:700}
#who svg{width:30px;height:30px;fill:none;stroke:var(--gold);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
#who button[aria-pressed=true]{background:linear-gradient(140deg,#ffd294,#ffab55);color:var(--ink);border-color:transparent}#who [aria-pressed=true] svg{stroke:var(--ink)}
#pair input{width:100%;height:56px;border-radius:18px;border:1px solid #fff8f024;background:#1b1410c9;padding:0 18px;font-size:17px}#pair input::placeholder{color:var(--muted)}
#pair #code{letter-spacing:.4em;text-align:center;font-size:22px;font-weight:750}
#go{min-height:62px;border:0;border-radius:99px;background:linear-gradient(105deg,#ffd294,#ffab55);color:var(--ink);font-size:18px;font-weight:800}
#pair .bad{background:#4a1518;color:#ffd0d0;border-radius:16px;padding:13px 16px;font-size:16px;font-weight:650}

#stand{position:relative;isolation:isolate;overflow:hidden;height:100dvh;display:grid;grid-template:auto minmax(0,1fr) auto auto auto/minmax(0,1fr);grid-template-areas:'head' 'now' 'next' 'chart' 'map';padding:max(14px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left))}
#stand[data-kind=verse]{--tint:#7db8ff}#stand[data-kind=bridge],#stand[data-kind=vamp]{--tint:#c99bff}#stand[data-kind=percussion],#stand[data-kind=tag]{--tint:#5fd9b0}#stand[data-kind=intro],#stand[data-kind=outro]{--tint:#e9cda8}
#glow{position:absolute;z-index:-1;left:50%;top:32%;width:150vmax;height:150vmax;margin:-75vmax;color:var(--tint);opacity:.2;background:radial-gradient(closest-side,currentColor,transparent 62%);transition:color .9s;pointer-events:none}
header{grid-area:head;display:flex;align-items:center;gap:12px}
#title{flex:1;min-width:0;display:grid;gap:1px}
#song{font-size:clamp(18px,2.5vh,26px);font-weight:750;letter-spacing:-.02em}
#key{color:var(--muted);font-size:clamp(13px,1.7vh,17px);font-weight:600}
#dot{width:9px;height:9px;border-radius:50%;background:#ffc65c;flex:none}
#dot.on{background:#41c98f;box-shadow:0 0 12px #41c98f}
#view{flex:none;height:42px;width:96px;border-radius:99px;border:1px solid #fff8f02e;background:#fff8f00d;padding:0 10px;font-size:14px;font-weight:700;appearance:none;-webkit-appearance:none;text-align:center;text-overflow:ellipsis}
#view option,#view optgroup{background:#1b1410;color:var(--text)}

#now{grid-area:now;container-type:size;display:grid;place-items:center;min-height:0;margin:10px 0}
#dial{position:relative;width:min(100cqw,100cqh);aspect-ratio:1;display:grid;place-items:center}
#dial svg{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg);overflow:visible}
#dial circle{fill:none;stroke-width:5}
#track{stroke:var(--faint)}#done{stroke:var(--tint);transition:stroke .9s}
#core{display:grid;justify-items:center;width:76%;text-align:center}
.tag{font-size:clamp(17px,min(6.2cqw,6.2cqh),34px);font-weight:750;max-width:100%}
#section{color:var(--tint);transition:color .9s}#place{color:var(--muted);font-variant-numeric:tabular-nums}
#chordRow{width:100%;font-size:min(37cqw,37cqh);line-height:1.08}
#chord{display:inline-block;font-weight:780;letter-spacing:-.055em;white-space:nowrap}
#chord.word{letter-spacing:-.04em}
.q{font-size:.5em;letter-spacing:-.02em;font-weight:700}.q:first-of-type{margin-left:.04em}
.q.up{vertical-align:.24em}#chord .q.up{vertical-align:.52em}
#after{min-height:1.25em;font-size:clamp(20px,min(8cqw,8cqh),46px);font-weight:700;color:var(--muted);white-space:nowrap}
#after:not(:empty)::before{content:'→';font-weight:500;margin-right:.35em;opacity:.7}
#after .q,.bar .q{font-size:.72em}
#beats{display:flex;gap:min(2.4cqw,2.4cqh);margin-top:min(3cqw,3cqh)}
#beats i{width:min(2.6cqw,2.6cqh);height:min(2.6cqw,2.6cqh);min-width:7px;min-height:7px;border-radius:9px;background:var(--faint);transition:width .12s}
#beats i.now{width:min(8cqw,8cqh);background:var(--tint)}#beats i.now.one{background:var(--text)}

#next{grid-area:next;display:flex;align-items:center;gap:14px;min-width:0;padding:13px 20px;border-radius:24px;border:1px solid #fff8f01a;background:linear-gradient(100deg,#fff8f014,#fff8f008)}
#coming{flex:1;min-width:0}
#next .tag{font-size:clamp(13px,1.7vh,18px);color:var(--muted);font-weight:650}
#nextName{font-size:clamp(24px,3.7vh,46px);font-weight:760;line-height:1.3;margin:-.08em 0;letter-spacing:-.035em}
#left{display:flex;align-items:baseline;gap:7px;font-size:clamp(15px,2vh,22px);font-weight:700;color:var(--muted)}
#count{font-size:clamp(44px,6.6vh,84px);font-weight:780;line-height:1;letter-spacing:-.05em;font-variant-numeric:tabular-nums;color:var(--text)}
#next.soon{background:linear-gradient(105deg,#ffd294,#ffab55);border-color:transparent;color:var(--ink)}#next.soon :is(.tag,#left,#count){color:var(--ink)}

#chart{grid-area:chart;overflow:auto;max-height:29dvh;margin-top:14px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));row-gap:4px;align-content:start;scrollbar-width:none;-webkit-mask:linear-gradient(#000 calc(100% - 22px),transparent);mask:linear-gradient(#000 calc(100% - 22px),transparent);padding-bottom:18px}
#chart::-webkit-scrollbar{display:none}
.bar{position:relative;display:flex;align-items:center;justify-content:space-around;gap:4px;height:clamp(46px,6.4vh,76px);padding:0 6px;font-size:clamp(21px,3.2vh,38px);font-weight:720;letter-spacing:-.03em;min-width:0;white-space:nowrap}
.bar::before{content:'';position:absolute;left:0;top:26%;bottom:26%;width:1.5px;background:#fff8f038}
.bar.two{font-size:clamp(15px,2.3vh,28px)}
.bar.now{color:var(--bg);border-radius:15px;background:var(--tint)}.bar.now::before,.bar.now+.bar::before{opacity:0}
.bar.now.two span:not(.now):not(.q){opacity:.5}
.bar.past{color:#fff8f052}
.ahead{grid-column:1/-1;margin-top:8px;color:var(--muted);font-size:clamp(14px,1.8vh,19px);font-weight:700}
.bar.later{color:#fff8f080}
#none{grid-column:1/-1;margin:0;color:var(--muted);font-size:clamp(16px,2.1vh,22px);padding:6px 0;text-align:center}

#map{grid-area:map;display:flex;gap:5px;margin-top:10px}
#map span{flex:1 1 0;padding-top:9px;border-top:4px solid var(--faint);border-radius:2px;color:var(--muted);font-weight:650;font-size:clamp(12px,1.7vh,16px)}
#map .past{border-color:#fff8f059}#map .now{border-color:var(--tint);color:var(--text);flex-grow:1.5}

#msg{position:fixed;inset:0;z-index:3;border:0;width:100%;background:#0a0706b8;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);display:grid;place-content:center;padding:22px;text-align:center}
#msg>span{background:linear-gradient(140deg,#ffdca8,#ffab55);color:var(--ink);border-radius:40px;padding:clamp(34px,7vh,70px) clamp(28px,7vw,100px);display:block;max-width:92vw;box-shadow:0 30px 90px #ffab5545}
#msgText{display:block;font-size:clamp(46px,11vmin,124px);font-weight:800;line-height:1.02;letter-spacing:-.05em;overflow-wrap:anywhere}
#msgFrom{display:block;margin-top:16px;font-size:clamp(15px,2.2vh,21px);font-weight:650}
#lost{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);background:#ffc65c;color:#211500;border-radius:99px;padding:13px 22px;font-weight:750;z-index:2;width:max-content;max-width:92vw}

@media(min-aspect-ratio:1/1){
 #stand{grid-template:auto auto minmax(0,1fr) auto/minmax(0,1.05fr) minmax(0,1fr);grid-template-areas:'head head' 'now next' 'now chart' 'map map';column-gap:clamp(18px,4vw,64px)}
 #glow{left:27%;top:52%}#next{margin-top:14px}#chart{max-height:none;margin-top:16px}#view{width:auto;max-width:210px;padding:0 20px}
 #nextName{font-size:clamp(24px,5.4vh,60px)}#count{font-size:clamp(44px,10vh,112px)}
 .bar{height:clamp(44px,10vh,96px);font-size:clamp(20px,4.6vh,46px)}.bar.two{font-size:clamp(14px,3.1vh,32px)}
}
@media(max-height:480px){#stand{padding-top:8px;padding-bottom:8px}#next{padding:7px 18px;margin-top:4px}#chart{margin-top:8px}#now{margin:4px 0}#map{margin-top:4px}#map span{padding-top:4px}}
@media(max-height:620px) and (max-aspect-ratio:1/1){#chart{display:none}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`

const HTML = `
<main>
  <form id="pair" hidden>
    <h1>Join the band</h1>
    <p>What do you play?</p>
    <div id="who"></div>
    <input id="name" maxlength="40" placeholder="Or type your name" aria-label="Your name">
    <input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" required placeholder="Code" aria-label="Code on the Levora computer">
    <p id="pairError" class="bad" role="alert" hidden></p>
    <button id="go" type="submit">Open my chart</button>
  </form>
  <div id="stand" hidden>
    <div id="glow"></div>
    <header>
      <span id="dot"></span><div id="title"><span id="song" class="cut"></span><span id="key" class="cut"></span></div>
      <select id="view" aria-label="Show chords for">
        <option value="0">Standard</option>
        <optgroup label="Guitar with a capo"><option value="-1">Capo 1</option><option value="-2">Capo 2</option><option value="-3">Capo 3</option><option value="-4">Capo 4</option><option value="-5">Capo 5</option><option value="-6">Capo 6</option><option value="-7">Capo 7</option></optgroup>
        <optgroup label="Horns"><option value="2">B♭ trumpet, tenor sax</option><option value="9">E♭ alto sax</option><option value="7">F horn</option></optgroup>
      </select>
    </header>
    <section id="now"><div id="dial">
      <svg viewBox="0 0 200 200" aria-hidden="true"><mask id="cuts" maskUnits="userSpaceOnUse" x="-10" y="-10" width="220" height="220"><circle id="gaps" cx="100" cy="100" r="96" stroke="#fff"/></mask><g mask="url(#cuts)"><circle id="track" cx="100" cy="100" r="96"/><circle id="done" cx="100" cy="100" r="96" pathLength="1000" stroke-dasharray="0 2000"/></g></svg>
      <div id="core"><div class="tag cut"><span id="section"></span> <span id="place"></span></div><div id="chordRow"><span id="chord"></span></div><div id="after"></div><div id="beats"></div></div>
    </div></section>
    <section id="next"><div id="coming"><div class="tag">Next</div><div id="nextName" class="cut"></div></div><div id="left"><b id="count"></b><span id="unit"></span></div></section>
    <div id="chart"></div>
    <div id="map"></div>
  </div>
  <button id="msg" type="button" hidden><span><strong id="msgText"></strong><small id="msgFrom"></small></span></button>
  <div id="lost" role="status" hidden>Reconnecting. The band plays on.</div>
</main>
`

const JS = `
(() => {
  const KEY = 'levora.remote.token', VIEW = 'levora.band.view'
  const $ = (id) => document.getElementById(id)
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el }
  let token = localStorage.getItem(KEY) || ''
  let source = null, state = null, message = null, msgTimer = 0, drawn = '', lastBar = -1

  /* ---------- joining ---------- */
  const say = (text) => { $('pairError').textContent = text; $('pairError').hidden = !text }
  const show = (id) => { $('pair').hidden = id !== 'pair'; $('stand').hidden = id !== 'stand' }
  const PLAYS = {
    Keys: 'M3 6h18v12H3zM9 13v5M15 13v5M7.500 6v7h3V6M13.500 6v7h3V6',
    Guitar: 'M20.500 3.500l-8 8M18.500 2.500l3 3M12.500 11.500c1.500 1.500 1 3-.5 3.500s-1 2.500-2.500 4-4.500 1.500-6-.5-1.500-4.500 0-6 3.500-1 4-2.500 2-2 3.500-.5zM8.500 15.500l.010.010',
    Bass: 'M4 9v6M4 12h3l3-7 4 14 3-7h3M20 9v6',
    Drums: 'M4 8c0-1.700 3.600-3 8-3s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zM4 8v8c0 1.700 3.600 3 8 3s8-1.300 8-3V8M8 10.500v8M16 10.500v8',
    Singer: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M8.500 21h7',
    Horns: 'M3 10v4M3 12h11c3 0 5-2 7-5v10c-2-3-4-5-7-5M8 12v4a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-4M9.500 9v3M12.500 9v3'
  }
  for (const n of Object.keys(PLAYS)) {
    const b = make('button')
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + PLAYS[n] + '"/></svg>' // Our own drawing, never text from outside.
    b.appendChild(make('span', '', n)); b.type = 'button'; b.setAttribute('aria-pressed', 'false')
    b.addEventListener('click', () => { $('name').value = n; pick() })
    $('who').appendChild(b)
  }
  const pick = () => { for (const b of $('who').children) b.setAttribute('aria-pressed', String(b.textContent === $('name').value)) }
  $('name').addEventListener('input', pick)
  // The square code on the computer carries the number, so nobody has to type it.
  const scanned = /^#(\\d{6})$/.exec(location.hash)
  if (scanned) { $('code').value = scanned[1]; $('code').hidden = true; history.replaceState(null, '', location.pathname) }

  function forget(why) {
    localStorage.removeItem(KEY); token = ''
    if (source) source.close(); source = null
    $('lost').hidden = true; hear(null); show('pair'); say(why || '')
  }
  $('pair').addEventListener('submit', async (e) => {
    e.preventDefault(); say('')
    try {
      const r = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('code').value, name: $('name').value || 'Musician', screen: true }) })
      const b = await r.json()
      if (!r.ok) throw new Error(b.error || 'That did not work.')
      token = b.token; localStorage.setItem(KEY, token); connect()
    } catch (err) { $('code').hidden = false; say(err.message === 'Failed to fetch' ? 'Cannot reach Levora. Is this tablet on the same Wi-Fi?' : err.message) }
  })

  /* ---------- live ---------- */
  function online(on) { $('dot').classList.toggle('on', on); $('lost').hidden = on }
  function connect() {
    show('stand')
    if (source) source.close()
    source = new EventSource('/api/events?token=' + encodeURIComponent(token))
    source.addEventListener('hello', () => online(true))
    source.addEventListener('state', (e) => { state = JSON.parse(e.data); render() })
    source.addEventListener('message', (e) => hear(JSON.parse(e.data)))
    source.addEventListener('revoked', () => forget('This screen was removed on the Levora computer.'))
    source.onerror = async () => {
      online(false)
      try { const r = await fetch('/api/me', { headers: { Authorization: 'Bearer ' + token } }); if (r.status === 401) forget('Join again with a new code.') } catch {}
    }
  }

  function hear(m) {
    clearTimeout(msgTimer); message = m; $('msg').hidden = !m
    if (!m) return
    $('msgText').textContent = m.text
    $('msgFrom').textContent = (m.from ? 'From ' + m.from + '. ' : '') + 'Tap when you have seen it'
    msgTimer = setTimeout(() => hear(null), Math.max(1000, m.left))
  }
  $('msg').addEventListener('click', () => {
    if (!message) return
    fetch('/api/seen', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ id: message.id }) }).catch(() => {})
    hear(null)
  })

  /* ---------- chords for this instrument ---------- */
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
  const pc = (n) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? 11 : 0)) % 12
  let shift = Number(localStorage.getItem(VIEW)) || 0
  $('view').value = String(shift)
  $('view').addEventListener('change', () => { shift = Number($('view').value); localStorage.setItem(VIEW, String(shift)); drawn = ''; render() })
  let flats = false
  const move = (n) => (flats ? FLAT : SHARP)[(pc(n) + shift + 12) % 12]
  const pretty = (t) => t.replace(/([A-G])b/g, '$1♭').replace(/#/g, '♯')
  function chord(c) {
    const m = /^([A-G][#b]?)([^\\/]*)(?:\\/([A-G][#b]?))?$/.exec(c)
    if (!m) return c
    return pretty(shift ? move(m[1]) + m[2] + (m[3] ? '/' + move(m[3]) : '') : c)
  }
  // Printed like sheet music: the root large, what follows it small.
  function put(el, text) {
    el.textContent = ''
    const m = /^([A-G])([♯♭]?)([^\\/]*)(\\/.*)?$/.exec(text)
    if (!m) { el.textContent = text; return }
    el.appendChild(document.createTextNode(m[1]))
    if (m[2]) el.appendChild(make('span', 'q up', m[2]))
    if (m[3]) el.appendChild(make('span', 'q', m[3]))
    if (m[4]) el.appendChild(make('span', 'q', m[4]))
  }
  const KINDS = ['verse', 'bridge', 'vamp', 'percussion', 'tag', 'intro', 'outro']
  let lastBeat = '', beatAt = 0, lastPart = 0, cuts = 0
  /* The ring: one piece a bar, filled as the section plays. */
  function ring(s, playing) {
    const bars = Math.max(1, s.sectionBars), around = 2 * Math.PI * 96
    if (bars !== cuts) { cuts = bars; const one = around / bars, gap = bars > 1 ? Math.min(3.4, one * .3) : 0; $('gaps').setAttribute('stroke-dasharray', (one - gap) + ' ' + gap) }
    const part = playing ? ((s.sectionBar - 1) * s.beatsPerBar + (s.beat - 1) % s.beatsPerBar + 1) / (bars * s.beatsPerBar) : 0
    const mark = s.transport + s.bar + '.' + s.beat, t = Date.now()
    if (mark !== lastBeat) {
      const took = Math.min(1.5, Math.max(.12, (t - beatAt) / 1000))
      $('done').style.transition = part > lastPart ? 'stroke .9s,stroke-dasharray ' + took + 's linear' : 'stroke .9s'
      lastBeat = mark; beatAt = t; lastPart = part
      if (playing && $('glow').animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) $('glow').animate([{ opacity: s.beat % s.beatsPerBar === 1 ? .38 : .27 }, { opacity: .2 }], { duration: 420, easing: 'ease-out' })
    }
    $('done').setAttribute('stroke-dasharray', part * 1000 + ' 2000')
    // Attributes do not animate; the same value as a style does.
    $('done').style.strokeDasharray = part * 1000 + ' 2000'
  }

  function keyName(k) {
    const m = /^([A-G][#b]?)(.*)$/.exec(k)
    if (!m) return ''
    const minor = /^\\s*m/.test(m[2])
    const home = (pc(m[1]) + shift + 12 + (minor ? 3 : 0)) % 12
    flats = [5, 10, 3, 8, 1].includes(home)
    return pretty((shift ? move(m[1]) : m[1]) + m[2])
  }

  function render() {
    const s = state
    if (!s || $('stand').hidden) return
    const c = s.chart, playing = s.transport === 'playing', stopped = s.transport === 'stopped'
    $('song').textContent = (s.song || 'Free play') + (s.songCount > 1 ? '  ' + s.songIndex + '/' + s.songCount : '')
    const key = keyName(c.key)
    $('key').textContent = [key && 'Key ' + key, s.bpm + ' BPM', s.timeSignature].filter(Boolean).join('  ·  ')
    $('section').textContent = s.transport === 'count-in' ? 'Counting in' : s.section
    $('place').textContent = playing ? s.sectionBar + '/' + s.sectionBars : ''
    $('stand').dataset.kind = KINDS.find((k) => s.section.toLowerCase().includes(k)) || ''
    ring(s, playing)

    // The chord now, and the one after it.
    const at = playing ? s.sectionBar - 1 : 0, bar = c.bars[at] || []
    const slot = playing && bar.length ? Math.min(bar.length - 1, Math.floor((s.beat - 1) / (s.beatsPerBar / bar.length))) : 0
    const now = c.chord || bar[0] || ''
    const line = [].concat(...c.bars.slice(at).map((b, i) => i ? b : b.slice(slot + 1)), ...(c.counting ? c.nextBars : []))
    const after = c.live ? '' : line.find((x) => x !== now) || ''
    // Nobody plays chords: the part itself is the big word.
    put($('chord'), now ? chord(now) : c.live ? '…' : s.section)
    $('chord').className = now ? '' : 'word'
    put($('after'), now && after ? chord(after) : '')
    // A long chord shrinks until it fits inside the ring.
    const row = $('chordRow'); row.style.fontSize = ''
    const room = row.clientWidth, need = $('chord').offsetWidth
    if (room && need > room) row.style.fontSize = parseFloat(getComputedStyle(row).fontSize) * room / need * .97 + 'px'

    const beats = $('beats'); beats.textContent = ''
    for (let i = 1; i <= s.beatsPerBar; i++) beats.appendChild(make('i', !stopped && i === (s.beat - 1) % s.beatsPerBar + 1 ? 'now' + (i === 1 ? ' one' : '') : ''))

    // What comes next: bars, then beats in the last one.
    const last = c.barsLeft <= 1
    $('nextName').textContent = stopped ? s.nextSong || 'Waiting for the band' : c.counting ? c.next : c.next + ' again'
    document.querySelector('#next .tag').textContent = stopped ? (s.nextSong ? 'Next song' : 'Ready') : 'Next'
    $('count').textContent = c.counting ? (last ? c.beatsLeft : c.barsLeft) : ''
    $('unit').textContent = c.counting ? (last ? (c.beatsLeft === 1 ? 'beat' : 'beats') : 'bars') : ''
    $('next').classList.toggle('soon', c.counting && last)

    // The chart and the map are drawn once a section, then only marked.
    const sig = JSON.stringify([c.bars, c.nextBars, c.next, c.sections, c.live, shift, key])
    if (sig !== drawn) {
      drawn = sig; lastBar = -1
      const chart = $('chart'); chart.textContent = ''
      if (c.live || !c.bars.length) chart.appendChild(make('p', '', c.live ? 'Following the live player.' : 'No chords written for this part.')).id = 'none'
      const row = (b, cls) => { const el = make('div', cls + (b.length > 1 ? ' two' : '')); for (const x of b) { const w = make('span'); put(w, chord(x)); el.appendChild(w) } chart.appendChild(el) }
      if (!c.live) {
        for (const b of c.bars) row(b, 'bar')
        // Read ahead: how the next part begins.
        if (c.nextBars.length) { chart.appendChild(make('div', 'ahead', 'Then ' + c.next)); for (const b of c.nextBars) row(b, 'bar later') }
      }
      $('map').textContent = ''
      for (const n of c.sections) $('map').appendChild(make('span', 'cut', n))
    }
    const bars = $('chart').querySelectorAll('.bar:not(.later)')
    bars.forEach((el, i) => {
      el.classList.toggle('now', playing && i === at); el.classList.toggle('past', playing && i < at)
      ;[...el.children].forEach((x, j) => x.classList.toggle('now', playing && i === at && j === slot))
    })
    if (at !== lastBar) { lastBar = at; if (bars[at] && bars[at].scrollIntoView) bars[at].scrollIntoView({ block: 'nearest' }) }
    ;[...$('map').children].forEach((el, i) => { el.className = 'cut' + (i === c.index ? ' now' : i < c.index ? ' past' : c.counting && c.next === c.sections[i] && i === c.sections.indexOf(c.next, c.index + 1) ? ' next' : '') })
  }

  addEventListener('resize', render)
  document.addEventListener('contextmenu', (e) => e.preventDefault())
  if (token) connect(); else show('pair')
})()
`

export function bandPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0a0706">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="/band.webmanifest">
<link rel="icon" href="/icon.svg">
<link rel="apple-touch-icon" href="/icon.png">
<title>Levora Band</title>
<style>${CSS}</style>
</head>
<body>${HTML}<script>${JS}</script></body>
</html>`
}
