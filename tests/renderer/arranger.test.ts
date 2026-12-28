import {it,expect,vi} from 'vitest'
import {extract,generate,sources} from '../../src/renderer/src/drum/arranger'
import {renderSound} from '../../src/renderer/src/audio/synthKit'
import {PatternPreview} from '../../src/renderer/src/audio/patternPreview'
import {DEFAULT_BAND} from '../../src/shared/band/settings'
import {stepsPerBar} from '../../src/shared/groove'

it('extracts a bar of kick, hat and snare and rejects silence',()=>{
  const rate=22050
  const samples=new Float32Array(rate*2)
  expect(()=>extract(samples,rate)).toThrow()
  const ids=['kick','hatClosed','snare','hatClosed'] as const
  for(let i=0;i<8;i++){
    const a=renderSound(ids[i%4],rate,(_,n)=>{const d=new Float32Array(n);return {getChannelData:()=>d}}).getChannelData()
    samples.set(a.slice(0,Math.floor(rate/4)),Math.round(i*rate/4))
  }
  const g=extract(samples,rate,120)
  expect(g.parts.mainA!.tracks.map(t=>t.steps.flatMap((v,i)=>v?[i]:[]))).toEqual([[0,8],[4,12],[2,6,10,14]])
})
it('generates repeatable grooves across meters without modifying the originals',()=>{
  for(const s of sources){
    const g=generate(s,23,4)
    expect(g).toEqual(generate(s,23,4))
    expect(s.id).toContain('builtin:')
    for(const t of g.parts.mainA!.tracks)expect(t.steps.length).toBe(stepsPerBar(g)*g.parts.mainA!.bars)
  }
})
it('plays drums, piano, organ, bass and percussion on the preview clock',async()=>{
  let now=0
  let tick=()=>{}
  const out={now:()=>now,outputLatency:0,ensureRunning:async()=>{},idle:vi.fn(),stopAll:vi.fn(),
    trigger:vi.fn(),playKeys:vi.fn(),playOrgan:vi.fn(),playBass:vi.fn(),playPerc:vi.fn()}
  const preview=new PatternPreview(out,{start(cb){tick=cb},stop(){tick=()=>{}}})
  const band=structuredClone(DEFAULT_BAND)
  band.arrangement='everyone'
  band.vamp='C | F | G | Am'
  band.keys.sound='piano'
  band.keys.on=band.organ.on=band.bass.on=band.percussion.on=true
  await preview.play({groove:generate(sources[1],3,4),part:'mainA',bpm:120,intensity:4,band})
  for(;now<8;now+=.025)tick()
  for(const fn of [out.trigger,out.playKeys,out.playOrgan,out.playBass,out.playPerc])expect(fn).toHaveBeenCalled()
  expect(new Set(out.playBass.mock.calls.map(c=>c[0].midi)).size).toBeGreaterThan(1)
  preview.stop()
  expect(out.stopAll).toHaveBeenCalled()
})
