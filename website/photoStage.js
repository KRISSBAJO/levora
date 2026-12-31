/**
 * The hero's drum kit: one photograph, lit live. The room is dark until
 * something plays; every hit throws light on the drum that was struck, and
 * gold dust hangs in the beams. Tap a drum, or press 1 to 9.
 */
const PHOTO = [1536, 1024]
// Where each piece stands in the photo: centre, half width, half height, slant.
const PIECES = {
  kick: ['Kick', 766, 674, 301, 296, 0],
  snare: ['Snare', 1196, 483, 176, 87, 0],
  high: ['High tom', 938, 289, 156, 134, 0],
  mid: ['Mid tom', 602, 290, 158, 134, 0],
  floor: ['Floor tom', 329, 554, 184, 192, 0],
  hat: ['Hi-hat', 1396, 292, 123, 35, 0],
  ride: ['Ride', 353, 95, 214, 84, .11],
  splash: ['Splash', 140, 282, 137, 34, .02],
  crash: ['Crash', 1190, 95, 215, 80, -.14]
}
const NAMES = Object.keys(PIECES)
const CYMBALS = new Set(['hat', 'ride', 'splash', 'crash'])
const LAYERED = ['snare', 'hat', 'crash', 'ride', 'splash', 'high', 'mid', 'kick', 'floor']
const SPARKS = 420

