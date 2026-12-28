import {expect,it} from 'vitest'
import {index} from '../../src/renderer/src/audio/studioIndex'
import {drumIndex} from '../../src/renderer/src/audio/studioBank'
it('maps adjacent slices and alternates quiet and loud hits independently',()=>{
 expect(index.pick).toHaveLength(13)
 let pos=0
 for(const rows of Object.values(index))for(const [,from,n] of rows){
  expect(from).toBe(pos)
  expect(n).toBeGreaterThan(1000)
  pos+=n
 }
 expect(pos).toBe(9664595)
 expect([0,1,2,3].map(i=>drumIndex(index.snare.length,.7,i))).toEqual([2,3,2,3])
 expect([0,1,2,3].map(i=>drumIndex(index.kick.length,.4,i))).toEqual([0,1,0,1])
})

import {articulations} from '../../src/renderer/src/audio/articulations'
it('cycles through four different hits per velocity layer',()=>{
  for(const id of ['kick','snare','hatClosed']){
    const n=articulations[id].length
    expect(n).toBe(12)
    for(const [velocity,first] of [[.25,0],[.5,4],[.85,8]]){
      expect([0,1,2,3,4].map(i=>drumIndex(n,velocity,i))).toEqual([first,first+1,first+2,first+3,first])
    }
  }
})
it('keeps both staccato takes in tune with the same key map',()=>{
  for(const id of ['staccato1','staccato2'])expect(articulations[id].map(n=>n[0])).toEqual([57,60,63,65,67,70])
  expect(articulations.muted).toHaveLength(7)
})
import {ensemble} from '../../src/renderer/src/audio/ensembleIndex'
import {sustain} from '../../src/renderer/src/audio/sustain'
it('covers the entire offline ensemble without gaps or overlapping slices',()=>{
 const rows=Object.values(ensemble).flat().sort((a,b)=>a[1]-b[1])
 expect(rows).toHaveLength(67)
 let pos=0
 for(const [,offset,count] of rows){
   expect(offset).toBe(pos)
   pos+=count
 }
 expect(pos).toBe(4237057)
})
it('keeps organ and strings looping at the requested pitch across the keyboard',()=>{
 const ctx={createBufferSource:()=>({playbackRate:{value:1}})} as unknown as BaseAudioContext
 for(const name of ['pipes','bowed']){
  const notes=ensemble[name].map(([midi,,samples])=>({midi,buffer:{duration:samples/32000} as AudioBuffer}))
  for(let midi=36;midi<=90;midi++){
   const src=sustain(ctx,notes,midi)!
   expect(src.loop).toBe(true)
   expect(src.loopStart).toBe(.75)
   expect(src.loopEnd).toBe(3)
   const base=notes.find(n=>n.buffer===src.buffer)!.midi
   expect(base+12*Math.log2(src.playbackRate.value)).toBeCloseTo(midi)
  }
 }
 expect(sustain(ctx,undefined,60)).toBeNull()
})
