import * as T from './assets/three.js'
import {mergeGeometries} from './assets/BufferGeometryUtils.js'

/**
 * The cinematic drum kit, live in 3D: smoked glass shells with light moving
 * inside them, copper and black hardware, hammered cymbals that swing, and
 * sticks that arrive on the beat. It answers the same events as the wooden
 * kit in kitScene.js. Draws only while something moves.
 */
const pi=Math.PI, tau=pi*2
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
/** Where the eye is, and the plane the frame is measured on (the bass drum's front). */
const EYE={y:.9,z:7}, FRONT=.75
const DRUMS={
  // place, radius, height, and where the lugs are, in degrees from the front
  kick:{at:[0,1.044,.1],r:1,h:1.3,lugs:[25,57,88,119,154,-25,-57,-88,-119,-154]},
  snare:{at:[1.7,1.77,-.12],r:.62,h:.36,lugs:[-37,0,37,78,118,160,-160,-118,-78]},
  high:{at:[.67,2.5,-.02],r:.565,h:.6,lugs:[-38,38,92,145,-145,-92]},
  mid:{at:[-.67,2.5,-.02],r:.565,h:.6,lugs:[-38,38,92,145,-145,-92]},
  floor:{at:[-1.72,1.46,-.12],r:.655,h:1.12,lugs:[-38,38,92,145,-145,-92]}
}
const CYMBALS={
  ride:{at:[-1.64,3.42,-.4],r:.85,tilt:-.13,lean:-.1},
  crash:{at:[1.64,3.42,-.4],r:.85,tilt:.13,lean:-.1},
  splash:{at:[-2.46,2.6,-.3],r:.52,tilt:-.02,lean:.1},
  hat:{at:[2.46,2.58,-.3],r:.47,tilt:.02,lean:.1}
}
const LABELS={kick:'Kick',snare:'Snare',high:'High tom',mid:'Mid tom',floor:'Floor tom',hat:'Hi-hat',ride:'Ride',splash:'Splash',crash:'Crash'}
const KEYS=['kick','snare','high','mid','floor','hat','ride','splash','crash']

