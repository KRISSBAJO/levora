import windAudio from './winds.flac?url&inline'
import {winds} from './windsIndex'
import ensembleAudio from './ensemble.flac?url&inline'
import {ensemble} from './ensembleIndex'
import encoded from './studio.flac?url&inline'
import extra from './articulations.flac?url&inline'
import {articulations} from './articulations'
import {index} from './studioIndex'

export type StudioBank=Record<string,{midi:number;buffer:AudioBuffer}[]>
export async function loadStudio():Promise<StudioBank>{
  const context=new OfflineAudioContext(1,1,32000)
  // Decode sequentially and skip superseded kit slices to bound peak memory.
  const bank:StudioBank={}
  await unpack(context,encoded,index,bank,true)
  await unpack(context,extra,articulations,bank,false)
  await unpack(context,ensembleAudio,ensemble,bank,false)
  await unpack(context,windAudio,winds,bank,false)
  return bank
}
async function unpack(context:OfflineAudioContext,encoded:string,rowsByName:typeof index,bank:StudioBank,original:boolean){
  const bytes=Uint8Array.from(atob(encoded.slice(encoded.indexOf(',')+1)),c=>c.charCodeAt(0))
  const decoded=await context.decodeAudioData(bytes.buffer)
  const samples=decoded.getChannelData(0)
  for(const [name,rows] of Object.entries(rowsByName)){
    if(original && articulations[name])continue
    bank[name]=rows.map(([midi,offset,count])=>{
      if(offset+count>samples.length)throw Error('Incomplete studio sample bank')
      const buffer=context.createBuffer(1,count,32000)
      buffer.getChannelData(0).set(samples.subarray(offset,offset+count))
      return {midi,buffer}
    })
  }
}
export function layerFor(count:number,velocity:number){
  return count===12 ? (velocity<.36?0:velocity<.67?1:2) : velocity>=.59?1:0
}
export function drumIndex(count:number,velocity:number,hit:number){
  const width=count===12?4:count/2
  return layerFor(count,velocity)*width+hit%width
}
const volume:Record<string,number>={alto:.33,tenor:.36,soprano:.27,flute:.39,bells:.49,muted:.29,staccato1:.13,staccato2:.13,piano:.24,epiano:.21,pick:.39,finger:.45,slap:.39,guitar:.245,trumpet:.095,trombone:.105}
export function sampleNote(ctx:BaseAudioContext,bank:StudioBank,dest:AudioNode,name:string,midi:number,velocity:number,time:number,duration:number,slide=0){
  const notes=bank[name]
  if(!notes?.length)return null
  const nearest=notes.reduce((a,b)=>Math.abs(b.midi-midi)<Math.abs(a.midi-midi)?b:a)
  if(Math.abs(nearest.midi-midi)>5)return null
  const rate=2**((midi-nearest.midi)/12)
  const start=Math.max(ctx.currentTime,time)
  const piano=name==='piano'||name==='epiano'
  const release=name==='bells'?.82:piano?Math.min(.54,.18+duration*.25):name==='guitar'?.15:name.startsWith('staccato')?.14:.055
  const end=start+Math.min(nearest.buffer.duration/rate,duration+release)
  const src=ctx.createBufferSource(),gain=ctx.createGain()
  src.buffer=nearest.buffer
  src.playbackRate.setValueAtTime(rate*2**(-slide/12),start)
  if(slide)src.playbackRate.exponentialRampToValueAtTime(rate,start+.055)
  const filter=ctx.createBiquadFilter()
  filter.frequency.value=(name==='finger'?1300:2400)+velocity**2*9000
  if(piano||name==='finger'){
    // A bright hammer/pluck settles into a warmer sustained note.
    filter.frequency.setValueAtTime((piano?3400:1250)+velocity*velocity*(piano?10100:4600),start)
    filter.frequency.exponentialRampToValueAtTime((piano?1600:610)+velocity*(piano?3200:920),start+Math.min(duration*.8,piano?.42:.16))
  }
  if(name==='guitar'){
    // Anchor the pick attack to the scheduled onset, even with lookahead.
    filter.frequency.setValueAtTime(3800+velocity*7200,start)
    filter.frequency.exponentialRampToValueAtTime(duration<.13?1750:3450,start+Math.min(.14,duration))
  }
  filter.Q.value=.55
  const peak=volume[name]*Math.max(.01,velocity)**1.3
  gain.gain.setValueAtTime(peak,start)
  gain.gain.setValueAtTime(peak,Math.max(start,end-release))
  gain.gain.exponentialRampToValueAtTime(.0001,end)
  src.connect(filter).connect(gain)
  if(name==='guitar'||name==='trumpet'||name==='trombone'||piano){
    const pan=ctx.createStereoPanner()
    pan.pan.value=piano?Math.max(-.22,Math.min(.22,(midi-60)*.011)):name==='guitar'?-.34:name==='trumpet'?.29:.13
    gain.connect(pan).connect(dest)
  }else gain.connect(dest)
  src.start(start);src.stop(end)
  return {src,gain,end}
}
