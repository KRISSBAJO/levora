import {expect,it,vi} from 'vitest'
import {initialLiveState,liveReducer,type LiveState} from '../../src/renderer/src/live/stageLogic'
import type {Cue,Timing} from '../../src/renderer/src/live/director'
import {playDirector,replacesKit} from '../../src/renderer/src/audio/directorPlayer'
import {BandPlayer} from '../../src/renderer/src/audio/bandPlayer'
import type {PerformanceOutput} from '../../src/renderer/src/audio/performance'

function start(){
  return liveReducer(initialLiveState({bpm:112,timeSignature:'4/4',sections:[{name:'A',bars:4,chords:'C'},{name:'B',bars:4,chords:'F'}]}),{type:'play'})
}
function tick(s:LiveState,n:number){
  for(let i=0;i<n;i++)s=liveReducer(s,{type:'tick'})
  return s
}
function cue(s:LiveState,cue:Cue,when:Timing='now'){
  return liveReducer(s,{type:'direct',command:{cue,when,sax:'tenor'}})
}
it('lands on beat, bar or section and releases after one bar',()=>{
  for(const [when,n] of [['beat',1],['bar',4],['section',16]] as const){
    const s=cue(start(),'sax',when)
    expect(tick(s,n-1).director?.pending?.cue).toBe('sax')
    expect(tick(s,n).director?.active?.step).toBe(0)
    expect(tick(s,n+4).director?.active).toBeUndefined()
  }
})
it('releases a vamp, preserves the clock and has a timed grand ending',()=>{
  const loop=tick(cue(start(),'vamp','section'),16)
  expect([loop.sectionIndex,loop.barInSection,loop.bar]).toEqual([0,3,5])
  const b=tick(cue(loop,'vamp','section'),8)
  expect(b.sectionIndex).toBe(1)
  const end=tick(cue(b,'grand'),4)
  expect(end.activeEvent).toBe('ending')
  expect(tick(end,4).transport).toBe('stopped')
})
it('cancels queued changes and clears all overrides on stop and panic',()=>{
  const s=cue(cue(cue(start(),'up'),'highlife'),'drop','bar')
  expect(s.director?.shift).toBe(1)
  expect(replacesKit(s)).toBe(true)
  expect(replacesKit(cue(s,'original'))).toBe(false)
  expect(tick(liveReducer(s,{type:'cancelCue'}),4).director?.active).toBeUndefined()
  for(const type of ['stop','panic'] as const)expect(liveReducer(s,{type}).director).toBeUndefined()
})
it('schedules independent horns, selected sax and exact drop time',()=>{
  const band=new BandPlayer()
  const playAccent=vi.fn(),stopAll=vi.fn(),trigger=vi.fn()
  const out={playAccent,stopAll,trigger} as unknown as PerformanceOutput
  for(const c of ['horns','sax','drop'] as const)playDirector(out,band,cue(start(),c),12,.5)
  expect(playAccent.mock.calls.map(([n])=>n.instrument)).toEqual(['trombone','trumpet','tenor','tenor'])
  expect(stopAll).toHaveBeenCalledWith(.009,12)
  expect(trigger).not.toHaveBeenCalled()
})
it('respects lock, meter and transposed chart',()=>{
  const s=start(),band=new BandPlayer()
  band.liveShift=1
  expect(band.chordNow(s)?.root).toBe(1)
  expect(cue({...s,locked:true},'drop').director).toBeUndefined()
  expect(cue({...s,timeSignature:'3/4'},'woro').director).toBeUndefined()
  expect(tick(cue({...s,timeSignature:'3/4'},'keys'),3).director?.active).toBeUndefined()
})
