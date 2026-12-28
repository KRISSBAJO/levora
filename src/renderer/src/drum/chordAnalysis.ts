import FFT from 'fft.js'
import {estimateTempo,onsetsFromSamples} from '@shared/ai/tempo'
import {noteName} from '@shared/band/harmony'
export const rate=44100
export type Tracks=Record<'drums'|'bass'|'other'|'vocals',Float32Array>
export type ChordGuess={name:string;uncertain:boolean}
export type Analysis={tracks:Tracks;bpm:number;offset:number;chords:ChordGuess[];confidence:number}
const size=8192
const fft=new FFT(size)
const windowFn=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size))
const bins=Array.from({length:300},(_,i)=>{
  const midi=69+12*Math.log2(i*rate/size/440)
  return {pc:(Math.round(midi)+120)%12,weight:Math.max(0,1-Math.abs(midi-Math.round(midi))*1.8)}
})

function chroma(audio:Float32Array,from:number,to:number,bass:boolean){
  const out=fft.createComplexArray(),input=new Float32Array(size)
  const profile=new Float64Array(12)
  const end=bass?39:290
  for(let start=from;start<to;start+=size/2){
    for(let i=0;i<size;i++)input[i]=start+i<to?audio[start+i]*windowFn[i]:0
    fft.realTransform(out,input)
    for(let i=bass?7:21;i<end;i++){
      const power=out[2*i]**2+out[2*i+1]**2
      if(power<out[2*i-2]**2+out[2*i-1]**2||power<out[2*i+2]**2+out[2*i+3]**2)continue
      profile[bins[i].pc]+=Math.sqrt(power)*bins[i].weight
    }
  }
  const sum=profile.reduce((a,b)=>a+b,0)
  return profile.map(x=>x/(sum+1e-6))
}

export function chart(tracks:Tracks,bpm:number,offset:number):ChordGuess[]{
  const bar=240*rate/bpm
  const count=Math.ceil((tracks.other.length-offset*rate)/bar-.04)
  const result:ChordGuess[]=[]
  for(let i=0;i<count;i++){
    const from=Math.round(offset*rate+i*bar),to=Math.min(tracks.other.length,Math.round(from+bar))
    const h=chroma(tracks.other,from,to,false),b=chroma(tracks.bass,from,to,true)
    const candidates=[]
    for(let root=0;root<12;root++)for(const minor of [false,true]){
      const third=(root+(minor?3:4))%12
      const score=h[root]+h[third]+h[(root+7)%12]+.35*b[root]+.08*h[root]
      candidates.push({name:noteName(root)+(minor?'m':''),score})
    }
    candidates.sort((x,y)=>y.score-x.score)
    const best=candidates[0]
    result.push({name:best.score<.1?'':best.name,uncertain:best.score<.55||best.score-candidates[1].score<.09})
  }
  return result
}
export function analyzeTracks(tracks:Tracks,manual?:number):Analysis{
  const hits=onsetsFromSamples(tracks.drums,rate,441)
  const estimate=estimateTempo(hits,{prior:105})
  let bpm=manual||estimate?.bpm||100
  // The onset detector cannot see an attack at sample zero. Keep a sounding opening.
  const opening=tracks.drums.subarray(0,rate*.08).some(x=>Math.abs(x)>.003)
  const offset=!opening && hits.length && hits[0].time<240/bpm?hits[0].time:0
  let chords=chart(tracks,bpm,offset)
  // Compare adjacent half-bars before doubling: a stable, changing harmony
  // on those boundaries is evidence that the slower pulse merged two bars.
  if(!manual && bpm<78){
    const fast=chart(tracks,2*bpm,offset)
    const changes=fast.filter((c,i)=>i%2===1&&c.name&&c.name!==fast[i-1].name&&!c.uncertain&&!fast[i-1].uncertain)
    if(changes.length>=Math.max(1,Math.floor(chords.length*.45))){
      bpm*=2
      chords=fast
    }
  }
  return {tracks,bpm,offset,chords,confidence:estimate?.confidence||0}
}

export function stemWav(samples:Float32Array){
  const data=new ArrayBuffer(44+samples.length*2)
  const v=new DataView(data)
  const str=(i:number,s:string)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j))}
  str(0,'RIFF');v.setUint32(4,data.byteLength-8,true);str(8,'WAVEfmt ')
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
  v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true)
  v.setUint16(34,16,true);str(36,'data');v.setUint32(40,samples.length*2,true)
  for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.max(-1,Math.min(1,samples[i]))*32767,true)
  return new Blob([data],{type:'audio/wav'})
}
