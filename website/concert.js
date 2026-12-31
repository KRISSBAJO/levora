import * as T from './assets/three.js'

// Brass tubing is modelled around its centre line. The flared bells are hollow.
export function buildConcert({shadowMap,scene,kit,pieces,mesh,group,rod,cyl,ring,metal}){
  const gold=metal(0xe9aa50,.16), navy=metal(0xc78d45,.19,.91)
  const dark=metal(0x100e18,.32,.4), ivory=metal(0xffeed3,.35,.16)
  const blue=gold, violet=ivory
  const horns={}
  function tube(g,points,r,m=gold){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    return mesh(g,new T.TubeGeometry(path,points.length*9,r,12),m)
  }
  function bell(parent,x,y,r,tilt){
    const g=group(x,y,0,parent)
    g.rotation.z=tilt
    const wall=gold.clone()
    wall.side=T.DoubleSide
    const profile=[[.18,0],[.21,.55],[.28,.92],[.39,1.24],[.58,1.52],[.8,1.69],[1,1.76]]
    mesh(g,new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a*r,b*r)),64),wall)
    ring(g,r,r*1.76,.016,gold)
    ring(g,r*.39,r*1.24,.012,blue)
    cyl(g,.19*r,.01,dark,.1*r)
  }
  for(const [name,side] of [['trumpet',-1],['alto',1]]){
    const x=side*3.71
    const pivot=group(x,1.5,-.32,scene)
    pivot.scale.setScalar(side<0?.68:.79)
    const stand=group(x,0,-.32,scene)
    const shade=mesh(stand,new T.PlaneGeometry(1.8,1.3),new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false}),0,.002,0)
    shade.rotation.x=-Math.PI/2
    for(let i=0;i<3;i++){
      const arm=group(0,0,0,stand)
      arm.rotation.y=i*2*Math.PI/3+.5
      rod(arm,[0,.25,0],[0,.032,.45],.024,dark)
      cyl(arm,.042,.064,dark,.032,0,.45)
    }
    cyl(stand,.031,1.1,dark,.55,0,-.095)
    cyl(stand,.045,.062,gold,.32,0,-.095)
    for(const dir of [-1,1]){
      tube(stand,[[0,.88,-.095],[dir*.16,.82,-.03],[dir*.18,.84,.12],[dir*.18,.94,.15]],.023,dark)
    }
    if(side<0){
      // Padded trumpet peg seats inside the downward-facing bell.
      cyl(stand,.043,.32,dark,.41)
      cyl(stand,.079,.046,gold,.494)
      mesh(stand,new T.CylinderGeometry(.05,.155,.27,32),dark,0,.616,0)
    }
    horns[name]=pivot
    const g=group(0,0,0,pivot)
    if(side<0){
      g.rotation.z=Math.PI-.08
      g.rotation.x=-.1
      tube(g,[[-.21,-1.38,0],[-.21,.55,0],[-.15,.76,0],[.08,.82,0],[.2,.64,0],[.2,-.6,0],[.1,-.79,0],[-.04,-.78,0],[0,-.49,0],[0,.91,0]],.047)
      cyl(g,.065,1.48,navy,.17)
      bell(g,0,.8,.38,0)
      cyl(g,.075,.12,gold,-1.37,-.21)
      cyl(g,.105,.041,gold,-1.45,-.21)
      for(const y of [-.29,-.04,.21]){
        const valve=group(0,y,.09,g)
        valve.rotation.z=Math.PI/2
        cyl(valve,.091,.65,navy)
        for(const sign of [-1,1]){
          cyl(valve,.1,.055,gold,sign*.32)
          ring(valve,.09,sign*.24,.012,blue)
        }
        cyl(valve,.035,.17,gold,.43)
        cyl(valve,.1,.034,ivory,.52)
        tube(valve,[[0,-.14,0],[0,-.45,-.11],[.1,-.48,-.13],[.12,-.14,0]],.028)
      }
      for(const y of [-.98,.48])rod(g,[-.21,y,0],[0,Math.max(-.55,y),0],.016)
      rod(g,[-.15,.66,0],[.16,.66,0],.019)
      for(const y of [.48,.55,.62])ring(g,.067,y,.012,blue)
    }else{
      g.rotation.z=.09
      g.rotation.x=.14
      mesh(g,new T.CylinderGeometry(.074,.163,1.93,48),navy,.21,-.04,0)
      tube(g,[[.21,-.93,0],[.14,-1.17,0],[-.1,-1.24,0],[-.36,-1.09,0],[-.39,-.69,0]],.15,navy)
      tube(g,[[.21,.91,0],[.16,1.19,0],[-.11,1.31,0],[-.36,1.23,0]],.062)
      rod(g,[-.34,1.23,0],[-.58,1.14,0],.072,dark)
      bell(g,-.39,-.79,.38,.32)
      cyl(g,.146,.29,gold,-.74,-.39)
      for(const x of [.05,.32])rod(g,[x,-.95,.14],[x,.86,.14],.018)
      for(let i=0;i<13;i++){
        const y=.79-i*.14,x=.2+Math.sin(i*2)*.071
        rod(g,[.05,y,.14],[x,y,.21],.019)
        const pad=group(x,y,.21,g)
        pad.rotation.x=Math.PI/2
        cyl(pad,.073,.04,gold)
        cyl(pad,.037,.017,i%3?ivory:violet,.027)
      }
      for(const y of [-.95,-.91,.86,.91])ring(group(.21,y,0,g),y<0?.164:.083,0,.014,blue)
      rod(g,[-.39,-.64,0],[.21,-.64,0],.028)
    }
    if(side>0){
      for(const sign of [-1,1]){
        const spine=.21+sign*.13
        rod(g,[spine,-.93,.065],[spine,.85,.065],.012)
        for(let i=0;i<6;i++){
          const y=.7-i*.29
          rod(g,[spine,y,.065],[.2,y,.19],.013)
          cyl(g,.029,.062,gold,y,spine,.07)
        }
      }
      for(let i=0;i<4;i++)ring(group(.21,-.66-i*.06,0,g),.154,0,.008,gold)
    }
    pivot.traverse(o=>{if(o.isMesh)o.userData.voice=name})
  }
  const sticks=[-1,1].map(sign=>{
    const handle=group(sign*.52,2.34,-1.38,kit)
    handle.visible=false
    const shaft=group(0,0,0,handle)
    mesh(shaft,new T.CylinderGeometry(.022,.033,1,12),ivory,0,.5)
    cyl(shaft,.034,.29,dark,.16)
    cyl(shaft,.036,.04,blue,.32)
    mesh(shaft,new T.SphereGeometry(.041,12,8),ivory,0,1)
    return {handle,shaft,sign,until:0,origin:new T.Vector3(),tip:new T.Vector3(sign*.52,3.04,-.35)}
  })
  const up=new T.Vector3(0,1,0)
  function strike(name,time){
    if(name==='kick'||!pieces[name])return
    const target=pieces[name].position.clone()
    const index=target.x>0?1:0
    let s=sticks[index]
    if(Math.abs(time-s.until)<65)s=sticks[1-index]
    const height={floor:.61,snare:.24,mid:.41,high:.38}
    target.y+=height[name]??(.26*Math.sin(pieces[name].userData.rotation.x))
    target.z-=height[name]?.14:.26
    if(!height[name])target.x-=Math.sign(target.x)*.31
    s.origin.copy(s.tip);s.target=target;s.until=time
  }
  let playingUntil=0
  function update(now,paused){
    let moving=false
    for(const s of sticks){
      s.handle.visible=!paused&&(now<playingUntil||!!s.target||(now-s.until<420&&s.until>0))
      if(!s.target&&s.handle.visible)moving=true
      if(s.target){
        const dt=now-s.until
        const f=T.MathUtils.clamp(1+dt/100,0,1)
        s.tip.lerpVectors(s.origin,s.target,f*f)
        s.tip.y+=Math.sin(f*Math.PI)*.16
        if(dt>0){
          const t=Math.min(1,dt/235)
          s.tip.lerp(new T.Vector3(s.sign*.52,3.04,-.35),1-(1-t)**3)
          s.tip.y+=Math.sin(t*Math.PI)*.26
          if(t===1)s.target=null
        }
        moving=true
      }
      // Keep the grip above the rim and behind the tip throughout the stroke.
      s.handle.position.set(s.sign*.17,Math.min(3.91,Math.max(3.55,s.tip.y+.34)),-1.62)
      s.tip.y=Math.min(s.tip.y,3.73)
      const v=s.tip.clone().sub(s.handle.position).normalize()
      s.handle.position.copy(s.tip).addScaledVector(v,-1.32)
      s.shaft.scale.y=1.32
      s.handle.quaternion.setFromUnitVectors(up,v)
    }
    return moving
  }
  return {horns,strike,update,keepPlaying(until){playingUntil=until},stop(){playingUntil=0;for(const s of sticks){s.target=null;s.until=0}}}
}
