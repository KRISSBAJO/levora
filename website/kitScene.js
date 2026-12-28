import * as T from './assets/three.js'

export function mountKit(canvas,label,rotate,onLost){
  const concert = canvas.id === 'kit'
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if(!context)return null
  const renderer = new T.WebGLRenderer({canvas,context,alpha:true,antialias:true})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=concert ? .82 : .94
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(24,1,.1,80)
  const kit=new T.Group()
  scene.add(kit)
  const pi=Math.PI, tau=pi*2
  function texture(w,h,paint){
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    paint(c.getContext('2d'),w,h)
    const tex=new T.CanvasTexture(c)
    tex.colorSpace=T.SRGBColorSpace
    return tex
  }
  // A panoramic studio with long softboxes reflected along the shells and stands.
  const studio=texture(1024,512,(c,w,h)=>{
    c.fillStyle='#121214';c.fillRect(0,0,w,h)
    for(const [x,y,a,b,color] of [
      [0,0,1024,150,'#777373'],[0,330,1024,180,'#231816'],
      [5,92,85,181,'#ffce92'],[112,105,12,235,'white'],[170,95,130,90,'#ffe3bc'],
      [365,108,65,220,'white'],[453,150,9,200,'#ffe2ab'],[530,145,35,122,'#fff9ed'],
      [596,110,110,158,'#c6d2ed'],[725,95,8,260,'white'],[835,75,106,233,'#ffc087'],
      [970,152,14,185,'#fff'],[0,304,1024,5,'#dbc7b9']]){
      c.fillStyle=color;c.fillRect(x,y,a,b)
    }
  })
  studio.mapping=T.EquirectangularReflectionMapping
  scene.environment=studio;scene.environmentIntensity=2.1
  function light(x,y,z,color,power){
    const l=new T.DirectionalLight(color,power)
    l.position.set(x,y,z);scene.add(l)
    if(x<0){
      l.castShadow=true
      l.shadow.mapSize.set(1536,1536)
      l.shadow.normalBias=.008
      l.shadow.bias=-.00035
    }
  }
  light(-3,6,4,0xfff1df,2.1);light(2,4,-3,0xffb257,5);light(5,2,3,0xd7e1ff,1)
  if(concert){
    light(-5,3,-4,0x58caff,3.4)
    light(5,3,-5,0xff5296,3.6)
  }
  const metal=(color,roughness=.22,metalness=.94,map=null)=>new T.MeshStandardMaterial({color,roughness,metalness,map})
  const chrome=metal(0xe5e4e2,.16),black=metal(0x151417,.5,.22),rubber=metal(0x090909,.83,0)
  const head=metal(0x65605b,.55,.08),brass=metal(0xe0a752,.27)
  const wood=texture(1024,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    for(const [s,v] of [[0,'#321307'],[.2,'#9d431b'],[.49,'#dc7029'],[.76,'#9c3e13'],[1,'#441806']])g.addColorStop(s,v)
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(let i=0;i<1250;i++){
      c.strokeStyle=i%3?'#33080020':'#ffba5925';c.lineWidth=Math.random()*2
      const y=Math.random()*h
      c.beginPath()
      for(let x=0;x<=w;x+=8)c.lineTo(x,y+4*Math.sin(x*.018+y*.04)+3*Math.sin(x*.04+y*.13)+Math.random()*2)
      c.stroke()
    }
  })
  const shell=metal(concert ? 0xcbb6ae : 0xffdbc1,.2,.39,wood)
  const skin=texture(1024,1024,(c,w,h)=>{
    const grad=c.createRadialGradient(290,110,2,512,512,525)
    grad.addColorStop(0,'#28282b');grad.addColorStop(.88,'#0c0c0d');grad.addColorStop(1,'#020203')
    c.fillStyle=grad;c.fillRect(0,0,w,h);c.textAlign='center';c.fillStyle='#f4e8d8'
    c.font='bold 139px Manrope, Arial';c.fillText('Levora',512,430)
    c.strokeStyle='#77716b';c.lineWidth=9;c.beginPath();c.arc(730,730,92,0,tau);c.stroke()
    c.fillStyle='#010101';c.fill()
  })
  const face=new T.MeshBasicMaterial({map:skin})
  function mesh(parent,geo,mat,x=0,y=0,z=0){
    const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m
  }
  function group(x,y,z,parent=kit){
    const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g
  }
  const unit=new T.CylinderGeometry(1,1,1,16),axis=new T.Vector3(0,1,0)
  function cyl(g,r,h,m,y=0,x=0,z=0){
    const a=mesh(g,r>.25?new T.CylinderGeometry(1,1,1,80):unit,m,x,y,z)
    a.scale.set(r,h,r);return a
  }
  function rod(g,a,b,r=.023,m=chrome){
    const v=new T.Vector3(...a),d=new T.Vector3(...b).sub(v)
    const obj=cyl(g,r,d.length(),m)
    obj.position.copy(v.addScaledVector(d,.5))
    obj.quaternion.setFromUnitVectors(axis,d.normalize())
    return obj
  }
  function ring(g,r,y,t,m){
    const hoop=mesh(g,new T.TorusGeometry(r,t,8,96),m,0,y)
    hoop.rotation.x=pi/2
  }
  const shadowMap=texture(128,128,c=>{
    const gr=c.createRadialGradient(64,64,0,64,64,64)
    gr.addColorStop(0,'#000');gr.addColorStop(.46,'#0009');gr.addColorStop(1,'#0000')
    c.fillStyle=gr;c.fillRect(0,0,128,128)
  })
  function shadow(x,z,w,h){
    const a=mesh(kit,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false}),x,0,z)
    a.rotation.x=-pi/2
  }
  shadow(0,0,6.8,4.6);shadow(0,.45,3.5,3.2)
  function drum(x,y,z,r,h,tilt,bass=false,snare=false){
    const g=group(x,y,z);g.rotation.x=tilt
    cyl(g,r,h,snare && !concert?chrome:shell)
    const n=bass?10:8
    for(const side of [1,-1]){
      const end=side*h/2
      cyl(g,r+.006,.017,head,end)
      cyl(g,r+.026,bass?.099:.044,bass?black:chrome,end+side*.017)
      cyl(g,r-.013,.012,bass?rubber:head,end+side*(bass?.064:.039))
      ring(g,r+.022,end+side*(bass?.068:.04),.012,chrome)
      ring(g,r+.012,end-side*.018,.013,chrome)
      for(let i=0;i<n;i++){
        const angle=(i+.5)*tau/n,dx=Math.sin(angle),dz=Math.cos(angle)
        const lug=group(dx*(r+.036),end,dz*(r+.036),g)
        lug.rotation.y=angle
        cyl(lug,.014,h*.25,chrome,-side*h*.115)
        cyl(lug,.035,.054,chrome,0)
        cyl(lug,.019,.028,black,side*.039)
        const mount=mesh(lug,new T.BoxGeometry(.064,.115,.077),chrome,0,-side*h*.255,0)
        cyl(lug,.034,.12,chrome,mount.position.y,0,.025)
      }
    }
    if(bass){
      const a=mesh(g,new T.CircleGeometry(r-.018,96),face,0,h/2+.071)
      a.rotation.x=-pi/2
    }else{
      mesh(g,new T.BoxGeometry(.125,.095,.018),brass,0,0,r+.005)
      mesh(g,new T.BoxGeometry(.088,.051,.019),black,0,0,r+.01)
    }
    return g
  }
  const drums={
    kick:drum(0,1.044,.35,1,1.48,pi/2,true),
    snare:drum(1.41,1.54,-.43,.63,.44,-.08,false,true),
    high:drum(.54,2.38,.04,.513,.68,-.21),
    mid:drum(-.62,2.41,.02,.566,.748,-.21),
    floor:drum(-1.66,1.24,-.24,.727,1.18,0)
  }
  drums.mid.rotation.z=.11
  drums.high.rotation.z=-.11
  for(const s of [-1,1]){
    rod(kit,[s*.84,.74,.82],[s*1.23,.05,1.13],.037)
    cyl(kit,.064,.1,rubber,.06,s*1.23,1.13);shadow(s*1.23,1.13,.5,.38)
    rod(kit,[0,2,.24],[s*.43,2.27,.26],.047)
  }
  for(const t of [0,2.1,4.2]){
    const x=-1.66+.78*Math.sin(t),z=-.24+.78*Math.cos(t)
    rod(kit,[x,1.05,z],[x,.04,z],.026);cyl(kit,.05,.1,rubber,.05,x,z);shadow(x,z,.4,.36)
  }
  function tripod(x,z,h){
    const g=group(x,0,z)
    for(let i=0;i<3;i++){
      const foot=group(0,0,0,g);foot.rotation.y=i*tau/3+.32
      rod(foot,[0,.74,0],[0,.06,.63],.024)
      rod(foot,[0,.23,0],[0,.32,.4],.015)
      cyl(foot,.049,.105,rubber,.063,0,.63)
      shadow(x+Math.sin(foot.rotation.y)*.63,z+Math.cos(foot.rotation.y)*.63,.33,.35)
    }
    cyl(g,.036,Math.min(1.24,h),chrome,Math.min(1.24,h)/2)
    cyl(g,.024,h-.6,chrome,(h+.6)/2)
    for(const a of [.25,.71,1.19,h-.08]){
      cyl(g,.055,.095,chrome,a);cyl(g,.056,.026,black,a+.023)
      rod(g,[0,a,0],[.104,a,0],.014);cyl(g,.02,.08,chrome,a,.105)
    }
  }
  tripod(1.41,-.43,1.35)
  const bronze=texture(512,512,(c,w,h)=>{
    for(let y=0;y<h;y++){
      c.fillStyle='hsl(39,66%,'+(43+Math.random()*28)+'%)';c.fillRect(0,y,w,1)
    }
    for(let i=0;i<9000;i++){
      c.fillStyle='#29110026';c.fillRect(Math.random()*w,Math.random()*h,2,3)
    }
  })
  const cym=metal(concert ? 0xe3c7ad : 0xf9d3a4,concert ? .31 : .23,.9,bronze);cym.side=T.DoubleSide
  function cymbal(x,y,z,r,tilt,lean,hat=false){
    const sx=x*.88
    tripod(sx,z,y-.49)
    rod(kit,[sx,y-.49,z],[x,y+.085,z],.022)
    const g=group(x,y,z);g.rotation.z=tilt;g.rotation.x=lean
    const profile=[[.026,.126],[.084,.119],[.13,.096],[.174,.047],[.26,.033],[.46,.011],[.75,-.036],[1,-.095],[1,-.103]]
    const geo=new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a*r,b*r)),112)
    const uv=geo.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setY(i,profile[i%profile.length][0])
    mesh(g,geo,cym)
    ring(g,r,-.098*r,.005,brass)
    if(hat)mesh(g,geo,cym,0,-.25*r).rotation.x=pi
    cyl(g,.057,.086,rubber,.125*r+.027);cyl(g,.024,.18,chrome,.125*r+.049)
    rod(g,[-.071,.125*r+.11,0],[.071,.125*r+.11,0],.013)
    return g
  }
  const pieces={...drums,
    hat:cymbal(2.19,2.23,-.67,.651,.04,.02,true),
    ride:cymbal(-2.04,2.85,.05,1.01,-.2,.1),
    splash:cymbal(-1.38,3.58,-.84,.87,-.13,.14),
    crash:cymbal(1.71,3.38,.19,.94,.17,.14)
  }
  const labels={kick:'Kick',snare:'Snare',high:'High tom',mid:'Mid tom',floor:'Floor tom',
    hat:'Hi-hat',ride:'Ride',splash:'Splash',crash:'Crash'}
  const keys=Object.keys(pieces)
  const active=new Map()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  for(const [name,g] of Object.entries(pieces)){
    const surfaces=new Map()
    g.traverse(obj=>{
      if(!obj.isMesh)return
      obj.userData.voice=name
      if(![face,head,chrome,shell,cym].includes(obj.material))return
      if(!surfaces.has(obj.material)){
        const m=obj.material.clone()
        if(m.emissive){m.emissive.set(0xff8b29);m.emissiveIntensity=0}
        surfaces.set(obj.material,m)
      }
      obj.material=surfaces.get(obj.material)
    })
    g.userData={y:g.position.y,rotation:g.rotation.clone(),surfaces}
  }
  let chosen=null
  function animateHit(name,age,power){
    const g=pieces[name], rest=g.userData
    const ringing=!drums[name] && name!=='hat'
    const amplitude=power*Math.exp(-age*(ringing?4.4:14))
    const pulse=amplitude*Math.sin(age*(ringing?33:49))
    g.rotation.copy(rest.rotation)
    g.position.y=rest.y
    g.scale.setScalar(1)
    if(!reduced.matches){
      if(!drums[name]){
        g.rotation.x+=pulse*(ringing?.19:.085)
        g.rotation.z-=pulse*.072
      }else if(name==='kick')g.scale.setScalar(1+pulse*.042)
      else g.position.y-=pulse*.095
    }
    for(const m of rest.surfaces.values()){
      const glow=power*Math.exp(-age*10)+(name===chosen?.42:0)
      if(m.emissive)m.emissiveIntensity=glow*.64
      else m.color.setRGB(1+glow*8,1+glow*3,1)
    }
  }
  const events=new AbortController()
  canvas.addEventListener('strike',({detail})=>{
    active.set(detail.name,{time:performance.now(),power:detail.strength})
    refresh()
  },{signal:events.signal})
  canvas.addEventListener('silence',()=>{
    for(const name of active.keys())animateHit(name,0,0)
    active.clear()
    refresh()
  },{signal:events.signal})
  canvas.addEventListener('choose',({detail})=>{
    chosen=detail
    for(const name of keys)if(!active.has(name))animateHit(name,1,0)
    refresh()
  },{signal:events.signal})
  canvas.addEventListener('locate',({detail})=>{detail.name=pick(detail)},{signal:events.signal})
  canvas.addEventListener('turn',({detail})=>{angle=detail;refresh()},{signal:events.signal})
  const center=new T.Vector3(0,1.84,0)
  kit.traverse(obj=>{
    if(obj.isMesh && obj.material.isMeshStandardMaterial){
      obj.castShadow=true
      obj.receiveShadow=true
    }
  })
  // Bake the shadow map at rest so a hit doesn't require another shadow pass.
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  let angle=.37, frame=0
  function draw(){
    frame=0
    const now=performance.now()
    for(const [name,hit] of active){
      const age=(now-hit.time)/1000
      const done=age>(drums[name]||name==='hat'||reduced.matches ? .34 : .94)
      animateHit(name,age,done?0:hit.power)
      if(done)active.delete(name)
    }
    if(active.size)refresh()
    const aspect=canvas.clientWidth/canvas.clientHeight
    if(!aspect)return
    camera.aspect=aspect;camera.updateProjectionMatrix()
    const distance=concert ? Math.max(11.25,15.4/aspect) : Math.max(11.55,15.65/aspect)
    camera.position.set(distance*Math.sin(angle),1.84+distance*(concert ? .145 : .215),distance*Math.cos(angle))
    camera.lookAt(center);renderer.render(scene,camera)
  }
  function refresh(){if(!frame)frame=requestAnimationFrame(draw)}
  function size(){
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);refresh()
  }
  const ray=new T.Raycaster()

  function pick(e){
    const rect=canvas.getBoundingClientRect()
    ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera)
    return ray.intersectObjects(Object.values(pieces),true)[0]?.object.userData.voice
  }
  function hint(name){
    label.textContent=name ? labels[name]+' · '+(keys.indexOf(name)+1) : 'Tap a drum to play'
    canvas.style.cursor=name?'pointer':'grab'
  }
  function play(name){
    hint(name)
    canvas.dispatchEvent(new CustomEvent('playhit',{detail:name}))
  }
  let start
  canvas.onpointerdown=e=>{
    if(start||e.button!==0)return
    start={id:e.pointerId,x:e.clientX,y:e.clientY,angle,name:pick(e),drag:false}
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(!start){if(e.pointerType==='mouse')hint(pick(e));return}
    if(start.id!==e.pointerId)return
    if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>6)start.drag=true
    if(start.drag){
      hint(null);canvas.style.cursor='grabbing'
      angle=start.angle+(start.x-e.clientX)*5/canvas.clientWidth
      refresh()
    }
  }
  canvas.onpointerup=e=>{
    if(start?.id!==e.pointerId)return
    if(!start.drag && start.name && Math.hypot(e.clientX-start.x,e.clientY-start.y)<=6)play(start.name)
    else hint(null)
    start=null
  }
  canvas.onpointerleave=()=>{if(!start)hint(null)}
  canvas.onlostpointercapture=e=>{if(start?.id===e.pointerId){start=null;hint(null)}}
  canvas.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(/^[1-9]$/.test(e.key)&&!e.repeat)play(keys[Number(e.key)-1])
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();angle+=e.key==='ArrowLeft'?-.23:.23;refresh()
    }
  }
  rotate.onclick=()=>{angle+=pi/6;refresh()}
  canvas.hidden=false
  size()
  const observer=new ResizeObserver(size)
  observer.observe(canvas)
  canvas.addEventListener('webglcontextlost',onLost,{signal:events.signal})
  return ()=>{
    observer.disconnect()
    events.abort()
    cancelAnimationFrame(frame)
    rotate.onclick=null
    canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=null
    canvas.onpointerleave=canvas.onlostpointercapture=canvas.onkeydown=null
    const materials=new Set()
    scene.traverse(obj=>{
      obj.geometry?.dispose()
      if(obj.material)materials.add(obj.material)
      if(obj.shadow)obj.shadow.dispose()
    })
    for(const m of materials){
      for(const t of Object.values(m))if(t?.isTexture)t.dispose()
      m.dispose()
    }
    studio.dispose()
    renderer.dispose()
  }
}