export function mountKit(canvas,label,rotate,onLost,{horns:withHorns=false,smoke:withSmoke=true,angle:from=0}={}){
  const context=canvas.getContext('webgl2',{alpha:true,antialias:false})
  if(!context)return null
  const renderer=new T.WebGLRenderer({canvas,context,alpha:true})
  renderer.autoClear=false
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(30,1,.5,40)
  const kit=new T.Group(), stage=new T.Group()
  scene.add(stage);stage.add(kit)
  const trash=[], events=new AbortController()
  function texture(w,h,paint,color=true){
    const c=typeof OffscreenCanvas==='undefined'?document.createElement('canvas'):new OffscreenCanvas(w,h)
    c.width=w;c.height=h
    paint(c.getContext('2d'),w,h)
    const t=new T.CanvasTexture(c)
    if(color)t.colorSpace=T.SRGBColorSpace
    t.anisotropy=8;trash.push(t)
    return t
  }

  /* ---------- light ---------- */

  // Tall lamps, blue on the left and violet on the right, for the metal to reflect.
  const hall=texture(1024,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,0)
    // The middle of the right half is what faces the player; the left half is behind the kit.
    for(const [x,v] of [[0,'#1a0b33'],[.25,'#05050c'],[.5,'#071c3a'],[.75,'#08070d'],[1,'#1a0b33']])g.addColorStop(x,v)
    c.fillStyle=g;c.fillRect(0,0,w,h)
    c.filter='blur(5px)'
    for(const [x,y,a,b,v] of [[560,60,26,330,'#8fd0ff'],[618,110,10,260,'#ffffff'],[690,40,44,300,'#fff3e2'],[742,120,58,250,'#a8714a'],[772,150,8,240,'#ffd4a4'],[830,60,34,300,'#ffe9d2'],[915,90,14,300,'#ffffff'],[965,60,30,330,'#c78bff'],[60,40,60,300,'#b06cff'],[380,40,60,300,'#48a8ff'],[0,0,1024,26,'#fff2e0'],[0,300,1024,7,'#6e4a38'],[620,430,280,60,'#c98b55']]){c.fillStyle=v;c.fillRect(x,y,a,b)}
  })
  hall.mapping=T.EquirectangularReflectionMapping
  scene.environment=hall
  scene.environmentIntensity=1.25
  const sun=(x,y,z,color,power)=>{const l=new T.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l);return l}
  sun(-1.5,4,6,0xffe6cc,1.9);sun(1.2,-2.4,4.5,0xffc48a,2.1);sun(-6,2,-2,0x3aa8ff,5);sun(6,2,-2,0xa04cff,5)
  const wash=new T.PointLight(0x34adff,0,8);wash.position.set(0,3.2,2.4);scene.add(wash)

  /* ---------- materials ---------- */

  const metal=(color,roughness=.2,metalness=1,map=null)=>new T.MeshStandardMaterial({color,roughness,metalness,map})
  const copper=metal(0xf0a070,.17), dark=metal(0x3a3944,.15), gloss=new T.MeshPhysicalMaterial({color:0x08080c,roughness:.3,clearcoat:1,clearcoatRoughness:.06})
  const rubber=metal(0x0b0b0d,.7,0)
  const noise=`
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}`
  const clock={value:0}
  /** Smoked glass with two ribbons of silk light round the inside. Bright edges, dark middle, lamps standing in it. */
  function glass(seed,tall,lying){
    return new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{time:clock,seed:{value:seed},tall:{value:tall},lying:{value:lying?1:0},hit:{value:0},chosen:{value:0}},
      vertexShader:`varying vec2 p;varying vec3 n;varying vec3 e;
        void main(){p=uv;n=normalize(normalMatrix*normal);vec4 q=modelViewMatrix*vec4(position,1.);e=normalize(-q.xyz);gl_Position=projectionMatrix*q;}`,
      fragmentShader:`varying vec2 p;varying vec3 n;varying vec3 e;uniform float time,seed,tall,lying,hit,chosen;${noise}
        // A sheet of fine threads that twists: bright where the threads run together.
        vec3 silk(float a,float y,float s,vec3 tint){
          float amp=.24+.05*sin(time*.9+s)+hit*.07;
          float line=amp*sin(a*2.+s+time*.35)+.07*sin(a*5.-s*2.+time*.6);
          float slope=cos(a*2.+s+time*.35);
          float wide=.03+.17*pow(abs(sin(a*1.5+s*1.7+time*.22)),1.6);
          float d=y-line, w=fwidth(y)*1.1+.0016;
          float glow=exp(-abs(d)*46.)*.4+exp(-abs(d)*10.)*.045;
          float threads=0.;
          for(int i=1;i<9;i++){
            float k=float(i)/8.;
            float t=line+wide*k*(.55+.45*sin(a*3.+s+k*2.))-slope*k*k*.05;
            threads+=(1.-k*.72)*smoothstep(w*1.6,0.,abs(y-t))*.26;
          }
          float sheet=smoothstep(0.,.02,sign(wide)*d)*smoothstep(wide*1.1,0.,d)*.12;
          return tint*(glow*.95+threads+sheet)+vec3(.8,.9,1.)*smoothstep(w*2.,0.,abs(d))*.4;
        }
        void main(){
          bool back=!gl_FrontFacing;
          vec3 m=back?-n:n;
          float face=abs(dot(m,e)), rim=pow(1.-face,2.2);
          float a=p.x*6.28318, y=(p.y-.5)*tall;
          vec3 light=silk(a,y+.03,seed,vec3(.02,.5,1.25))+silk(a+1.3,y-.02,seed+2.4,vec3(.62,.07,1.2));
          float quiet=smoothstep(.5,.36,abs(p.y-.5));
          light*=quiet*(back?.32:1.)*(1.+hit*2.6+chosen*.6);
          vec3 body=mix(vec3(.004,.007,.035),vec3(.016,.008,.06),.5+.5*m.x);
          body+=vec3(.008,.035,.14)*exp(-pow((p.y-.08)*5.,2.))*(1.+hit*2.);
          // The lamps, standing still in the glass while the drum turns.
          float q=mix(m.x,m.y,lying);
          float s=smoothstep(.05,.0,abs(q+.34))*.2+smoothstep(.016,.0,abs(q+.2))*.34+smoothstep(.07,.0,abs(q-.52))*.12+smoothstep(.018,.0,abs(q-.66))*.3+smoothstep(.03,.0,abs(q+.78))*.2;
          vec3 edge=mix(vec3(.12,.45,1.),vec3(.55,.2,1.),smoothstep(-.5,.5,m.x));
          vec3 c=body+light+(back?0.:1.)*(s*vec3(.2,.23,.36)+edge*rim*.3);
          float alpha=back?.45:clamp(.56+rim*.36+s*.1,0.,.94);
          gl_FragColor=vec4(c/max(alpha,.02)*alpha,alpha);
        }`,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor
    })
  }
  const NEON=new T.Color(.1,.95,1.2)
  const neon=()=>new T.MeshBasicMaterial({color:NEON.clone(),toneMapped:false})
  // Hammered bronze: hundreds of small dents across fine lathe lines, with the light fanning out from the bell.
  const dents=texture(1024,512,(c,w,h)=>{
    c.fillStyle='#808080';c.fillRect(0,0,w,h)
    for(let y=0;y<h;y++){c.fillStyle=y%2?'#ffffff0d':'#00000012';c.fillRect(0,y,w,1)}
    for(let i=0;i<3400;i++){
      const y=70+Math.random()*(h-80), x=Math.random()*w, a=5+Math.random()*7, b=5+Math.random()*9
      c.fillStyle=i%2?'#ffffff16':'#0000001c';c.beginPath();c.ellipse(x,y,a,b,Math.random()*.6,0,tau);c.fill()
    }
  },false)
  const bronze=texture(1024,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,h,0,0)
    for(const [s,v] of [[0,'#c98a3c'],[.12,'#a4682a'],[.17,'#e0a24e'],[.6,'#d2913f'],[.95,'#eab05a'],[1,'#ffd58c']])g.addColorStop(s,v)
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(let y=0;y<h;y++){c.fillStyle=`rgba(${y%3?'60,24,4':'255,210,130'},${Math.random()*.16})`;c.fillRect(0,y,w,1)}
    for(let i=0;i<2600;i++){c.fillStyle=i%2?'#ffdd9a20':'#3d180520';c.beginPath();c.ellipse(Math.random()*w,60+Math.random()*(h-60),4+Math.random()*7,4+Math.random()*7,0,0,tau);c.fill()}
  })
  const cym=new T.MeshPhysicalMaterial({color:0xffffff,map:bronze,bumpMap:dents,bumpScale:2.6,metalness:.96,roughness:.4,side:T.DoubleSide,envMap:hall,envMapIntensity:1})
  /** The fan of light every lathed cymbal shows. It slides round the plate as the plate swings. */
  function plate(){
    const m=cym.clone();m.userData.shine={value:1};m.userData.lean={value:new T.Vector2()}
    m.onBeforeCompile=sh=>{
      sh.uniforms.shine=m.userData.shine;sh.uniforms.lean=m.userData.lean
      sh.vertexShader='varying vec3 spot;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nspot=position;')
      sh.fragmentShader='varying vec3 spot;uniform float shine;uniform vec2 lean;'+noise+`
        float ray(float a,float at,float n){return pow(max(0.,cos((a-at)*.5)),n);}
        `+sh.fragmentShader.replace('#include <emissivemap_fragment>',`
        float a=atan(spot.z,spot.x), r=length(spot.xz), t=a+lean.x*2.4-lean.y*2.4;
        float f=0.;
        f+=ray(t,1.45,260.)+ray(t,1.05,900.)*.8+ray(t,1.95,1100.)*.7+ray(t,.62,420.)*.65+ray(t,2.5,360.)*.75;
        f+=ray(t,-1.6,200.)*.8+ray(t,-1.05,900.)*.7+ray(t,-2.15,1000.)*.7+ray(t,.08,500.)*.75+ray(t,3.05,420.)*.8+ray(t,-3.2,420.)*.8+ray(t,-.55,600.)*.5+ray(t,-2.7,600.)*.5;
        f+=.13;
        float mark=texture2D(bumpMap,vBumpMapUv).r;
        f*=.55+pow(mark*1.9,5.)*.75;
        f*=.82+.36*hash(vec2(floor(r*260.),3.));
        totalEmissiveRadiance+=mix(vec3(.62,.21,.035),vec3(1.05,.56,.17),clamp(f*.8,0.,1.))*f*shine;`)
    }
    return m
  }

  /* ---------- making things ---------- */

  function mesh(parent,geo,mat,x=0,y=0,z=0){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m}
  function group(x,y,z,parent=kit){const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g}
  const up=new T.Vector3(0,1,0)
  function cyl(g,r,h,m,y=0,x=0,z=0,sides=r>.25?96:20){return mesh(g,new T.CylinderGeometry(r,r,h,sides),m,x,y,z)}
  function rod(g,a,b,r=.023,m=dark,r2=r){
    const v=new T.Vector3(...a), d=new T.Vector3(...b).sub(v)
    const o=mesh(g,new T.CylinderGeometry(r2,r,d.length(),20),m)
    o.position.copy(v).addScaledVector(d,.5);o.quaternion.setFromUnitVectors(up,d.normalize())
    return o
  }
  function ring(g,r,y,t,m){const o=mesh(g,new T.TorusGeometry(r,t,12,128),m,0,y);o.rotation.x=pi/2;return o}
  /** A block with turned edges, as cast copper has. */
  function block(g,w,h,d,m,x=0,y=0,z=0,edge=Math.min(w,h,d)*.28){
    const s=new T.Shape(), a=w/2-edge, b=h/2-edge
    s.moveTo(-a,-b);s.lineTo(a,-b);s.lineTo(a,b);s.lineTo(-a,b);s.closePath()
    const geo=new T.ExtrudeGeometry(s,{depth:d-2*edge,bevelEnabled:true,bevelThickness:edge,bevelSize:edge,bevelSegments:4})
    geo.translate(0,0,-d/2+edge)
    return mesh(g,geo,m,x,y,z)
  }
  /** Joins everything in a group that shares a material, so the graphics card has little to do. */
  function join(root){
    root.updateMatrixWorld(true)
    const back=root.matrixWorld.clone().invert(), by=new Map(), old=[]
    root.traverse(o=>{
      if(!o.isMesh||o.userData.alone||o.material.isShaderMaterial||o.material.isMeshBasicMaterial)return
      const g=(o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()).applyMatrix4(back.clone().multiply(o.matrixWorld))
      for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k)
      if(!by.has(o.material))by.set(o.material,[])
      by.get(o.material).push(g);old.push(o)
    })
    for(const o of old){o.removeFromParent();o.geometry.dispose()}
    for(const [m,list] of by){mesh(root,mergeGeometries(list),m);list.forEach(g=>g.dispose())}
  }

  /** Levora, as on the front page: the letters in red, their glow in green. */
  function wordmark(){
    const t=texture(1024,512,()=>{},false), c=t.image, g=c.getContext('2d')
    const paint=()=>{
      g.globalCompositeOperation='source-over';g.fillStyle='#000';g.fillRect(0,0,1024,512)
      g.globalCompositeOperation='lighter';g.textAlign='center';g.textBaseline='middle'
      g.font='800 238px Manrope, Arial';g.letterSpacing='-10px'
      for(const [blur,v] of [[46,'#00a000'],[16,'#006000']]){g.filter=`blur(${blur}px)`;g.fillStyle=v;g.fillText('Levora',512,262)}
      g.filter='none';g.fillStyle='#f00';g.fillText('Levora',512,262)
      t.needsUpdate=true
    }
    paint()
    // Drawn again once the lettering has arrived.
    globalThis.document?.fonts?.load?.('800 40px Manrope').then(()=>{if(!events.signal.aborted){paint();refresh()}}).catch(()=>{})
    return t
  }

  const pieces={}, proxies=[], hidden=new T.MeshBasicMaterial({visible:false})
  function proxy(g,geo,name){const m=mesh(g,geo,hidden);m.userData={voice:name,alone:true};m.visible=false;proxies.push(m)}

  /* ---------- the drums ---------- */

  function hoop(g,r,y,side,high){
    // A black flanged hoop with a thin copper line, pressed over the head.
    const p=[[r+.004,-high],[r+.036,-high*.94],[r+.05,-high*.6],[r+.036,-high*.42],[r+.036,high*.42],[r+.05,high*.6],[r+.036,high*.94],[r+.004,high]]
    mesh(g,new T.LatheGeometry(p.map(([a,b])=>new T.Vector2(a,b)),128),gloss,0,y)
    ring(g,r+.044,y+side*high*.74,.0055,copper)
  }
  Object.entries(DRUMS).forEach(([name,d],index)=>{
    const g=group(...d.at), {r,h}=d, bass=name==='kick', low=name==='snare'
    if(bass)g.rotation.x=pi/2
    const shell=glass(index*1.9+.6,h/r*.62,bass)
    const wall=mesh(g,new T.CylinderGeometry(r,r,h,128,1,true),shell)
    wall.renderOrder=2
    const rings=neon()
    const hoopHigh=bass?.062:.036
    for(const side of [1,-1]){
      const end=side*h/2
      hoop(g,r,end,side,hoopHigh)
      if(!bass)ring(g,r+.006,end-side*(low?.058:.075),.0125,rings)
      if(bass&&side>0)continue
      const skin=mesh(g,new T.CircleGeometry(r-.004,96),new T.MeshPhysicalMaterial({color:side>0?0x141a33:0x10142c,roughness:.42,clearcoat:.6,transparent:true,opacity:side>0?.55:.35,side:T.DoubleSide,depthWrite:false}),0,end-side*.004)
      skin.rotation.x=-side*pi/2;skin.renderOrder=1;skin.userData.alone=true
    }
    let front=null
    if(bass){
      front=new T.ShaderMaterial({uniforms:{hit:{value:0},chosen:{value:0},time:clock,name:{value:wordmark()}},
        vertexShader:'varying vec2 p;varying vec3 e;varying vec3 n;void main(){p=(uv-.5)*2.;n=normalize(normalMatrix*normal);vec4 q=modelViewMatrix*vec4(position,1.);e=normalize(-q.xyz);gl_Position=projectionMatrix*q;}',
        fragmentShader:`varying vec2 p;varying vec3 e;varying vec3 n;uniform float hit,chosen,time;uniform sampler2D name;${noise}
          void main(){float d=length(p);
            vec3 c=mix(vec3(.0085,.017,.075),vec3(.004,.007,.034),smoothstep(-.7,.9,p.y+p.x*.25));
            c+=vec3(.0,.09,.14)*pow(d,14.)*1.6;
            // Struck, a wave of light runs from the beater to the rim.
            float wave=exp(-pow((d-(1.-hit)*1.15)*7.,2.))*hit*hit;
            c+=vec3(.03,.5,.75)*wave*.5+vec3(.04,.07,.32)*hit*(1.-d)*.6+vec3(.01,.05,.1)*chosen;
            // The name is on the skin, so the wave bends it as it passes.
            vec2 q=(p*(1.-wave*.05)-vec2(0.,.03))/vec2(.8,.4)*.5+.5;
            if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){vec2 m=texture2D(name,q).rg;
              c=mix(c,vec3(.62,1.12,1.25),m.r*.92)+vec3(.02,.42,.62)*m.g*(.6+hit*1.1);}
            c+=vec3(.05,.07,.13)*pow(1.-abs(dot(n,e)),3.);
            c+=(hash(gl_FragCoord.xy)-.5)*.0025;
            gl_FragColor=vec4(c,1.);}`})
      const head=mesh(g,new T.CircleGeometry(r-.002,128),front,0,h/2+.012);head.rotation.x=-pi/2
      ring(g,r-.052,h/2+.026,.0155,rings)
      ring(g,r-.012,h/2+.03,.026,gloss)
    }
    for(const deg of d.lugs){
      const a=deg*pi/180
      const lug=group(Math.sin(a)*(r+.012),0,Math.cos(a)*(r+.012)*(bass?-1:1),g)
      lug.rotation.y=bass?pi-a:a
      for(const side of [1,-1]){
        const end=side*h/2
        if(bass){
          // Claws that grip the hoop, each with its rod.
          block(lug,.105,.14,.085,copper,0,end+side*.012,.045)
          block(lug,.105,.03,.13,copper,0,end+side*.074,-.004,.012)
          rod(lug,[0,end,.055],[0,end-side*.3,.05],.013,copper)
          block(lug,.08,.17,.07,copper,0,end-side*.34,.03)
        }else{
          const drop=low?.105:.15
          block(lug,.062,.05,.05,copper,0,end-side*.004,.05)
          cyl(lug,.02,.05,copper,end+side*.04,0,.052)
          rod(lug,[0,end,.052],[0,end-side*drop,.045],.0105,copper)
          block(lug,.076,low?.095:.125,.062,copper,0,end-side*(drop+.03),.03,.02)
          cyl(lug,.017,.02,copper,end-side*(drop+.03),0,.062).rotation.x=pi/2
        }
      }
    }
    if(low){
      // The lever that holds the snares.
      const side=group(0,0,0,g);side.rotation.y=.98
      block(side,.13,.2,.06,copper,0,.02,r+.045,.02)
      const dial=cyl(side,.062,.05,copper,.02,0,r+.09);dial.rotation.x=pi/2
      block(side,.05,.24,.04,copper,.005,-.05,r+.1,.014)
    }
    proxy(g,new T.CylinderGeometry(r+.05,r+.05,h+.08,24),name)
    pieces[name]={g,drum:true,sway:{high:1,mid:1,snare:.35,floor:.3}[name],shell,rings,front,hit:0,power:0,y:g.position.y}
  })

  /* ---------- the stands ---------- */

  const stands=group(0,0,0)
  const collar=(g,y,r=.052,h=.085)=>{cyl(g,r,h,copper,y);cyl(g,r*1.1,.014,copper,y+h/2);rod(g,[0,y,0],[r+.06,y,0],.016,copper);block(g,.02,.075,.045,copper,r+.066,y,0,.007)}
  function tripod(x,z,height,turn,spread=.62){
    const g=group(x,0,z,stands)
    for(let i=0;i<3;i++){
      const leg=group(0,0,0,g);leg.rotation.y=i*tau/3+turn
      for(const s of [-.018,.018])rod(leg,[s,.82,.03],[s,.12,spread],.0125)
      rod(leg,[0,.2,.02],[0,.5,spread*.5],.013)
      cyl(leg,.022,.05,copper,.5,0,spread*.5).rotation.z=pi/2
      rod(leg,[0,.2,spread*.93],[0,.12,spread],.032,copper)
      rod(leg,[0,.13,spread*.985],[0,.012,spread*1.05],.04,rubber,.036)
    }
    cyl(g,.034,Math.min(height,1.55),dark,.12+Math.min(height,1.55)/2)
    cyl(g,.04,.1,rubber,.1);collar(g,.2,.05,.07);collar(g,.82,.055,.07)
    if(height>1.6){cyl(g,.024,height-1.5,dark,(height+1.5)/2);collar(g,1.66,.05,.1)}
    return g
  }
  // The bass drum's spurs, the floor tom's legs and the holder for the toms.
  for(const s of [-1,1]){
    block(stands,.12,.17,.14,copper,s*1.045,.78,.42,.03)
    rod(stands,[s*1.06,.78,.46],[s*1.3,.12,.86],.036)
    rod(stands,[s*1.255,.25,.79],[s*1.305,.115,.87],.05,copper)
    rod(stands,[s*1.3,.13,.86],[s*1.34,.012,.93],.055,rubber,.05)
  }
  for(const deg of [38,-38,180]){
    const a=deg*pi/180, r=.71, x=DRUMS.floor.at[0]+Math.sin(a)*r, z=DRUMS.floor.at[2]+Math.cos(a)*r, o=.06
    block(stands,.085,.17,.085,copper,x,1.08,z,.025)
    rod(stands,[x,1.3,z],[x,.6,z],.019)
    rod(stands,[x,.6,z],[x+Math.sin(a)*o,.14,z+Math.cos(a)*o],.019)
    cyl(stands,.036,.11,copper,.2,x+Math.sin(a)*o,z+Math.cos(a)*o)
    cyl(stands,.045,.15,rubber,.075,x+Math.sin(a)*o,z+Math.cos(a)*o)
  }
  cyl(stands,.15,.05,copper,2.075,0,.02,48);cyl(stands,.11,.08,copper,2.12,0,.02,48);cyl(stands,.05,.5,copper,2.36,0,.02)
  cyl(stands,.054,.06,dark,2.62,0,.02)
  for(const s of [-1,1]){
    cyl(stands,.03,.32,copper,2.26,s*.062,.05)
    rod(stands,[0,2.53,.02],[s*.13,2.53,0],.04,copper)
    const pad=cyl(stands,.085,.05,gloss,2.53,s*.115,0);pad.rotation.z=pi/2
    mesh(stands,new T.SphereGeometry(.058,20,14),copper,s*.06,2.53,.05)
  }
  // The snare sits in a basket of three arms.
  tripod(DRUMS.snare.at[0],DRUMS.snare.at[2],1.32,.5,.66)
  for(let i=0;i<3;i++){
    const a=i*tau/3+.62, x=DRUMS.snare.at[0], z=DRUMS.snare.at[2], r=.6
    rod(stands,[x,1.38,z],[x+Math.sin(a)*r,1.53,z+Math.cos(a)*r],.017)
    block(stands,.06,.09,.05,copper,x+Math.sin(a)*r,1.56,z+Math.cos(a)*r)
  }
  collar(group(DRUMS.snare.at[0],0,DRUMS.snare.at[2],stands),1.36,.06,.1)

  /* ---------- the cymbals ---------- */

  const profile=[[.03,.128],[.09,.12],[.14,.098],[.175,.05],[.2,.036],[.3,.028],[.5,.008],[.75,-.03],[1,-.08],[1,-.086]]
  for(const [name,c] of Object.entries(CYMBALS)){
    const [x,y,z]=c.at, big=c.r>.7, s=Math.sign(x)
    if(big){
      const px=x+s*.33
      const g=tripod(px,z-.06,2.86,s>0?.3:.9,.4)
      collar(g,2.35,.045,.09)
      // The boom: a joint on the pole, an arm up to the cymbal, its tail hanging past.
      mesh(stands,new T.SphereGeometry(.075,24,16),copper,px,2.93,z)
      rod(stands,[px+s*.25,2.74,z+.02],[px-s*.02,2.95,z],.026,copper)
      rod(stands,[px,2.93,z],[x+s*.05,y-.24,z],.024)
      mesh(stands,new T.SphereGeometry(.062,24,16),copper,x+s*.05,y-.24,z)
      rod(stands,[x+s*.05,y-.24,z],[x,y+.02,z],.018)
    }else{
      const g=tripod(x,z,y-.12,s>0?.2:.9)
      collar(g,2.28,.05,.12)
    }
    const g=group(x,y,z)
    const geo=new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a*c.r,b*c.r)),160)
    const uv=geo.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setY(i,profile[i%profile.length][0])
    const surface=plate()
    mesh(g,geo,surface).userData.alone=true
    ring(g,c.r,-.083*c.r,.0045,copper)
    const still=group(x,y,z)
    // The hi-hat's lower plate stays on its stand; only the upper one moves.
    if(name==='hat'){const under=mesh(still,geo,plate(),0,-.105);under.rotation.set(pi-c.lean,0,-c.tilt);under.userData.alone=true}
    still.rotation.z=c.tilt
    cyl(still,.05,.06,rubber,-.02);cyl(still,.046,.05,rubber,.13*c.r+.025);cyl(still,.017,.14,copper,.13*c.r+.06);cyl(still,.036,.04,copper,.13*c.r+.075)
    rod(still,[-.065,.13*c.r+.185,0],[0,.13*c.r+.13,0],.015,copper);rod(still,[.065,.13*c.r+.185,0],[0,.13*c.r+.13,0],.015,copper)
    join(still)
    g.rotation.set(c.lean,0,c.tilt)
    proxy(g,new T.CylinderGeometry(c.r,c.r,.1,24),name)
    pieces[name]={g,surface,y,gap:0,open:0,lean:c.lean,tilt:c.tilt,r:c.r,ax:0,az:0,vx:0,vz:0,hit:0,power:0}
  }
  join(stands)
  for(const p of Object.values(pieces))join(p.g)

  /* ---------- the sticks ---------- */

  const hickory=new T.MeshPhysicalMaterial({color:0xf2d3a2,roughness:.38,clearcoat:.7,clearcoatRoughness:.2,emissive:0x5a3a18,emissiveIntensity:.35})
  const LONG=1.42
  const sticks=[-1,1].map(side=>{
    const g=group(0,0,0)
    // From the tip at the origin back to the butt.
    const shape=[[0,-.045],[.018,-.04],[.028,-.018],[.026,.004],[.014,.026],[.015,.05],[.025,.3],[.032,.5],[.033,LONG-.03],[.026,LONG],[0,LONG]]
    mesh(g,new T.LatheGeometry(shape.map(([a,b])=>new T.Vector2(a,b)),20),hickory)
    cyl(g,.0345,.34,gloss,LONG-.24);ring(g,.034,LONG-.42,.006,neon())
    g.visible=false
    return {g,side,pose:null,from:null,since:0,queue:[],last:-9999,power:0}
  })
  /**
   * How a stick lies on what it strikes: where the hand is, which way it points and how steeply.
   * A stick turns about the hand, so everything else follows from the angle.
   */
  const GRIP=LONG*.86
  const heroMotion=!!canvas.closest?.('.hero')
  // Use the same lathed surface as the visible plate, including its tilt.
  function plateContact(name,tip){
    const c=CYMBALS[name], p=pieces[name]
    const out=name==='crash'||name==='splash'?.9:.55
    const radius=Math.hypot(out,.12)
    const i=profile.findIndex(([r])=>r>=radius)
    const [a,h]=profile[i-1], [b,k]=profile[i]
    const y=c.r*(h+(k-h)*(radius-a)/(b-a))
    return tip.set(-Math.sign(c.at[0])*c.r*out,y+.04,-c.r*.12)
      .applyQuaternion(p.g.quaternion).add(p.g.position)
  }
  function contact(name,side){
    const d=DRUMS[name], c=CYMBALS[name], tip=new T.Vector3()
    let up=.5
    if(d)tip.set(d.at[0]+side*.13*d.r,d.at[1]+d.h/2+.035,d.at[2]+.12*d.r)
    else{
      const s=Math.sign(c.at[0]), high=c.r>.7
      // A crash is caught on its edge; the ride and the hat are played on top.
      const out=name==='crash'||name==='splash'?.9:.55
      tip.set(c.at[0]-s*c.r*out,c.at[1]-s*c.tilt*c.r*out+.045,c.at[2]-c.r*.12)
      if(heroMotion)plateContact(name,tip)
      up=high?.12:.42
    }
    // The drummer sits behind the snare, hands a little apart.
    const x=.35+side*.32-tip.x, z=-1.75-tip.z
    return lay({tip,yaw:Math.atan2(x,z),up})
  }
  const turned=new T.Vector3()
  const along=(yaw,up)=>turned.set(Math.sin(yaw)*Math.cos(up),Math.sin(up),Math.cos(yaw)*Math.cos(up))
  function lay(p){p.hand=p.tip.clone().addScaledVector(along(p.yaw,p.up),GRIP);return p}
  const ready=side=>lay({tip:new T.Vector3(.3+side*.55,3.02,-.35),yaw:Math.atan2(-side*.1,-1),up:.35})
  let time=1, lastTom=1
  /** Which hand a drummer would use: one keeps time, the other has the backbeat, and fills alternate. */
  function choose(name){
    if(name==='hat')return time=1
    if(name==='ride')return time=-1
    if(name==='snare')return -time
    if(name==='crash')return 1
    if(name==='splash')return -1
    return lastTom=-lastTom
  }
  /** A stroke that is to land at `when`, on the page's clock. */
  function swing(name,when,strength=.8){
    if(name==='kick'||!pieces[name])return
    for(const s of sticks)if(s.queue.some(q=>q.name===name&&Math.abs(q.when-when)<25))return
    const free=s=>Math.min(...[...s.queue.map(q=>q.when),s.last].map(t=>Math.abs(when-t)))>70
    const first=sticks[choose(name)>0?1:0], other=sticks[first===sticks[0]?1:0]
    const s=free(first)?first:free(other)?other:null
    if(!s)return
    if(!s.queue.length){s.from=s.pose??ready(s.side);s.since=performance.now()}
    s.queue.push({name,when,strength,at:contact(name,s.side)})
    s.queue.sort((a,b)=>a.when-b.when)
  }
  let playingUntil=0
  const ease=u=>u*u*(3-2*u)
  function blend(a,b,u){
    let turn=b.yaw-a.yaw;if(turn>pi)turn-=tau;if(turn<-pi)turn+=tau
    return {hand:a.hand.clone().lerp(b.hand,u),yaw:a.yaw+turn*u,up:a.up+(b.up-a.up)*u}
  }
  function moveSticks(now){
    let moving=false
    for(const s of sticks){
      while(s.queue.length&&s.queue[0].when<=now){
        const q=s.queue.shift()
        if(heroMotion&&CYMBALS[q.name])q.at=contact(q.name,s.side)
        s.last=q.when;s.power=q.strength;s.from=q.at;s.since=q.when
      }
      const next=s.queue[0], age=(now-s.last)/1000
      const seen=!!next||age<1.4||playingUntil>now
      s.g.visible=seen
      if(!seen){s.pose=null;continue}
      moving=true
      let pose, lift
      if(next){
        const span=Math.max(1,next.when-s.since), u=clamp((now-s.since)/span)
        // The hand is there early; the wrist does the rest. More time or a louder note, a higher stroke.
        if(heroMotion&&CYMBALS[next.name]&&next.when-now<110)next.at=contact(next.name,s.side)
        pose=blend(s.from,next.at,ease(clamp(u/.72)))
        const high=clamp(span/330,.2,1)*(.42+.62*next.strength)
        const start=s.from.lift??0
        lift=u<.5?start+(high-start)*Math.sin(u*pi):high*(1-((u-.5)*2)**2.6)
        if(heroMotion){
          // Carry the previous stroke's energy into the next lift, even on ghost notes.
          const rebound=Math.min(.16,s.power*.16)*Math.sin(pi*u)*Math.exp(-u*4)
          lift+=rebound
        }
      }else{
        // It springs off the head, then the hand goes back to waiting.
        const home=ease(clamp((age-.1)/.5))
        pose=blend(s.from??ready(s.side),ready(s.side),home)
        lift=(.34+.3*s.power)*(1-Math.exp(-age*19))*(1-home*.55)+(playingUntil>now?.035*Math.sin(now/210+s.side):0)
      }
      // The big cymbals hang over the snare and the floor tom: a stick is never raised into them.
      const flat=along(pose.yaw,pose.up), tipX=Math.abs(pose.hand.x-flat.x*GRIP), tipY=pose.hand.y-flat.y*GRIP
      const roof=3.08+2.5*(1-ease(clamp((tipX-.6)/.35)))+2.5*ease(clamp((tipY-2.9)/.3))
      const most=pose.up+Math.asin(clamp((roof-pose.hand.y)/GRIP,-.9,.98))
      if(roof<5)lift=Math.min(lift,Math.max(0,most))
      s.pose={hand:pose.hand,yaw:pose.yaw,up:pose.up,lift}
      const dir=along(pose.yaw,pose.up-lift)
      s.g.position.copy(pose.hand);s.g.position.y+=.09*lift
      s.g.position.addScaledVector(dir,-GRIP)
      s.g.quaternion.setFromUnitVectors(up,dir)
    }
    return moving
  }

  /* ---------- smoke and floor ---------- */

  const cloud=texture(512,512,(c,w,h)=>{
    for(let i=0;i<190;i++){
      const x=w*(.5+(Math.random()+Math.random()-1)*.38), y=h*(.5+(Math.random()+Math.random()-1)*.4), r=30+Math.random()*95
      const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#ffffff14');g.addColorStop(1,'#fff0');c.fillStyle=g;c.fillRect(0,0,w,h)
    }
  })
  const smoke=(withSmoke?[[-2.7,1.9,0x0a4a9c,.3],[2.8,1.9,0x5a189c,.34],[-1.9,.5,0x0a3a86,.2],[2.1,.5,0x4a1090,.22]]:[]).map(([x,y,color,opacity],i)=>{
    const m=mesh(stage,new T.PlaneGeometry(4.2,4.6),new T.MeshBasicMaterial({map:cloud,color,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending}),x,y,-2.6)
    m.rotation.z=i*1.3;m.renderOrder=-2;m.userData.base=opacity
    return m
  })
  const mirror=new T.WebGLRenderTarget(512,256,{type:T.HalfFloatType})
  const floor=mesh(stage,new T.PlaneGeometry(12,7),new T.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{map:{value:mirror.texture},screen:{value:new T.Vector2(1,1)}},
    vertexShader:'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
    fragmentShader:`varying vec3 w;uniform sampler2D map;uniform vec2 screen;${noise}
      void main(){vec2 p=gl_FragCoord.xy/screen;vec3 c=vec3(0.);float n=0.;
        // Polished boards smear what stands on them, downward most.
        float j=hash(gl_FragCoord.xy)-.5;
        for(int i=-4;i<5;i++){float k=(float(i)+j)/4.;float g=exp(-k*k*2.);c+=texture2D(map,p+vec2(k*.0035,k*.03)).rgb*g;n+=g;}
        c/=n;float board=.72+.28*smoothstep(.0,.04,abs(fract(w.x*1.9)-.5));
        float fade=smoothstep(5.2,2.2,length(w.xz*vec2(.95,1.5)));
        // Gone before the edge of the picture, wherever that is.
        fade*=smoothstep(0.,.16,p.x)*smoothstep(1.,.84,p.x)*smoothstep(0.,.1,p.y);
        gl_FragColor=vec4(c*.42*board*fade,fade*.62);}`}),0,0,0)
  floor.rotation.x=-pi/2;floor.renderOrder=-1
  floor.material.blending=T.CustomBlending
  Object.assign(floor.material,{blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor})

  /* ---------- glow ---------- */

  // The picture is drawn with more light than a screen can show; what is too bright spills over, as in a lens.
  const view=new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,samples:4})
  const steps=Array.from({length:5},()=>new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,depthBuffer:false}))
  const screenCamera=new T.OrthographicCamera(-1,1,1,-1,0,1), quad=new T.Mesh(new T.PlaneGeometry(2,2)), sheet=new T.Scene()
  quad.frustumCulled=false;sheet.add(quad)
  const pass=(fragmentShader,uniforms,extra={})=>new T.ShaderMaterial({fragmentShader,uniforms,depthTest:false,depthWrite:false,blending:T.NoBlending,toneMapped:false,
    vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',...extra})
  const down=pass(`varying vec2 p;uniform sampler2D map;uniform vec2 px;uniform float first;
    vec3 s(vec2 o){vec3 c=min(texture2D(map,p+o*px).rgb,vec3(12.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.75,1.8,l);}return c;}
    void main(){gl_FragColor=vec4((s(vec2(0.))*4.+s(vec2(1.))+s(vec2(-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.)))/8.,1.);}`,{map:{value:null},px:{value:new T.Vector2()},first:{value:0}})
  const grow=pass(`varying vec2 p;uniform sampler2D map;uniform vec2 px;
    vec3 s(float x,float y){return texture2D(map,p+vec2(x,y)*px).rgb;}
    void main(){gl_FragColor=vec4((s(-2.,0.)+s(2.,0.)+s(0.,2.)+s(0.,-2.)+2.*(s(-1.,1.)+s(1.,1.)+s(1.,-1.)+s(-1.,-1.)))/12.,1.);}`,{map:{value:null},px:{value:new T.Vector2()}},{blending:T.AdditiveBlending,transparent:true})
  const finish=pass(`varying vec2 p;uniform sampler2D map,glow;
    vec3 film(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){vec4 s=texture2D(map,p);vec3 g=texture2D(glow,p).rgb*.085;
      vec3 c=film((s.rgb+g)*.92);c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
      float a=clamp(max(s.a,max(c.r,max(c.g,c.b))),0.,1.);
      gl_FragColor=vec4(c,a);}`,{map:{value:view.texture},glow:{value:steps[0].texture}})
  const run=(m,target)=>{quad.material=m;renderer.setRenderTarget(target);renderer.render(sheet,screenCamera)}

  /* ---------- what moves ---------- */

  let chosen=null, paused=false, angle=from, frame=0, before=0, beat=-9999, drift=0
  let horns={}, band=null
  let beatNumber=0,beatMs=500
  const ice=new T.Color(0x34adff),violet=new T.Color(0xad56ff)
  const active=()=>Object.values(pieces).some(p=>p.hit>.004||p.ax||p.az||p.vx||p.vz)
  function movePieces(dt){
    for(const [name,p] of Object.entries(pieces)){
      p.hit*=Math.exp(-dt*(p.front?5.2:p.drum?6.5:3.4))
      if(p.hit<.004)p.hit=0
      const lit=name===chosen?1:0
      if(p.drum){
        p.shell.uniforms.hit.value=p.hit;p.shell.uniforms.chosen.value=lit
        p.rings.color.copy(NEON).multiplyScalar(1+p.hit*2.8+lit*.7)
        if(p.front){p.front.uniforms.hit.value=p.hit;p.front.uniforms.chosen.value=lit}
        else if(!reduced.matches){
          // A tom on its mount dips and shivers; the bass drum and what stands on the floor hardly move.
          p.ring=(p.ring??0)+dt
          const shake=p.hit*Math.cos(p.ring*74)
          p.g.position.y=p.y-(p.sway??0)*.03*shake;p.g.rotation.x=(p.sway??0)*.035*shake
        }
        continue
      }
      p.surface.userData.shine.value=1+p.hit*.9+lit*.5;p.surface.userData.lean.value.set(p.ax,p.az)
      // A plate balanced on a felt: it swings, turns the swing round, and settles.
      const hat=name==='hat', pull=hat?(p.open?300:900):p.r>.7?88:150, lose=hat?(p.open?7:24):name==='ride'?2.6:1.5
      if(hat){p.gap+=((p.open?.085:0)-p.gap)*(1-Math.exp(-dt*(p.open?34:60)));if(p.gap<.0008&&!p.open)p.gap=0;p.g.position.y=p.y+p.gap}
      for(let left=dt;left>0;left-=.004){
        const h=Math.min(.004,left)
        p.vx+=(-pull*p.ax-lose*p.vx+p.vz*1.1)*h;p.vz+=(-pull*p.az-lose*p.vz-p.vx*1.1)*h
        p.ax+=p.vx*h;p.az+=p.vz*h
      }
      if(Math.abs(p.ax)+Math.abs(p.az)<.0006&&Math.abs(p.vx)+Math.abs(p.vz)<.006)p.ax=p.az=p.vx=p.vz=0
      p.g.rotation.set(p.lean+clamp(p.ax,-.42,.42),0,p.tilt+clamp(p.az,-.42,.42))
    }
  }
  function hit(name,strength,open=false){
    const p=pieces[name];if(!p)return
    p.hit=Math.min(1,Math.max(p.hit*.5,.25+strength*.75))
    if(name==='hat')p.open=open?1:0
    p.ring=0
    if(p.drum||reduced.matches||paused)return
    const s=Math.sign(CYMBALS[name].at[0]), k={hat:open?.55:.9,ride:.55,splash:2.4,crash:2.5}[name]*(.3+strength*.8)
    // The far edge goes down where the stick lands.
    p.vx-=k*.85;p.vz+=s*k*.6
  }

  /* ---------- drawing ---------- */

  let wide=1, high=1, sharp=1

  function look(){
    const aspect=wide/high, turned=Math.abs(Math.sin(angle)), near=1+.58*turned
    // Measured on the front of the bass drum: the whole kit, or as much width as there is room for.
    const tall=Math.max(3.72*near,(withHorns?7.7:5.75)*near/aspect), middle=1.62-(tall-3.72)*.06
    const k=.5/(EYE.z-FRONT), w=tall*aspect/2
    camera.position.set(0,EYE.y,EYE.z);camera.rotation.set(0,0,0);camera.updateMatrixWorld()
    camera.projectionMatrix.makePerspective(-w*k,w*k,(middle+tall/2-EYE.y)*k,(middle-tall/2-EYE.y)*k,.5,40)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    kit.rotation.y=-angle
  }
  const flip=new T.Matrix4().makeScale(1,-1,1)
  function draw(now){
    frame=0
    if(!wide||!high||canvas.hidden)return
    now=performance.now()
    const dt=before?Math.min(.05,(now-before)/1000):.016
    let moving=false
    if(!paused){
      movePieces(dt);moving=active()
      if(!reduced.matches){
        const busy=moveSticks(now)
        moving=busy||moving
        if(busy||moving){clock.value+=dt;drift+=dt}
      }
      const phase=clamp((now-beat)/beatMs)
      const pulse=reduced.matches?0:Math.exp(-(now-beat)/(heroMotion?Math.min(235,beatMs*.43):190))
      wash.intensity=9*pulse
      if(heroMotion&&!reduced.matches&&now<playingUntil){
        // Sweep continuously between audio cues. Re-anchor each quarter note.
        const arc=(beatNumber+phase)*pi/4
        wash.position.set(2.6*Math.cos(arc),3.2+.48*Math.sin(arc*2),2.4)
        wash.color.copy(ice).lerp(violet,.5-.5*Math.sin(arc))
        wash.intensity=1.3+(beatNumber%4===0?9:6.5)*pulse
      }
      smoke.forEach((m,i)=>{m.material.opacity=m.userData.base*(1+.5*pulse);m.rotation.z=i*1.3+drift*(i%2?.03:-.03)})
      if(pulse>.02)moving=true
      for(const h of Object.values(horns)){
        // Rotate about the stand contact, compensating for the model's central pivot.
        const u=h.userData
        u.seat??=h.position.clone()
        const blowing=!reduced.matches&&now<(u.until??0)
        u.lean=(u.lean??0)+((blowing?1:0)-(u.lean??0))*(1-Math.exp(-dt*(blowing?12:7)))
        if(!blowing&&u.lean<.001)u.lean=0
        const a=u.lean*.036*(1+.17*Math.sin(now*.012))
        h.rotation.z=h===horns.trumpet?-a:a
        const radius=h===horns.trumpet?.99:1.17
        h.position.copy(u.seat)
        h.position.x-=radius*Math.sin(h.rotation.z)
        h.position.y+=radius*(Math.cos(h.rotation.z)-1)
        if(u.lean)moving=true
        if(h.userData.action?.update(now,dt,reduced.matches))moving=true
      }
    }
    look()
    renderer.setClearColor(0,0)
    // What the floor sees: the same stage, upside down.
    floor.visible=false
    const seen=smoke.map(m=>m.visible);smoke.forEach(m=>{m.visible=false})
    stage.matrixAutoUpdate=false;stage.matrix.copy(flip);stage.matrixWorldNeedsUpdate=true
    renderer.setRenderTarget(mirror);renderer.clear();renderer.render(scene,camera)
    stage.matrix.identity();stage.matrixWorldNeedsUpdate=true
    smoke.forEach((m,i)=>{m.visible=seen[i]});floor.visible=true
    renderer.setRenderTarget(view);renderer.clear();renderer.render(scene,camera)
    let from=view
    steps.forEach((s,i)=>{down.uniforms.map.value=from.texture;down.uniforms.px.value.set(1/from.width,1/from.height);down.uniforms.first.value=i?0:1;run(down,s);from=s})
    for(let i=steps.length-1;i>0;i--){grow.uniforms.map.value=steps[i].texture;grow.uniforms.px.value.set(1/steps[i].width,1/steps[i].height);run(grow,steps[i-1])}
    run(finish,null)
    if(canvas.dataset)canvas.dataset.ready='true'
    watch(now,moving)
    before=moving?now:0
    if(moving)refresh()
  }
  // A slower computer gets a softer picture, not a late one.
  let slow=0
  function watch(now,moving){
    if(!moving||!before)return
    // Thirty a second is what some screens show, and what a page behind another one gets.
    slow=now-before>39&&now-before<200?slow+1:Math.max(0,slow-.5)
    if(slow>16&&sharp>.8){sharp=Math.max(.8,sharp-.3);slow=0;resize()}
  }
  function refresh(){if(!frame)frame=requestAnimationFrame(draw)}
  function resize(){
    renderer.setPixelRatio(sharp);renderer.setSize(wide,high,false)
    const w=Math.max(2,Math.floor(wide*sharp)), h=Math.max(2,Math.floor(high*sharp))
    view.setSize(w,h);mirror.setSize(Math.max(2,w>>1),Math.max(2,h>>1))
    steps.forEach((s,i)=>s.setSize(Math.max(2,w>>(i+1)),Math.max(2,h>>(i+1))))
    floor.material.uniforms.screen.value.set(w,h)
  }
  function size(){
    wide=canvas.clientWidth;high=canvas.clientHeight
    if(!wide||!high)return
    sharp=Math.min(sharp===1&&!slow?1.5:sharp,globalThis.window?.devicePixelRatio||1)
    resize();refresh()
  }

  /* ---------- what it answers to ---------- */

  const on=(name,act)=>canvas.addEventListener(name,act,{signal:events.signal})
  on('strike',({detail})=>{
    // Hand percussion has no place on the kit: nothing moves that no stick has touched.
    if(canvas.hidden||detail.hands||!pieces[detail.name])return
    // A tap has no warning: the stick is simply there, and lifts away.
    if(!detail.scheduled&&!paused&&detail.name!=='kick'){
      const near=sticks.some(s=>Math.abs(s.last-performance.now())<60||s.queue.some(q=>Math.abs(q.when-performance.now())<60))
      if(!near)swing(detail.name,performance.now()+1,detail.strength)
    }
    hit(detail.name,detail.strength,detail.open);refresh()
  })
  on('swing',({detail})=>{if(!canvas.hidden&&!paused){swing(detail.name,detail.when,detail.strength);refresh()}})
  on('silence',()=>{
    beat=-9999
    for(const p of Object.values(pieces)){p.hit=0;p.open=0}
    playingUntil=0
    for(const s of sticks)s.queue.length=0
    for(const h of Object.values(horns)){h.userData.until=0;h.userData.action?.reset()}
    refresh()
  })
  on('still',e=>{paused=e.detail;if(paused)for(const h of Object.values(horns)){h.userData.until=0;h.userData.action?.reset()};if(paused)for(const s of sticks){s.queue.length=0;s.g.visible=false}refresh()})
  on('downbeat',({detail:{beat:n,bpm}})=>{
    if(paused||reduced.matches||canvas.hidden)return
    beat=performance.now()
    beatNumber=n
    beatMs=60000/bpm
    wash.color.set(n%8<4?0x34adff:0xad56ff);wash.position.x=Math.cos(n*pi/4)*2.6
    playingUntil=performance.now()+61000/bpm
    const hero=canvas.closest?.('.hero')
    hero?.style.setProperty('--sweep',Math.sin(n*pi/4)*21+'deg');hero?.style.setProperty('--tempo',60/bpm+'s')
    refresh()
  })
  on('blow',({detail})=>{
    if(paused||reduced.matches||canvas.hidden)return
    const h=horns[detail.name]
    if(!h)return
    h.userData.until=performance.now()+detail.seconds*1000
    h.userData.action?.play(detail.midi,detail.seconds)
    refresh()
  })
  on('releaseHorns',()=>{
    for(const h of Object.values(horns)){h.userData.until=0;h.userData.action?.reset()}
    refresh()
  })
  on('choose',({detail})=>{chosen=detail;movePieces(0);refresh()})
  on('locate',({detail})=>{detail.name=pick(detail)})
  on('turn',({detail})=>{angle=detail;refresh()})
  on('webglcontextlost',onLost)
  const ray=new T.Raycaster()
  function pick(e){
    const r=canvas.getBoundingClientRect()
    look();scene.updateMatrixWorld()
    ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera)
    return ray.intersectObjects([...proxies,...Object.values(horns)],true)[0]?.object.userData.voice
  }
  function hint(name){
    if(horns[name])label.textContent=name==='alto'?'Alto sax':'Trumpet'
    else label.textContent=name?LABELS[name]+' · '+(KEYS.indexOf(name)+1):'Tap a drum to play'
    canvas.style.cursor=name?'pointer':'grab'
  }
  function play(name){
    hint(name)
    if(horns[name])return document.getElementById(name).click()
    canvas.dispatchEvent(new CustomEvent('playhit',{detail:name}))
  }
  let start=null
  canvas.onpointerdown=e=>{
    if(start&&!canvas.hasPointerCapture(start.id))start=null
    if(start||e.button!==0)return
    start={id:e.pointerId,x:e.clientX,y:e.clientY,angle,name:pick(e),drag:false}
    start.horn=horns[start.name]
    if(start.horn)start.angle=start.horn.rotation.y
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(start?.id===e.pointerId&&e.pointerType==='mouse'&&!e.buttons)start=null
    if(!start){if(e.pointerType==='mouse')hint(pick(e));return}
    if(start.id!==e.pointerId)return
    if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>6)start.drag=true
    if(!start.drag)return
    hint(null);canvas.style.cursor='grabbing'
    if(start.horn)start.horn.rotation.y=start.angle+(e.clientX-start.x)*12/canvas.clientWidth
    else angle=start.angle+(start.x-e.clientX)*5/canvas.clientWidth
    refresh()
  }
  canvas.onpointerup=e=>{
    if(start?.id!==e.pointerId)return
    if(!start.drag&&start.name)play(start.name)
    else hint(null)
    start=null
  }
  canvas.onpointerleave=()=>{if(!start)hint(null)}
  canvas.onlostpointercapture=e=>{if(start?.id===e.pointerId){start=null;hint(null)}}
  canvas.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(/^[1-9]$/.test(e.key)&&!e.repeat)play(KEYS[Number(e.key)-1])
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();angle+=e.key==='ArrowLeft'?-.23:.23;refresh()}
  }
  if(rotate)rotate.onclick=()=>{angle+=pi/6;refresh()}
  if(withHorns){
    on('keydown',e=>{if(e.key==='Home')resetView()})
    const resetView=()=>{angle=from;for(const h of Object.values(horns))h.rotation.y=0;refresh()}
    // The trumpet and the saxophone that stand beside it.
    const none=new T.Texture()
    Promise.all([import('./concert.js'),import('./stageModels.js')]).then(([{buildConcert},{loadStage}])=>{
      if(events.signal.aborted)return
      const spare=new T.Group()
      band=buildConcert({shadowMap:none,scene:stage,kit:spare,pieces:{},mesh,group:(x,y,z,parent=spare)=>group(x,y,z,parent),rod:(g,a,b,r,m=copper)=>rod(g,a,b,r,m),cyl,ring,metal})
      horns=band.horns
      refresh()
      return loadStage({horns,refresh,renderer,signal:events.signal})
    }).catch(console.error)
  }
  canvas.hidden=false
  size()
  const observer=new ResizeObserver(size)
  observer.observe(canvas)
  return ()=>{
    observer.disconnect();events.abort();cancelAnimationFrame(frame)
    if(rotate)rotate.onclick=null
    canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onpointerleave=canvas.onlostpointercapture=canvas.onkeydown=null
    const materials=new Set([down,grow,finish,hidden])
    scene.traverse(o=>{o.geometry?.dispose();if(o.material)materials.add(o.material)})
    materials.forEach(m=>m.dispose())
    trash.forEach(t=>t.dispose())
    for(const t of [view,mirror,...steps])t.dispose()
    quad.geometry.dispose()
    renderer.dispose()
  }
}
