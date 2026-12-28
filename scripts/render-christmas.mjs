// Regenerate the Christmas rehearsal mixes locally with Node and FFmpeg.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createServer} from 'vite'
import {createRequire} from 'node:module'
const req=createRequire(import.meta.url)
const root='src/renderer/src/'
const out=root+'drum/christmas/'
fs.mkdirSync(out,{recursive:true})
const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-christmas',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,watch:null},resolve:{alias:{'@shared':req('node:path').resolve('src/shared')}}})
const load=name=>server.ssrLoadModule('/'+name+'.ts')
const {carols,christmasArrangement}=await load(root+'drum/christmas')
const {parseChordLine}=await load('src/shared/band/harmony')
const {themes}=await load(root+'audio/carolThemes')
const sr=32000
const lib={}
for(const [file,index] of [['studio','studioIndex'],['articulations','articulations']]){
 const raw=execFileSync('ffmpeg',['-v','error','-i',root+'audio/'+file+'.flac','-f','f32le','pipe:1'],{maxBuffer:50000000})
 const samples=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4)
 for(const [name,rows] of Object.entries(Object.values(await load(root+'audio/'+index))[0]))lib[name]=rows.map(([note,start,len])=>[note,samples.subarray(start,start+len)])
}
await server.close()
for(const c of carols){
 if(process.argv[2]&&c.id!==process.argv[2])continue
 const {song,groove}=christmasArrangement(c)
 const meter=Number(song.timeSignature[0]),beat=60/c.bpm
 const count=song.sections.reduce((s,x)=>s+x.bars,0)
 const buf=new Float32Array(2*Math.ceil(sr*(count*meter*beat+3)))
 let tick=0
 function play(name,key,t,len,gain,pan=0){
   const drum=key===null
   const [base,data]=drum?lib[name][(tick++)%lib[name].length]:lib[name].reduce((a,b)=>Math.abs(b[0]-key)<Math.abs(a[0]-key)?b:a)
   const speed=drum?1:2**((key-base)/12)
   const offset=Math.round(t*beat*sr)
   const n=Math.min(Math.floor(len*beat*sr),Math.floor((data.length-1)/speed),buf.length/2-offset)
   const rel=Math.min(n*.4,sr*(drum?.045:name==='finger'?.08:.24))
   for(let i=0;i<n;i++){
     const f=i*speed,j=f|0
     const v=(data[j]+(data[j+1]-data[j])*(f-j))*gain*Math.min(1,(n-i)/rel)
     buf[2*(offset+i)]+=v*(1-pan)
     buf[2*(offset+i)+1]+=v*(1+pan)
   }
 }
 let bar=0
 for(const sec of song.sections){
  const chords=parseChordLine(sec.chords)
  for(const [i,[ch]] of chords.entries()){
   const t=bar*meter,a=sec.intensity,last=bar===count-1
   const theme=themes.get(groove.description)
   if(!theme)throw Error('Missing theme for '+c.title)
     const intro=sec.name==='Intro'
     const root=intro?theme.root:ch.bass
     const low=36+root-(root>7?12:0)
     const tones=ch.intervals.map(n=>52+(ch.root+n+8)%12).sort((x,y)=>x-y)
     for(const n of theme.line(sec.name,i+1)){
       const v=n.at===0?.54:n.beats<1?.36:.44
       play('piano',n.midi,t+n.at,n.beats+.16,v,0)
       if(a>=2)play('epiano',n.midi-12,t+n.at,n.beats+.09,.071,-.12)
     }
     play('piano',low+12,t+.025,meter+.1,intro?.059:.091,-.32)
     if(!intro){
       play('finger',low,t,meter-.15,.094)
       tones.forEach((m,j)=>play('epiano',m,t+.05+j*.04,meter+.25,.055*(.65+a*.1),.24))
       if(a>=2)play('guitar',tones[1],t+1.04,1.78,.054,-.34)
       if(a>=3&&!last){play('kick',null,t,.85,.052);play('hatClosed',null,t+2,.38,.021,.3);if(meter===4)play('rim',null,t+1,.65,.055)}
     }
     bar++
  }
 }
 const path=out+c.id+'.mp3'
 execFileSync('ffmpeg',['-loglevel','error','-y','-f','f32le','-ar',String(sr),'-ac','2','-i','pipe:0','-af','highpass=f=35,aecho=0.9:0.84:45|83:0.09|0.06,loudnorm=I=-17:TP=-2:LRA=9','-ar','44100','-b:a','160k','-metadata','title='+c.title,'-metadata','album=Levora Christmas','-metadata','artist=Levora',path],{input:Buffer.from(buf.buffer)})
 console.log(c.title,bar,fs.statSync(path).size)
}
