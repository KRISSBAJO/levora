import type {StudioBank} from './studioBank'

// The final 300 ms crossfade into the portion immediately before 750 ms.
export function sustain(ctx:BaseAudioContext,notes:StudioBank[string]|undefined,midi:number){
  if(!notes?.length)return null
  const take=notes.reduce((a,b)=>Math.abs(b.midi-midi)<Math.abs(a.midi-midi)?b:a)
  if(Math.abs(take.midi-midi)>5)return null
  const src=ctx.createBufferSource()
  src.buffer=take.buffer
  src.playbackRate.value=2**((midi-take.midi)/12)
  src.loop=true
  src.loopStart=.75
  src.loopEnd=take.buffer.duration
  return src
}
