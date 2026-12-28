/**
 * The page phones open. Self-contained (no files, no internet), served by
 * RemoteServer. All text from the server is set with textContent.
 */

export const REMOTE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a99dff"/><stop offset="1" stop-color="#5a45e6"/></linearGradient></defs><rect width="32" height="32" fill="#07080d"/><path d="M5 28V15.5C5 9.4 9.9 4.5 16 4.5S27 9.4 27 15.5V28z" fill="url(#g)"/><g fill="#fff"><rect x="10" y="19" width="3" height="6" rx="1.5" opacity=".7"/><rect x="14.5" y="15.5" width="3" height="9.5" rx="1.5" opacity=".85"/><rect x="19" y="11.5" width="3" height="13.5" rx="1.5"/></g></svg>`

export const REMOTE_MANIFEST = JSON.stringify({
  name: 'Levora Remote',
  short_name: 'Levora',
  start_url: '/',
  display: 'standalone',
  background_color: '#07080d',
  theme_color: '#07080d',
  icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }]
})

const CSS = `
:root{--bg:#07080d;--surface:#0f111a;--raised:#171a26;--line:#262a3c;--text:#eceaf4;--muted:#8a8fa6;--accent:#9184ff;--ink:#0c0a1f;--ok:#41c98f;--danger:#f2555a;color-scheme:dark}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--text);font:16px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
body{min-height:100dvh;display:flex;flex-direction:column;user-select:none;-webkit-user-select:none;touch-action:manipulation}
main{flex:1;display:flex;flex-direction:column;gap:12px;padding:max(12px,env(safe-area-inset-top)) 14px max(14px,env(safe-area-inset-bottom));max-width:560px;width:100%;margin:0 auto}
[hidden]{display:none!important}
h1{font-size:22px;margin:4px 0 0}
.muted{color:var(--muted)}
.small{font-size:13px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:14px}
.row{display:flex;align-items:center;gap:8px}
.grow{flex:1;min-width:0}
.dot{width:9px;height:9px;border-radius:50%;background:var(--line);flex:none}
.dot.on{background:var(--ok)}
.truncate{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
input{width:100%;height:52px;border-radius:14px;border:1px solid var(--line);background:var(--raised);color:var(--text);font:inherit;font-size:20px;padding:0 14px}
#code{letter-spacing:.5em;text-align:center;font-size:28px;font-weight:700}
label{display:flex;flex-direction:column;gap:6px;font-size:14px;color:var(--muted)}
button{font:inherit;color:inherit;border:1px solid var(--line);background:var(--raised);border-radius:16px;min-height:60px;font-weight:700;font-size:17px;cursor:pointer}
button:disabled{opacity:.35}
button.primary{background:var(--accent);color:var(--ink);border-color:transparent}
button.on{background:var(--accent);color:var(--ink);border-color:transparent}
button.pressed{transform:scale(.97);filter:brightness(1.2)}
.grid{display:grid;gap:8px}
.g2{grid-template-columns:1fr 1fr}.g3{grid-template-columns:1fr 1fr 1fr}
.big{min-height:84px;font-size:22px}
.panic{background:var(--danger);color:#fff;border-color:transparent;min-height:76px;font-size:22px;letter-spacing:.2em}
.song{font-size:20px;font-weight:700}
.section{font-size:30px;font-weight:800;line-height:1.1}
.beats{display:flex;gap:6px;margin-top:8px}
.beats span{flex:1;height:8px;border-radius:4px;background:var(--raised)}
.beats span.now{background:var(--accent)}
.beats span.now.one{background:var(--text)}
.stats{display:flex;gap:16px;margin-top:10px;font-size:14px;color:var(--muted)}
.stats b{color:var(--text);font-size:20px}
.bars{display:inline-flex;gap:3px;align-items:flex-end;vertical-align:-2px}
.bars i{width:6px;border-radius:2px;background:var(--raised)}
.bars i.lit{background:var(--accent)}
.banner{border-radius:14px;padding:10px 12px;font-size:14px;font-weight:600}
.warn{background:#3b2a10;color:#f8d48a}
.bad{background:#3a1416;color:#ffb4b4}
.next{margin-top:8px;font-size:15px;color:var(--accent);font-weight:600}
`

