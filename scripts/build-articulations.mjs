// Optional offline build step. Run from repo root with Node and FFmpeg.
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
const base='src/renderer/src/audio/articulations'
const parts=[],index={}
let offset=0
async function get(url){
  const r=await fetch(url)
  if(!r.ok)throw Error(url+' '+r.status)
  return Buffer.from(await r.arrayBuffer())
}
function add(name,midi,data,seconds){
  const raw=execFileSync('ffmpeg',['-loglevel','error','-i','pipe:0','-ac','1','-ar','32000','-f','f32le','pipe:1'],{input:data,maxBuffer:5000000})
  const pcm=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4)
  let peak=0
  for(const v of pcm)peak=Math.max(peak,Math.abs(v))
  if(!peak)throw Error(name)
  const start=Math.max(0,pcm.findIndex(v=>Math.abs(v)>.025*peak)-80)
  const clip=pcm.slice(start,start+seconds*32000)
  if(clip.length<3000)throw Error(name)
  if(name.startsWith('staccato')){
    // Verify concert pitch from the strongest plausible periodicity, avoiding octave aliases.
    let best=-1,lag=0
    for(let d=35;d<=220;d++){
      let a=0,b=0
      for(let i=400;i<Math.min(5000,clip.length-d);i++){
        a+=clip[i]*clip[i+d];b+=clip[i]**2+clip[i+d]**2
      }
      const score=2*a/b-.0003*d
      if(score>best){best=score;lag=d}
    }
    console.log(name,midi,Math.round(69+12*Math.log2(32000/lag/440)))
  }
  let energy=0
  for(const v of clip.subarray(0,3200))energy+=v*v
  const gain=Math.min(.84/peak,.21/Math.sqrt(energy/3200))
  for(let i=0;i<clip.length;i++)clip[i]*=gain*Math.min(1,i/20,(clip.length-i-1)/800)
  ;(index[name]??=[]).push([midi,offset,clip.length])
  offset+=clip.length
  parts.push(Buffer.from(clip.buffer))
}
const guitar=(await get('https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/electric_guitar_muted-mp3.js')).toString()
for(const [i,k] of ['C4','Eb4','Gb4','A4','C5','Eb5','Gb5'].entries()){
  const data=guitar.split('"'+k+'": "data:audio/mp3;base64,')[1]?.split('"')[0]
  if(!data)throw Error(k)
  add('muted',60+i*3,Buffer.from(data,'base64'),.4)
}
const horn='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/Brass/Trumpet/stac/Sum_SHTrumpet_stac_'
for(const rr of [1,2])for(const [key,midi] of Object.entries({A2:57,C3:60,'D#3':63,F3:65,G3:67,'A#3':70})){
  add('staccato'+rr,midi,await get(horn+encodeURIComponent(key)+'_v3_rr'+rr+'.wav'),.64)
}
const kit='https://raw.githubusercontent.com/backmeupplz/drumkit-kits/04c2ad754456ce48c75b01e8a508ed73a2ec082c/virtuosity-jazz/'
for(const [name,num] of [['kick',36],['snare',38],['hatClosed',42]]){
  const files=num===38?[6,9,11,14,16,19,21,23,26,28,31,34].map(n=>'38_v'+n):[1,2,3].flatMap(v=>[1,2,3,4].map(r=>num+'_v'+v+'_rr'+r))
  for(const [i,file] of files.entries())add(name,i,await get(kit+file+'.wav'),num===42?.38:.86)
}
execFileSync('ffmpeg',['-loglevel','error','-y','-f','f32le','-ac','1','-ar','32000','-i','pipe:0','-sample_fmt','s16',base+'.flac'],{input:Buffer.concat(parts)})
writeFileSync(base+'.ts','export const articulations:Record<string,number[][]>='+JSON.stringify(index)+'\n')
console.log('Decoded audio bytes',offset*4)
