import * as T from './assets/three.js'

// Concert MIDI to standard fingerings in the landing demo's range.
// Trumpet in Bb, alto in Eb. Sax bits 0–5 are the two main stacks,
// 6 is the octave lever and 7 the G# touch.
export function fingering(name,midi){
  if(name==='trumpet'){
    const written=midi+2
    if(written<60||written>76)return 0
    return [0,7,5,6,3,1,2,0,6,3,1,2,0,3,1,2,0][written-60]
  }
  const written=midi+9
  if(written<60||written>83)return 0
  // Extra levers: Eb, bis Bb, low C and low C#.
  if(written===60)return 63|1024
  if(written===61)return 63|1024|2048
  const stack=[2,0,63,319,31,15,23,7,135,3,513,1][written%12]
  return stack|(written>=74?64:0)
}

export function installAction(model,name){
  const gold=new T.MeshStandardMaterial({color:0xf7b966,metalness:.93,roughness:.19,envMapIntensity:2})
  const pearl=new T.MeshPhysicalMaterial({color:0xd4c4aa,roughness:.21,clearcoat:.9})
  const parts=[]
  function cylinder(parent,r,height,y,material){
    const m=new T.Mesh(new T.CylinderGeometry(r,r,height,24),material)
    m.position.y=y;m.userData.voice=name;parent.add(m)
    return m
  }
  function add(move){
    const cap=pearl.clone()
    parts.push({amount:0,set(v){
      move(v)
      cap.emissive.setRGB(.02*v,.8*v,1.5*v)
    }})
    return cap
  }
  if(name==='trumpet'){
    // Replace the fused button tops with telescoping stems on the casing.
    const pos=model.geometry.attributes.position
    for(let i=0;i<pos.count;i++){
      const z=pos.getZ(i)
      if(z>-.39&&z<-.055&&Math.abs(pos.getX(i))<.21&&pos.getY(i)>.247)pos.setY(i,.247)
    }
    pos.needsUpdate=true
    for(const z of [-.297,-.21,-.123]){
      const socket=new T.Group()
      socket.position.set(0,.246,z)
      model.add(socket)
      cylinder(socket,.039,.022,0,gold)
      const piston=new T.Group()
      socket.add(piston)
      const cap=add(v=>{piston.position.y=-.082*v})
      cylinder(piston,.014,.127,.045,gold)
      cylinder(piston,.042,.021,.112,gold)
      cylinder(piston,.036,.009,.127,cap)
    }
  }else{
    // Each touch pivots on a hinge along the tube, carrying a pad cup.
    for(const [i,h] of [1.32,1.215,1.11,.916,.802,.688,1.47,1.012,.587,1.268,.496,.998].entries()){
      const pivot=new T.Group()
      const x=.19-.195*h
      pivot.position.set(x+(i===11?.01:i===9?.051:.078),h-.95,i===6?.046:.115+(1.32-h)*.04)
      model.add(pivot)
      const cap=add(v=>{pivot.rotation.y=-.35*v})
      const arm=cylinder(pivot,.008,.102,0,gold)
      arm.rotation.z=Math.PI/2;arm.position.x=-.05
      const cup=new T.Group()
      cup.position.x=-.092;cup.rotation.x=Math.PI/2;pivot.add(cup)
      cylinder(cup,i===9?.017:.036,.019,0,gold)
      cylinder(cup,i===9?.013:.024,.012,.015,cap)
    }
  }
  let mask=0,end=0
  return {
    play(midi,seconds){
      mask=fingering(name,midi)
      end=performance.now()+seconds*1000
    },
    reset(){mask=end=0;for(const p of parts){p.amount=0;p.set(0)}},
    update(now,dt,still){
      if(still){this.reset();return false}
      let moving=false
      for(const [i,p] of parts.entries()){
        const target=now<end&&(mask&(1<<i))?1:0
        if(p.amount===target&&!target)continue
        p.amount+=(target-p.amount)*(1-Math.exp(-dt*(target?66:44)))
        if(Math.abs(target-p.amount)<.004)p.amount=target
        p.set(p.amount)
        moving=true
      }
      return moving
    }
  }
}