const HTML = `
<main>
  <section id="pair" hidden>
    <div class="row"><img src="/icon.svg" width="40" height="40" alt=""><h1>Levora Remote</h1></div>
    <p class="muted">On the Levora computer: <b>Settings › Phone remote › Pair a phone</b>. Type the code it shows.</p>
    <form id="pairForm" class="grid">
      <label>Pairing code<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" required></label>
      <label>Name for this phone<input id="name" maxlength="40" placeholder="e.g. Worship leader"></label>
      <button class="primary" type="submit">Pair</button>
      <p id="pairError" class="banner bad" role="alert" hidden></p>
    </form>
  </section>

  <section id="live" hidden>
    <div class="row small muted">
      <span id="conn" class="dot"></span><span id="connText" class="grow truncate">Connecting…</span>
      <span id="who" class="truncate"></span>
    </div>
    <p id="offline" class="banner warn" hidden>Lost the connection to Levora. Reconnecting… The drummer keeps playing.</p>
    <p id="locked" class="banner warn" hidden>The stage is locked: only Stop and Panic work.</p>
    <p id="msg" class="banner bad" role="alert" hidden></p>
    <div class="card" aria-live="polite">
      <div class="row small muted"><span id="pos"></span><span id="service" class="grow truncate"></span></div>
      <div id="song" class="song truncate">Free play</div>
      <div class="row"><div id="section" class="section grow truncate">—</div><div id="sectionBar" class="muted"></div></div>
      <div id="beats" class="beats"></div>
      <div class="stats">
        <span><b id="bpm">—</b> BPM</span><span id="sig"></span><span><b id="feel">—</b></span>
        <span><span id="intensity" class="bars"></span></span>
      </div>
      <div id="next" class="next"></div>
    </div>
    <p id="viewOnly" class="banner warn" hidden>This phone can watch but not control. The operator can change that on the Levora computer.</p>
    <div id="controls" class="grid">
      <div class="grid g2">
        <button id="play" class="big primary" data-action="play">Play</button>
        <button class="big" data-action="count-in">Count in</button>
      </div>
      <div class="grid g2">
        <button id="worship" data-action="worship">Worship</button>
        <button id="praise" data-action="praise">Praise</button>
      </div>
      <div class="grid g3">
        <button data-action="fill">Fill</button>
        <button id="repeat" data-action="repeat">Repeat</button>
        <button data-action="break">Break</button>
      </div>
      <div class="grid g3">
        <button data-action="bring-down">Down</button>
        <button data-action="build">Build</button>
        <button data-action="ending">Ending</button>
      </div>
      <div class="grid g2">
        <button id="prev" data-action="previous-song">◀ Song</button>
        <button id="nextSong" data-action="next-song">Song ▶</button>
      </div>
      <div class="grid g3">
        <button id="pad" data-action="pad">Pad</button>
        <button data-action="tap">Tap tempo</button>
        <button id="click" data-action="metronome">Click</button>
      </div>
    </div>
    <div class="grid">
      <button id="stop" data-action="stop">Stop</button>
      <button class="panic" data-action="panic">PANIC</button>
    </div>
    <button id="unpair" type="button" style="min-height:40px;background:none;border:none;color:var(--muted);font-weight:500;font-size:14px">Unpair this phone</button>
  </section>
</main>
`

