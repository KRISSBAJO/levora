import {it,expect,vi} from 'vitest'
import {startStems} from '../../src/renderer/src/drum/StemDesk'
import {level} from '../../src/renderer/src/audio/sessionMix'
it('schedules every stem at one timestamp, honors solo and mute, then disconnects',()=>{
  const sources=Array.from({length:4},()=>({start:vi.fn(),stop:vi.fn(),connect:vi.fn().mockReturnThis(),disconnect:vi.fn()}))
  let index=0
  const ctx={currentTime:10,createBuffer:()=>({getChannelData:()=>new Float32Array(3)}),
    createGain:()=>({gain:{value:1},connect:vi.fn(),disconnect:vi.fn()}),createBufferSource:()=>sources[index++]}
  const data=new Float32Array(3)
  const mix={bass:{solo:true,mute:false,gain:.6},vocals:{solo:true,mute:true,gain:1}}
  const run=startStems(ctx as unknown as AudioContext,{} as AudioNode,{drums:data,bass:data,other:data,vocals:data},mix,2)
  for(const source of sources)expect(source.start).toHaveBeenCalledWith(10.025,2)
  expect([...run.channels.values()].map(x=>x.gain.gain.value)).toEqual([0,.6,0,0])
  expect(level({},'drums')).toBe(1)
  ctx.currentTime=12.025
  expect(run.position()).toBeCloseTo(4)
  run.close()
  expect(run.channels.size).toBe(0)
  for(const source of sources)expect(source.stop).toHaveBeenCalledTimes(1)
})

it('loops rendered parts on the recorded clock and disconnects after stop',()=>{
 const node=()=>({connect:vi.fn().mockReturnThis(),disconnect:vi.fn()})
 const ctx={currentTime:0,createBuffer:()=>({getChannelData:()=>new Float32Array(44100)}),
   createGain:()=>({...node(),gain:{value:1}}),createStereoPanner:()=>({...node(),pan:{value:0}}),
   createBufferSource:()=>({...node(),start:vi.fn(),stop:vi.fn()})}
 const data=new Float32Array(44100)
 const run=startStems(ctx as unknown as AudioContext,{} as AudioNode,{drums:data,guitar:data},{},.25,true)
 ctx.currentTime=1.125
 expect(run.position()).toBeCloseTo(.35)
 for(const ch of run.channels.values())expect(ch.source.loop).toBe(true)
 run.close()
 expect(run.channels.size).toBe(0)
})
