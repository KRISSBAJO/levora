import {parseChord} from '@shared/band/harmony'
import {HAND_DRUMS} from '@shared/band/settings'
import {drumFor} from '@shared/band/percussion'
import {BandPlayer} from '../audio/bandPlayer'
import {initialLiveState} from '../live/stageLogic'
import {scheduleBand,type PerformanceOutput} from '../audio/performance'
import {playOrganNote} from '../audio/organVoice'
import {playPercHit} from '../audio/percVoice'
import {playKeysNote} from '../audio/keysVoice'
import {sampleNote,type StudioBank} from '../audio/studioBank'
import {playAccent,level,type Mix} from '../audio/sessionMix'
import {produce} from './production'
import {rate,type Analysis} from './chordAnalysis'

export const original:Record<string,string>={drums:'Drums',bass:'Bass',other:'Accompaniment',vocals:'Vocals'}
export type Layers=Record<string,Float32Array>
export type Take={audio:Layers;labels:Record<string,string>;bars:number;start:number;style:string}
export function region(a:Analysis,start:number,count:number){
  const from=Math.round((a.offset+start*240/a.bpm)*rate)
  const bars=Math.min(count,a.chords.length-start,32,Math.floor((a.tracks.drums.length-from)*a.bpm/(240*rate)+.00001))
  if(start<0||bars<1||from<0)throw Error('Choose a complete bar earlier in the recording.')
  const names=a.chords.slice(start,start+bars).map(c=>c.name.trim())
  const invalid=names.findIndex(n=>!parseChord(n))
  if(invalid>=0)throw Error('Check the chord in bar '+(start+invalid+1)+' before arranging.')
  return {from,bars,names,length:Math.round(bars*240*rate/a.bpm)}
}
export function preset(ids:string[],mode:string):Mix{
  return Object.fromEntries(ids.map(id=>{
    const recorded=id in original
    const mute=mode==='recording'?!recorded:id==='vocals'||id==='other'||
      (mode==='rhythm'&&!['drums','bass','talking','agogo','shekere','bata','congas','dundun','bongos','djembe'].includes(id))||
      (mode==='pianist'&&id==='keys')
    return [id,{mute,solo:false,gain:recorded?1:.82}]
  }))
}
export function mixdown(audio:Layers,mix:Mix){
  const result=new Float32Array(Object.values(audio)[0].length)
  for(const [id,samples] of Object.entries(audio)){
    const gain=level(mix,id)
    if(!gain)continue
    for(let i=0;i<result.length;i++)result[i]+=samples[i]*gain
  }
  let peak=0
  for(const v of result)peak=Math.max(peak,Math.abs(v))
  if(peak>.94)for(let i=0;i<result.length;i++)result[i]*=.94/peak
  return result
}

// Print each musician to a discrete lane on the same clock. No extra model or
// per-track copies of the source mix. Bound the edit window even for long songs.
export async function arrangeTake(a:Analysis,start:number,count:number,style:number,bank:StudioBank){
  const {from,bars,names,length}=region(a,start,count)
  if(length>rate*90)throw Error('Select fewer bars to stay within the 90-second render budget.')
  const {band,g}=produce(style,'C',2)
  const player=new BandPlayer()
  player.settings={...band,vamp:names.join(' | ')}
  const labels:Record<string,string>={keys:'Piano',organ:'Organ',guitar:'Guitar',brass:'Brass'}
  for(const d of HAND_DRUMS)if(band.percussion.drums[d.id])labels[d.id]=d.name
  const ids=Object.keys(labels)
  const ctx=new OfflineAudioContext(ids.length,length,rate)
  const merger=ctx.createChannelMerger(ids.length)
  merger.connect(ctx.destination)
  const lanes:Record<string,GainNode>={}
  ids.forEach((id,i)=>{
    const f=ctx.createGain()
    f.channelCountMode='explicit'
    f.channelCount=1
    f.connect(merger,0,i)
    lanes[id]=f
  })
  const horns=new Map<number,number>()
  const out:Partial<PerformanceOutput>={
    playKeys(n,t){
      if(n.voice==='strings'||!sampleNote(ctx,bank,lanes.keys,n.voice,n.midi,n.velocity,t,n.duration))
        playKeysNote(ctx,lanes.keys,n,t,bank)
    },
    playOrgan(n,t){playOrganNote(ctx,lanes.organ,n,t,bank)},
    playPerc(n,t){
      const dest=lanes[drumFor(n.sound)]
      if(dest)playPercHit(ctx,dest,n,t,bank)
    },
    playAccent(n,t,beat){
      let sound=n.voice==='guitar'?(n.duration<=.25?'muted':'guitar'):'trombone'
      if(n.voice==='brass'&&n.midi>=62){
        const take=horns.get(n.midi)??0
        sound=take%2?'staccato2':'staccato1'
        horns.set(n.midi,take+1)
      }
      if(!sampleNote(ctx,bank,lanes[n.voice],sound,n.midi,n.velocity,t+n.at*beat,n.duration*beat))
        playAccent(ctx,lanes[n.voice],n,t,beat)
    }
  }
  const beat=60/a.bpm
  const state=initialLiveState({bpm:a.bpm,timeSignature:'4/4'})
  const sections=[{name:'Take',bars,chords:band.vamp}]
  for(let bar=1;bar<=bars;bar++){
    const intensity=style===3?2:bar%4===0?5:bar%2===0?4:3
    for(let b=1;b<=4;b++)scheduleBand(out,player,{...state,transport:'playing',sections,sectionIndex:0,
      feel:g.feel,intensity,bar,barInSection:bar,beat:b},{groove:g,part:'mainA',startBar:1},((bar-1)*4+b-1)*beat,beat)
  }
  const rendered=await ctx.startRendering()
  const audio:Layers={}
  for(const [id,data] of Object.entries(a.tracks))audio[id]=data.subarray(from,from+length)
  const active:Record<string,string>={...original}
  ids.forEach((id,i)=>{
    const data=rendered.getChannelData(i)
    if(!data.some(x=>Math.abs(x)>.0001))return
    // Short edge fades suppress clicks where the generated phrase wraps.
    for(let j=0;j<220;j++){data[j]*=j/220;data[length-1-j]*=j/220}
    audio[id]=data
    active[id]=labels[id]
  })
  return {audio,labels:active,bars,start,style:g.description} satisfies Take
}