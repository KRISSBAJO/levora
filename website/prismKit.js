import * as T from './assets/three.js'

// Cylindrical wrap. Every wave meets its other end at the rear seam.
export function prismShell(texture){
  const map=texture(2048,512,(c,w,h)=>{
    const base=c.createLinearGradient(0,0,0,h)
    for(const [x,color] of [[0,'#11244b'],[.15,'#071233'],[.53,'#160d35'],[.85,'#070c22'],[1,'#271259']])base.addColorStop(x,color)
    c.fillStyle=base;c.fillRect(0,0,w,h)
    c.globalCompositeOperation='lighter'
    for(let i=0;i<48;i++){
      c.fillStyle=i%3?'#463fe315':'#00aaff14'
      c.fillRect((i*347)%w,0,2+(i*71)%34,h)
    }
    for(let i=0;i<2;i++){
      const hue=i?'203,30,255':'0,194,255'
      for(let k=-24;k<=24;k++){
        c.beginPath()
        for(let x=0;x<=w;x+=2){
          const a=x*Math.PI*2/w
          const y=252+(i?-1:1)*(95*Math.sin(3*a+.5)+38*Math.cos(5*a+i)+20*Math.sin(8*a))+k*(2.7+2.3*Math.sin(7*a+i))+k*k*.055*Math.cos(a*3)
          c.lineTo(x,y)
        }
        c.lineWidth=k===0?5:1.5
        c.strokeStyle='rgba('+hue+','+(k===0?.85:.22-Math.abs(k)*.008)+')'
        c.shadowColor='rgb('+hue+')';c.shadowBlur=k%4===0?42:0;c.stroke()
      }
    }
    c.shadowBlur=0
    for(let i=0;i<1700;i++){
      c.fillStyle=i%5?'#519eff34':'#9caaff77'
      c.fillRect(Math.random()*w,Math.random()*h,2,2)
    }
  })
  const m=new T.MeshPhysicalMaterial({color:0x695ad9,map,metalness:.44,roughness:.22,
    clearcoat:1,clearcoatRoughness:.12,envMapIntensity:.38,emissive:0xffffff,emissiveMap:map,emissiveIntensity:1.36})
  return m
}

export function prismHead(texture){
  return texture(1024,1024,(c,w,h)=>{
    const grad=c.createRadialGradient(512,512,0,512,512,512)
    for(const [x,color] of [[0,'#14224a'],[.76,'#0a1026'],[.91,'#101e39'],[.96,'#13718f'],[.973,'#afffff'],[.982,'#36dfff'],[1,'#081329']])grad.addColorStop(x,color)
    c.fillStyle=grad;c.fillRect(0,0,w,h)
    c.textAlign='center';c.font='800 126px Manrope, Arial';c.letterSpacing='-5px'
    c.fillStyle='#e1ffff';c.shadowColor='#1adfff'
    for(const blur of [55,18,5]){c.shadowBlur=blur;c.fillText('Levora',512,479)}
  })
}