const QUAD = `#version 300 es
in vec2 p;out vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`
const SCENE = `#version 300 es
precision highp float;
in vec2 v;out vec4 o;
uniform sampler2D photo,mark;
uniform vec2 size,look;uniform vec4 frame;uniform float t,life,wake,phase,pulse;
uniform vec4 spot[9];uniform vec4 hit[9];
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float smoke(vec2 p){return noise(p)*.55+noise(p*2.1+7.)*.3+noise(p*4.3+3.)*.15;}
// A shaft of light from a lamp above the picture.
float shaft(vec2 p,vec2 lamp,float aim,float wide){
 vec2 d=p-lamp;float a=atan(d.x,d.y)-aim,far=length(d);
 float streak=.55+.45*noise(vec2(a*38.+lamp.x*9.,t*.09));
 return exp(-a*a/(wide*wide))*streak*exp(-far*1.05)*smoothstep(0.,.25,far);}
// Dust: one mote in some cells of a slowly rising grid.
float dust(vec2 p,float cells,float drift,float seed){
 p=p*cells+vec2(sin(t*.11+seed)*.6,t*drift);vec2 c=floor(p),f=fract(p)-.5;
 float h=hash(c+seed);if(h<.72)return 0.;
 vec2 at=vec2(hash(c+seed+3.),hash(c+seed+8.))*.7-.35;
 at+=.1*vec2(sin(t*.5+h*40.),cos(t*.4+h*60.));
 float r=.015+.05*fract(h*91.);
 return smoothstep(r,0.,length(f-at))*(.35+.65*pow(.5+.5*sin(t*(.4+h)+h*80.),3.));}
void main(){
 vec2 px=v*size,uv=(px-frame.xy)/frame.zw;
 float wide=size.x/size.y;vec2 room=vec2((v.x-.5)*wide,v.y);
 uv-=look*.006;
 vec3 glow=vec3(0.);float lit=0.;
 // Cymbals shiver for a moment after they are struck.
 for(int i=5;i<9;i++){vec2 d=(uv-spot[i].xy)/spot[i].zw;float in_=smoothstep(1.15,.8,length(d));
  uv.y+=in_*hit[i].y*.0045*sin(t*46.+d.x*5.)*d.x;}
 vec3 pic=texture(photo,clamp(uv,.001,.999)).rgb;pic*=pic;
 vec2 margin=min(uv,1.-uv);
 float bright=dot(pic,vec3(.3,.59,.11));
 float edge=smoothstep(0.,.012,margin.y)*smoothstep(0.,.018,margin.x)
   *mix(smoothstep(0.,.11,margin.x),1.,smoothstep(.05,.28,bright))
   *(1.-smoothstep(.85,1.,uv.y));
 for(int i=0;i<9;i++){
  vec2 d=(uv-spot[i].xy)/spot[i].zw;float r=length(d),e=hit[i].x;
  lit+=e*exp(-r*r*.62)*1.5;
  // A ring of light travels outwards from the stroke.
  float ring=exp(-pow((r-.75-hit[i].z*3.2)*5.,2.))*e*.9;
  lit+=ring*.6;glow+=mix(vec3(.04,.75,1.),vec3(.65,.12,1.),spot[i].x)*e*exp(-r*r*.9)*.035;
  lit+=hit[i].w*exp(-r*r*.9)*.75;}
 // The key light wanders, and leans to where you point.
 vec2 key=vec2(.56+look.x*.26+.05*sin(t*.23),.42+look.y*.2);
 float base=.4+.95*exp(-dot((uv-key)*vec2(1.25,1.5),(uv-key)*vec2(1.25,1.5))*2.6);
 vec3 col=pic*(base*wake+lit*1.35)*edge*1.5;
 col+=pic*bright*lit*edge*1.6;
 // The name on the drum, drawn in light.
 vec2 m=(uv-vec2(.5,.615))/vec2(.105,.062);
 if(abs(m.x)<1.&&abs(m.y)<1.){vec4 w=texture(mark,vec2(m.x*.5+.5,m.y*.5+.5));
  float on=.8+.1*sin(t*.7)+hit[0].x*2.2;
  col+=(vec3(.72,.94,1.)*w.r*on+vec3(.04,.6,1.)*w.g*(on*.42))*wake;}
 float haze=.45+.9*smoke(vec2(room.x*1.6+t*.025,v.y*2.-t*.02));
 // The drum's black head stands in front of the haze.
 vec2 skin=(uv-vec2(.5,.658))/vec2(.18,.266);
 haze*=mix(.25,1.,smoothstep(.93,1.02,length(skin)));

 float sweep=sin(phase*.785398);
 float crossAim=.49+.34*sweep;
 float outer=.24+.21*cos(phase*.392699);
 vec3 ice=vec3(.025,.42,1.), violet=vec3(.52,.055,1.),gold=vec3(1.,.5,.16);
 vec3 left=mix(ice,violet,.5-.5*sweep);
 vec3 right=mix(violet,ice,.5-.5*sweep);
 float l=shaft(room,vec2(-.62,.012),crossAim,.095)+.38*shaft(room,vec2(-.62,.012),crossAim,.29);
 float r=shaft(room,vec2(.62,.012),-crossAim,.095)+.38*shaft(room,vec2(.62,.012),-crossAim,.29);
 float side=shaft(room,vec2(-.45*wide,.04),outer,.125)+shaft(room,vec2(.45*wide,.04),-outer,.125);
 float beams=l+r+side;
 vec3 wash=mix(left,right,smoothstep(-.55,.55,room.x));
 vec3 rig=left*l+right*r+gold*side*.68;
 col+=rig*haze*(.21+.24*pulse+life*.08)*wake*(1.-smoothstep(.68,.98,v.y));
 col+=pic*rig*(.9+pulse)*edge*wake;
 float rim=length(skin);
 col+=vec3(.02,.75,1.)*exp(-abs(rim-1.)*23.)*hit[0].x*.65;
 col+=vec3(.12,.16,.3)*smoke(room*1.3+4.)*.035*(1.-v.y);
 // The lit floor runs the full width of the stage.
 float ground=(v.y*size.y-frame.y)/frame.w-.8;
 col+=wash*exp(-ground*ground*90.)*exp(-room.x*room.x*.9)*(.05+life*.07)*(.5+.5*noise(vec2(room.x*22.,ground*9.)))*wake;
 vec2 q=room+look*.02;
 float motes=dust(q,9.,.05,1.)*.9+dust(q-look*.03,15.,.08,20.)*.6+dust(q+look*.05,5.,.035,50.)*.75;
 col+=vec3(1.,.68,.34)*motes*(.035+beams*.38+.025*life)*wake*smoothstep(1.02,.55,v.y);
 col+=glow;
 // Words sit on the dark floor.
 col*=mix(1.,.06,smoothstep(.82,1.,uv.y));
 col=col*(1.+col*.3)/(1.+col*.75);
 col=pow(max(col,0.),vec3(.4545));
 col+=(hash(px+fract(t)*91.)-.5)*.013;
 o=vec4(max(col,vec3(.031,.029,.031)),1.);}`
