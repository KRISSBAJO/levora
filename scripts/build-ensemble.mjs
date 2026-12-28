import {execFileSync} from 'node:child_process'
import {writeFileSync,readFileSync,existsSync,mkdirSync} from 'node:fs'
import FFT from 'fft.js'
const base='src/renderer/src/audio/ensemble',cache='node_modules/.cache/ensemble/'
mkdirSync(cache,{recursive:true})
const vc='VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409/', vs='VSCO-2-CE/52ceb8232052f43e60090dbdccc6eff7d0252ac2/Strings/'
const jobs=[]
function add(name,key,path){jobs.push({name,key,path})}
for(const k of ['C1','F#1','A1','C2','D#2','F#2','A2','C3','D#3','F#3','A3','C4','D#4','F#4','A4','C5','F#5','C6'])
 add('pipes',k,vc+'Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet/NT5_Man3Quiet_'+k+'_rr1.wav')
for(const k of ['C1','E1','G1','B1','D2','F2'])add('bowed',k,vs+'Cello Section/susvib/susvib_'+k+'_v3_1.wav')
for(const k of ['G2','A2','B2','D3','F#3','A3','C4','E4','G4','B4','D5'])add('bowed',k,vs+'Violin Section/susVib/VlnEns_susVib_'+k+'_v2.wav')
const idi=vc+'Idiophones/Struck Idiophones/',skin=vc+'Membranophones/Struck Membranophones/'
for(const [name,file] of Object.entries({congaOpen:'Conga/Conga_HitN',congaMute:'Conga/Conga_HitFM',congaSlap:'Conga/Quinto_HitN',tumba:'Conga/Tumba_HitN',bongoLow:'Bongos/BongoL_Hit1',bongoHigh:'Bongos/BongoH_Hit1'}))
 for(const v of name==='congaMute'?[1,2]:[2,3])for(const rr of [1,2])add(name,0,skin+file+'_v'+v+'_rr'+rr+(file.startsWith('Bongo')?'_Mid.wav':'_Sum.wav'))
for(const side of ['High','Low'])for(const v of [1,2]) add('agogo'+side,0,idi+'Agogo Bells/Agogo_'+side+'_v'+v+'_rr1_Mid.wav')
for(const rr of [1,2]){
 add('shaker',0,idi+'Shaker, Large/LShaker_Hit_rr'+rr+'_Mid.wav')
 add('tambourine',0,idi+'Tambourine 1/Tamb1_Hit_v'+rr+'_rr1_Mid.wav')
}
const queue=[...jobs]
await Promise.all(Array.from({length:4},async()=>{
 while(queue.length){
 const j=queue.shift(),f=cache+j.path.split('/').pop()
 if(!existsSync(f)){
 const r=await fetch('https://raw.githubusercontent.com/sgossner/'+j.path.split('/').map(encodeURIComponent).join('/'))
 if(!r.ok)throw Error(j.path+' '+r.status)
 writeFileSync(f,Buffer.from(await r.arrayBuffer()))
 }
 j.file=f
 }
}))
const parts=[],index={}
let offset=0
for(const {name,key,file} of jobs){
 const raw=execFileSync('ffmpeg',['-loglevel','error','-i',file,'-t',key?'4':'1','-ac','1','-ar','32000','-f','f32le','pipe:1'])
 const pcm=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4)
 let peak=0
 for(const x of pcm)peak=Math.max(peak,Math.abs(x))
 if(!peak)throw Error(file)
 const start=Math.max(0,pcm.findIndex(x=>Math.abs(x)>.034*peak)-120)
 const a=pcm.slice(start,start+(key?96000:28800))
 let midi=0
 if(key){
 const fft=new FFT(32768),o=fft.createComplexArray()
 fft.realTransform(o,a.slice(8000,40768).map((x,i)=>x*Math.sin(Math.PI*i/32768)**2))
 const bins=Array.from({length:2500},(_,i)=>[i,Math.hypot(o[2*i],o[2*i+1])]).sort((a,b)=>b[1]-a[1])
 midi=24+Number(key.at(-1))*12+({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[key[0]])+Number(key.includes('#'))
 console.log(name,key,midi,a.length,bins.filter(([b],i)=>bins.slice(0,i).every(([n])=>Math.abs(b-n)>7)).slice(0,3).map(([b])=>Math.round(69+12*Math.log2(b*32000/32768/440))))
 if(a.length<45000)throw Error(file)
 const blend=9600
 for(let i=0;i<blend;i++){
 const x=i/blend
 a[a.length-blend+i]=a[a.length-blend+i]*Math.cos(x*Math.PI/2)+a[14400+i]*Math.sin(x*Math.PI/2)
 }
 }
 let power=0
 for(const x of a)power+=x*x
 const gain=Math.min(.88/peak,(key?.18:.115)/Math.sqrt(power/a.length))
 for(let i=0;i<a.length;i++)a[i]*=gain*Math.min(1,i/24,key?1:(a.length-i-1)/960)
 ;(index[name]??=[]).push([midi,offset,a.length])
 offset+=a.length;parts.push(Buffer.from(a.buffer))
}
execFileSync('ffmpeg',['-loglevel','error','-y','-f','f32le','-ar','32000','-ac','1','-i','pipe:0','-sample_fmt','s16',base+'.flac'],{input:Buffer.concat(parts)})
writeFileSync(base+'Index.ts','export const ensemble:Record<string,number[][]>='+JSON.stringify(index)+'\n')
