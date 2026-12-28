import {it,expect} from 'vitest'
import {vocalBars,vocalWords} from '../../src/renderer/src/drum/vocalScore'
import {registerHymn,stageBands,stageScores} from '../../src/renderer/src/live/repertoire'
import {themes} from '../../src/renderer/src/audio/carolThemes'
import {lyrics} from '../../src/renderer/src/display/frame'

it('maps a test tone and timed text to the same bar after the intro',async()=>{
  const x=Float32Array.from({length:36000},(_,i)=>i<20000?0:.2*Math.sin(i*2*Math.PI*220/8000))
  const bars=await vocalBars(x,120,.5,2)
  expect(bars[0]).toEqual([])
  expect(bars[1]).toEqual([{midi:57,at:0,beats:4}])
  const words=vocalWords([{seconds:2.5,text:'Test'}],120,.5,2)
  const {song,category}=registerHymn({title:'Tone test',highlife:true,meter:'4/4',bpm:120,bars,words,chords:['A','A']},'tone-test')
  expect(category).toMatch(/African/)
  expect(stageBands.get('starter:tone-test')?.percussion.ensemble).toBe('highlife')
  const g=stageScores.get(song.grooves[song.feel])!
  expect(themes.get(g.description)?.line('Part 1',2)).toEqual(bars[1])
  expect(lyrics[song.title][1]).toBe('@2.1 Test')
})
it('leaves silence empty',async()=>expect(await vocalBars(new Float32Array(16000),120,0,1)).toEqual([[]]))
