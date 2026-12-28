import {it,expect} from 'vitest'
import {chart,rate,stemWav,analyzeTracks} from '../../src/renderer/src/drum/chordAnalysis'
it('maps a full progression beyond the short loop and distinguishes minor chords',()=>{
  const other=new Float32Array(rate*20),bass=new Float32Array(other.length)
  const notes=[[60,64,67],[57,60,64],[65,69,72],[67,71,74],[62,65,69]]
  for(let i=0;i<other.length;i++){
    const chord=notes[Math.floor(i/(rate*2))%5]
    const tone=(m:number)=>Math.sin(2*Math.PI*440*2**((m-69)/12)*i/rate)
    for(const n of chord)other[i]+=.1*tone(n)
    bass[i]=.2*tone(chord[0]-12)
  }
  const drums=new Float32Array(other.length)
  for(let i=0;i<40;i++)drums[i*rate/2]=1
  const tracks={other,bass,drums,vocals:new Float32Array(other.length)}
  const result=analyzeTracks(tracks)
  expect(result.bpm).toBeCloseTo(120,0)
  expect(chart(tracks,120,0).map(c=>c.name)).toEqual(['C','Am','F','G','Dm','C','Am','F','G','Dm'])
  expect(stemWav(drums).size).toBe(44+drums.length*2)
})
it('leaves silence for manual review',()=>{
  const a=new Float32Array(rate*2)
  expect(chart({other:a,bass:a,drums:a,vocals:a},120,0)).toEqual([{name:'',uncertain:true}])
})
