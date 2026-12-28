export { percussionBar, drumFor } from '../src/shared/band/percussion'
export { playPercHit, prepareTalkingDrum } from '../src/renderer/src/audio/percVoice'
export { drumsFor, HAND_DRUMS } from '../src/shared/band/settings'
import {ensemble} from '../src/renderer/src/audio/ensembleIndex'
import type {StudioBank} from '../src/renderer/src/audio/studioBank'

export async function handBank(){
  const res=await fetch('assets/hands.flac')
  if(!res.ok)throw Error('Cannot load percussion samples')
  const ctx=new OfflineAudioContext(1,1,32000)
  const data=(await ctx.decodeAudioData(await res.arrayBuffer())).getChannelData(0)
  const bank:StudioBank={}
  const origin=ensemble.congaOpen[0][1]
  for(const [name,rows] of Object.entries(ensemble)){
    if(rows[0][1]<origin)continue
    bank[name]=rows.map(([midi,pos,length])=>{
      const buffer=ctx.createBuffer(1,length,32000)
      buffer.getChannelData(0).set(data.subarray(pos-origin,pos-origin+length))
      return {midi,buffer}
    })
  }
  return bank
}