const JS = `
(() => {
  const KEY = 'levora.remote.token'
  const $ = (id) => document.getElementById(id)
  let token = localStorage.getItem(KEY) || ''
  let role = 'control'
  let source = null
  let state = null
  let msgTimer = 0

  const show = (id) => { $('pair').hidden = id !== 'pair'; $('live').hidden = id !== 'live' }
  const flash = (text) => {
    $('msg').textContent = text; $('msg').hidden = false
    clearTimeout(msgTimer); msgTimer = setTimeout(() => { $('msg').hidden = true }, 4000)
  }

  function forget() {
    localStorage.removeItem(KEY); token = ''
    if (source) source.close(); source = null
    show('pair')
  }

  $('pairForm').addEventListener('submit', async (e) => {
    e.preventDefault()
    $('pairError').hidden = true
    try {
      const r = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: $('code').value, name: $('name').value }) })
      const b = await r.json()
      if (!r.ok) throw new Error(b.error || 'Pairing failed.')
      token = b.token; localStorage.setItem(KEY, token)
      connect()
    } catch (err) {
      $('pairError').textContent = err.message === 'Failed to fetch' ? 'Cannot reach Levora. Is this phone on the same Wi-Fi?' : err.message
      $('pairError').hidden = false
    }
  })

  function online(on) {
    $('conn').classList.toggle('on', on)
    $('connText').textContent = on ? 'Connected to Levora' : 'Reconnecting…'
    $('offline').hidden = on
    render()
  }

  function connect() {
    show('live')
    if (source) source.close()
    source = new EventSource('/api/events?token=' + encodeURIComponent(token))
    source.addEventListener('hello', (e) => {
      const h = JSON.parse(e.data); role = h.role
      $('who').textContent = h.name
      online(true)
    })
    source.addEventListener('state', (e) => { state = JSON.parse(e.data); render() })
    source.addEventListener('revoked', () => { forget(); $('pairError').textContent = 'This phone was removed on the Levora computer.'; $('pairError').hidden = false })
    source.onerror = async () => {
      online(false)
      // A forgotten phone gets 401: go back to pairing instead of retrying forever.
      try { const r = await fetch('/api/me', { headers: { Authorization: 'Bearer ' + token } }); if (r.status === 401) forget() } catch {}
    }
  }

  function render() {
    const connected = $('conn').classList.contains('on')
    const s = state
    const control = role === 'control'
    $('viewOnly').hidden = control
    $('controls').hidden = !control
    $('stop').hidden = !control
    document.querySelector('.panic').hidden = !control
    if (!s) return
    $('pos').textContent = s.songCount ? s.songIndex + '/' + s.songCount : ''
    $('service').textContent = s.service
    $('song').textContent = s.song || 'Free play'
    $('section').textContent = s.transport === 'count-in' ? 'Count-in' : s.section
    $('sectionBar').textContent = s.transport === 'stopped' ? 'Stopped' : 'bar ' + s.sectionBar + '/' + s.sectionBars
    const beats = $('beats'); beats.textContent = ''
    for (let i = 1; i <= s.beatsPerBar; i++) {
      const el = document.createElement('span')
      if (s.transport !== 'stopped' && i === s.beat) el.className = 'now' + (i === 1 ? ' one' : '')
      beats.appendChild(el)
    }
    $('bpm').textContent = s.bpm
    $('sig').textContent = s.timeSignature
    $('feel').textContent = s.feel === 'praise' ? 'Praise' : 'Worship'
    const bars = $('intensity'); bars.textContent = ''
    for (let i = 1; i <= 5; i++) { const b = document.createElement('i'); b.style.height = (6 + i * 3) + 'px'; if (i <= s.intensity) b.className = 'lit'; bars.appendChild(b) }
    $('next').textContent = s.next + (s.nextSong && s.transport === 'stopped' ? ' · Next song: ' + s.nextSong : '')
    $('locked').hidden = !s.locked
    const playing = s.transport !== 'stopped'
    $('play').textContent = playing ? 'Playing' : 'Play'
    $('play').disabled = playing
    $('worship').classList.toggle('on', s.feel === 'worship')
    $('praise').classList.toggle('on', s.feel === 'praise')
    $('repeat').classList.toggle('on', s.repeat)
    $('pad').classList.toggle('on', s.pad)
    $('click').textContent = s.metronome ? 'Click on' : 'Click off'
    $('click').classList.toggle('on', s.metronome)
    $('prev').disabled = playing || s.songIndex <= 1
    $('nextSong').disabled = playing || !s.songCount || s.songIndex >= s.songCount
    for (const b of document.querySelectorAll('[data-action]')) {
      const a = b.dataset.action
      const always = a === 'stop' || a === 'panic'
      if (!connected || (s.locked && !always)) b.disabled = true
      else if (b.id !== 'play' && b.id !== 'prev' && b.id !== 'nextSong') b.disabled = false
    }
  }

  async function send(action, button) {
    button.classList.add('pressed'); setTimeout(() => button.classList.remove('pressed'), 120)
    if (navigator.vibrate) navigator.vibrate(action === 'panic' ? 40 : 12)
    try {
      const r = await fetch('/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ action }) })
      if (r.status === 401) return forget()
      if (!r.ok) { const b = await r.json().catch(() => ({})); flash(b.error || 'Levora did not accept that.') }
    } catch { flash('Not sent: no connection to Levora.') }
  }

  // Act on press, not release, like the desktop stage; keyboard and screen readers use click.
  for (const b of document.querySelectorAll('[data-action]')) {
    b.addEventListener('pointerdown', (e) => { if (e.button === 0 && !b.disabled) { e.preventDefault(); send(b.dataset.action, b) } })
    b.addEventListener('click', (e) => { if (e.detail === 0 && !b.disabled) send(b.dataset.action, b) })
  }
  $('unpair').addEventListener('click', () => { if (confirm('Unpair this phone? You will need a new code to control Levora.')) forget() })
  document.addEventListener('contextmenu', (e) => e.preventDefault())
  if (token) connect(); else show('pair')
})()
`

export function remotePage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#07080d">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg">
<link rel="apple-touch-icon" href="/icon.svg">
<title>Levora Remote</title>
<style>${CSS}</style>
</head>
<body>${HTML}<script>${JS}</script></body>
</html>`
}
