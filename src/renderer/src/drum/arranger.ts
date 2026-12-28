import { builtInGrooves } from '@shared/builtinGrooves'
import { newTrack, stepsPerBar, type Groove } from '@shared/groove'
import { estimateTempo, onsetsFromSamples } from '@shared/ai/tempo'
import { seeded } from '@shared/ai/random'
import { renderSound } from '../audio/synthKit'

export const sources = builtInGrooves()
const drums = ['kick','snare','hatClosed'] as const

// Conditional step probabilities learned from the library, with the chosen rhythm as a prior.
export function generate(base:Groove, seed:number, density:number):Groove {
  const rand=seeded(seed)
  const g=structuredClone(base)
  g.id=''
  g.name=base.name+' · '+seed
  g.description='Generated variation of '+base.name
  const pool=sources.filter(s=>s.timeSignature===base.timeSignature && s.stepsPerBeat===base.stepsPerBeat && s.feel===base.feel)
  const n=stepsPerBar(g)
  for(const part of ['mainA','mainB'] as const){
    const pattern=g.parts[part]!
    const tracks=pattern.tracks.filter(t=>!drums.some(id=>id===t.instrument))
    for(const id of drums){
      const track=newTrack(g,id,pattern.bars)
      const lane=(s:Groove,i:number)=>Math.max(0,...s.parts[part]!.tracks.filter(t=>t.instrument===id && t.minIntensity<=density && t.maxIntensity>=density).map(t=>t.steps[i%t.steps.length]))
      for(let i=0;i<track.steps.length;i++){
        const anchor=lane(base,i)
        const prev=track.steps[i-1]||0
        const group=pool.filter(s=>i===0||!!lane(s,i-1)===!!prev)
        const data=group.length?group:pool
        const examples=data.map(s=>lane(s,i)).filter(Boolean)
        const p=(examples.length+0.2)/(data.length+1)
        const prob=anchor?0.72+0.27*p:p*(0.18+density*0.15)
        const v=anchor||examples[Math.floor(rand()*examples.length)]||0.42
        const value=id==='kick'&&i%n===0?0.92:rand()<prob?Math.min(1,v*(0.87+rand()*0.23)):0
        track.steps[i]=value
      }
      tracks.push(track)
    }
    pattern.tracks=tracks
  }
  return g
}

// Normalized energy in three bands plus attack decay. Reference examples are
// synthesized locally, never uploaded, and only classify the dominant onset.
function features(data:Float32Array,rate:number,start:number){
  let low=0,mid=0
  const a=1-Math.exp(-2*Math.PI*165/rate),b=1-Math.exp(-2*Math.PI*2600/rate)
  const x=[0,0,0,0]
  for(let i=0;i<rate*.075 && start+i<data.length;i++){
    const v=data[start+i]
    low+=a*(v-low)
    mid+=b*(v-mid)
    x[0]+=low*low
    x[1]+=(mid-low)**2
    x[2]+=(v-mid)**2
    if(i>rate*.035)x[3]+=v*v
  }
  const sum=x[0]+x[1]+x[2]+1e-8
  return x.map(n=>n/sum)
}
export function extract(samples:Float32Array,rate:number,bpmOverride?:number,aligned=false){
  const frame=Math.round(rate*.01)
  const data=new Float32Array(samples.length+frame*2)
  data.set(samples,frame*2)
  const hits=onsetsFromSamples(data,rate,frame)
  if(hits.length<4)throw Error('Use a clearer loop with at least four distinct drum hits.')
  const tempo=estimateTempo(hits)
  const bpm=bpmOverride || Math.round(tempo?.bpm||0)
  if(!bpm)throw Error('Could not determine tempo. Enter the BPM and try again.')
  const g=structuredClone(sources.find(s=>s.timeSignature==='4/4' && s.feel==='worship')!)
  g.id=''
  g.name='Extracted rhythm'
  g.bpm=bpm
  g.description='Estimated from the first downbeat, quantized to sixteenth notes.'
  const origin=aligned ? 2*frame/rate : hits[0].time
  const bars=Math.max(1,Math.min(4,Math.round((samples.length/rate-origin)*bpm/240)))
  const tracks=drums.map(id=>newTrack(g,id,bars))
  const refs=drums.map(id=>{
    const audio=renderSound(id,rate,(_,length)=>{const d=new Float32Array(length);return {getChannelData:()=>d}})
    return features(audio.getChannelData(),rate,0)
  })
  const peak=Math.max(...hits.map(h=>h.strength))
  for(const h of hits){
    const i=Math.round((h.time-origin)*bpm/15)
    if(i<0)continue
    if(i>=bars*16)break
    const vector=features(data,rate,Math.round(h.time*rate))
    const score=refs.map(ref=>ref.reduce((sum,v,j)=>sum+(v-vector[j])**2,0))
    const lane=tracks[score.indexOf(Math.min(...score))]
    lane.steps[i]=Math.max(lane.steps[i],Math.max(.25,h.strength/peak))
  }
  g.parts.mainA={bars,tracks}
  g.parts.mainB=structuredClone(g.parts.mainA)
  return g
}
