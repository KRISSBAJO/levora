import {expect,it} from 'vitest'
import {region,preset,mixdown} from '../../src/renderer/src/drum/hybrid'
import {rate,type Analysis} from '../../src/renderer/src/drum/chordAnalysis'
import {level} from '../../src/renderer/src/audio/sessionMix'

function recording():Analysis{
 const audio=new Float32Array(rate*6)
 return {bpm:120,offset:.25,confidence:1,tracks:{drums:audio,bass:audio,vocals:audio,other:audio},
   chords:['D','G','A'].map(name=>({name,uncertain:false}))}
}
it('locks loops to complete bars and the reviewed downbeat',()=>{
 const a=recording()
 expect(region(a,1,8)).toEqual({bars:1,names:['G'],from:rate*2.25,length:rate*2})
 expect(()=>region(a,2,8)).toThrow(/complete bar/)
 a.chords[1].name='?'
 expect(()=>region(a,0,8)).toThrow(/bar 2/)
})
it('keeps recorded drums and bass and drops doubled parts',()=>{
 const ids=['drums','bass','other','vocals','keys','guitar','organ','talking']
 const heard=(mode:string)=>ids.filter(id=>level(preset(ids,mode),id))
 expect(heard('recording')).toEqual(ids.slice(0,4))
 expect(heard('hybrid')).toEqual(['drums','bass','keys','guitar','organ','talking'])
 expect(heard('pianist')).toEqual(['drums','bass','guitar','organ','talking'])
 expect(heard('rhythm')).toEqual(['drums','bass','talking'])
})
it('honors solos and gain on export and preserves the source samples',()=>{
 const audio={drums:Float32Array.of(1,-1),bass:Float32Array.of(.5,-.5)}
 expect([...mixdown(audio,{bass:{mute:false,solo:true,gain:.5}})]).toEqual([.25,-.25])
 expect(mixdown(audio,{})[0]).toBeCloseTo(.94)
 expect(audio.drums[0]).toBe(1)
})