const DOTS = `#version 300 es
in vec4 a;in float b;uniform vec2 size;uniform float dpr;out float on;
void main(){on=b;gl_Position=vec4(a.x/size.x*2.-1.,1.-a.y/size.y*2.,0.,1.);gl_PointSize=a.z*dpr*(.6+b);}`
const SPARK = `#version 300 es
precision mediump float;in float on;out vec4 o;
void main(){float r=length(gl_PointCoord-.5)*2.;float c=smoothstep(1.,0.,r);o=vec4(vec3(1.,.62,.26)*c*c*on+vec3(1.,.9,.7)*pow(c,9.)*on,0.);}`

export function mountStage(canvas, poster, label) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })
  if (!gl) return null
  function program(vertex, fragment) {
    const p = gl.createProgram()
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(kind)
      gl.shaderSource(s, source); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null }
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null
  }
  const scene = program(QUAD, SCENE), sparks = program(DOTS, SPARK)
  if (!scene || !sparks) return null
  const at = (p, name) => gl.getUniformLocation(p, name)
  const u = Object.fromEntries(['photo', 'mark', 'size', 'look', 'frame', 't', 'phase', 'pulse', 'life', 'wake', 'spot', 'hit'].map((n) => [n, at(scene, n)]))
  const us = { size: at(sparks, 'size'), dpr: at(sparks, 'dpr') }
  const quad = gl.createVertexArray()
  gl.bindVertexArray(quad)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(scene, 'p')
  gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  const dots = gl.createVertexArray(), buffer = gl.createBuffer(), data = new Float32Array(SPARKS * 5)
  gl.bindVertexArray(dots); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  for (const [name, n, from] of [['a', 4, 0], ['b', 1, 16]]) {
    const i = gl.getAttribLocation(sparks, name)
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 20, from)
  }
  function texture(unit, source) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }

  const energy = Object.fromEntries(NAMES.map((n) => [n, { time: -9, power: 0, over: 0 }]))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const live = []
  const look = [0, 0], aim = [0, 0]
  let still = reduced.matches, seen = true, ready = false, frame = 0, last = 0, clock = 6, life = 0, wake = 0, chosen = null
  let box = { x: 0, y: 0, w: 1, h: 1 }, width = 1, height = 1, dpr = 1
  const now = () => performance.now() / 1000

  function size() {
    const a = canvas.getBoundingClientRect(), b = poster.getBoundingClientRect()
    width = a.width; height = a.height
    if (!width || !height) return
    box = { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }
    // Enough detail for the photo without asking a laptop for millions of extra dots.
    dpr = Math.min(devicePixelRatio, 2, Math.sqrt(2.6e6 / (width * height)))
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr)
    refresh()
  }
  let beatAt=-1, beat=0, bpm=0, phase=0
  function draw() {
    frame = 0
    if (!ready || !width) return
    const time = now(), step = Math.min(.05, time - last || .016)
    last = time
    if (!still) clock += step
    wake = still ? 1 : Math.min(1, wake + step / 1.6)
    life *= Math.exp(-step * .55)
    let busy = false
    for (let i = 0; i < 2; i++) look[i] += (aim[i] - look[i]) * Math.min(1, step * 2.6)
    const hits = new Float32Array(36)
    NAMES.forEach((name, i) => {
      const e = energy[name], age = time - e.time, fall = CYMBALS.has(name) ? 2.3 : 5.2
      const glow = e.power * Math.exp(-age * fall)
      e.over += ((name === chosen ? 1 : 0) - e.over) * Math.min(1, step * 9)
      if (glow > .004 || (e.over > .01 && e.over < .99)) busy = true
      hits.set([glow, still ? 0 : glow, still ? 9 : age, e.over], i * 4)
    })
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.BLEND)
    gl.useProgram(scene); gl.bindVertexArray(quad)
    gl.uniform1i(u.photo, 0); gl.uniform1i(u.mark, 1)
    gl.uniform2f(u.size, width, height); gl.uniform2f(u.look, still ? 0 : look[0], still ? 0 : look[1])
    gl.uniform4f(u.frame, box.x, box.y, box.w, box.h)
    const elapsed=(time-beatAt)*bpm/60
    if(!still)phase=bpm?beat+Math.min(1,elapsed):phase+step*.38
    gl.uniform1f(u.phase,phase)
    gl.uniform1f(u.pulse,still||!bpm?0:Math.exp(-elapsed*4)*(beat%4===0?1:.65))
    gl.uniform1f(u.t, clock); gl.uniform1f(u.life, Math.min(1, life)); gl.uniform1f(u.wake, wake * wake * (3 - 2 * wake))
    gl.uniform4fv(u.spot, spots); gl.uniform4fv(u.hit, hits)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    for (let i = live.length; i--;) {
      const s = live[i]
      s.age += step
      if (s.age > s.life) { live.splice(i, 1); continue }
      s.vx += Math.sin(clock * 2 + s.turn) * 14 * step; s.vx *= 1 - step * 1.1
      s.vy = s.vy * (1 - step * 1.5) - 9 * step
      s.x += s.vx * step; s.y += s.vy * step
    }
    if (live.length) {
      live.forEach((s, i) => { const k = 1 - s.age / s.life; data.set([s.x, s.y, s.size, 0, k * k * s.power * (.7 + .3 * Math.sin(s.age * 17 + s.turn))], i * 5) })
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      gl.useProgram(sparks); gl.bindVertexArray(dots)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, live.length * 5)
      gl.uniform2f(us.size, width, height); gl.uniform1f(us.dpr, dpr)
      gl.drawArrays(gl.POINTS, 0, live.length)
    }
    canvas.dataset.ready = ''
    if (seen && (!still || busy)) refresh()
  }
  function refresh() { if (!frame && seen && !document.hidden) frame = requestAnimationFrame(draw) }

  const spots = new Float32Array(NAMES.flatMap((n) => {
    const [, x, y, w, h] = PIECES[n]
    return [x / PHOTO[0], y / PHOTO[1], w / PHOTO[0], h / PHOTO[1]]
  }))
  function throwSparks(name, power) {
    if (still) return
    const [, x, y, w, h] = PIECES[name], scale = box.w / PHOTO[0], cymbal = CYMBALS.has(name)
    const count = Math.round((name === 'hat' ? 5 : cymbal ? 8 : 3) * power)
    for (let i = 0; i < count && live.length < SPARKS; i++) {
      const a = Math.random() * Math.PI * 2, far = Math.sqrt(Math.random())
      const top = cymbal ? Math.sin(a) * h * far * .6 : -h * .82 + Math.random() * h * .12
      live.push({
        x: box.x + (x + Math.cos(a) * w * far * .9) * scale, y: box.y + (y + top) * scale,
        vx: Math.cos(a) * (12 + Math.random() * 46), vy: -(22 + Math.random() * (cymbal ? 74 : 104)) * (.5 + power * .5),
        size: 1.2 + Math.random() ** 3 * 3, life: .9 + Math.random() * 1.9, age: 0, turn: Math.random() * 9, power: .4 + Math.random() * .6
      })
    }
  }
  const off = new AbortController(), on = (target, type, run, more) => target.addEventListener(type, run, { signal: off.signal, ...more })
  on(canvas,'downbeat',({detail})=>{beatAt=now();beat=detail.beat;bpm=detail.bpm;refresh()})
  on(canvas, 'strike', ({ detail }) => {
    const power = Math.min(1, detail.strength)
    const e = energy[detail.name]
    if(!e)return
    // A soft hand drum must not dim a loud stroke still ringing on the same piece.
    if (power > e.power * Math.exp(-(now() - e.time) * 5)) { e.time = now(); e.power = power }
    life = Math.min(1, life + power * .16)
    throwSparks(detail.name, power); refresh()
  })
  on(canvas, 'silence', () => { bpm=0; for (const e of Object.values(energy)) e.power = 0; refresh() })
  on(canvas, 'still', ({ detail }) => { still = detail; if (still) live.length = 0; refresh() })
  on(canvas, 'webglcontextlost', () => { canvas.hidden = true; label.hidden = true })

  function pick(e) {
    const a = canvas.getBoundingClientRect(), x = ((e.clientX - a.left - box.x) / box.w) * PHOTO[0], y = ((e.clientY - a.top - box.y) / box.h) * PHOTO[1]
    return LAYERED.find((n) => {
      const [, cx, cy, w, h, slant] = PIECES[n], dx = x - cx, dy = y - cy - dx * slant
      return (dx / w) ** 2 + (dy / Math.max(h, 44)) ** 2 < 1.1
    }) ?? null
  }
  function hint(name) {
    if (chosen === name) return
    chosen = name
    label.textContent = name ? `${PIECES[name][0]} · ${NAMES.indexOf(name) + 1}` : 'Tap a drum'
    canvas.style.cursor = name ? 'pointer' : ''
    refresh()
  }
  function play(name) { hint(name); canvas.dispatchEvent(new CustomEvent('playhit', { detail: name })) }
  let down = null
  on(canvas, 'pointerdown', (e) => {
    if (e.button) return
    const name = pick(e)
    // A finger may be scrolling the page, so a touch only plays when it lifts.
    if (e.pointerType === 'mouse') { if (name) play(name) } else down = { x: e.clientX, y: e.clientY, name }
  })
  on(canvas, 'pointerup', (e) => { if (down?.name && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) play(down.name); down = null; if (e.pointerType !== 'mouse') setTimeout(() => hint(null), 900) })
  on(canvas, 'pointercancel', () => { down = null })
  on(canvas, 'pointermove', (e) => { if (e.pointerType === 'mouse') hint(pick(e)) })
  on(canvas, 'pointerleave', () => hint(null))
  on(window, 'pointermove', (e) => { if (e.pointerType === 'mouse') { aim[0] = (e.clientX / innerWidth) * 2 - 1; aim[1] = Math.min(1, (e.clientY / innerHeight) * 2 - 1) } }, { passive: true })
  on(canvas, 'keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && /^[1-9]$/.test(e.key)) play(NAMES[Number(e.key) - 1]) })
  on(document, 'visibilitychange', () => { last = 0; refresh() })
  const sizes = new ResizeObserver(size), eyes = new IntersectionObserver(([x]) => { seen = x.isIntersecting; last = 0; refresh() })
  sizes.observe(canvas); sizes.observe(poster); eyes.observe(canvas)

  /** The Levora name: sharp in red, its halo in green. */
  function mark() {
    const c = document.createElement('canvas'), x = c.getContext('2d')
    c.width = 1024; c.height = 512
    x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 512)
    x.font = '750 200px Manrope, Arial'; x.letterSpacing = '-9px'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.globalCompositeOperation = 'lighter'
    x.shadowColor = '#0f0'; x.fillStyle = '#0f0'
    for (const blur of [90, 45, 18]) { x.shadowBlur = blur; x.fillText('Levora', 512, 262) }
    x.shadowBlur = 0; x.fillStyle = '#f00'; x.fillText('Levora', 512, 262)
    texture(1, c)
  }
  Promise.all([poster.decode(), document.fonts.load('750 200px Manrope').catch(() => {})]).then(() => {
    texture(0, poster); mark(); ready = true; size()
  }, () => { canvas.hidden = true; label.hidden = true })
  return () => { off.abort(); sizes.disconnect(); eyes.disconnect(); cancelAnimationFrame(frame) }
}
