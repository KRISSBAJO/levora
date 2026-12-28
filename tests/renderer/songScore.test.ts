import { expect,it } from 'vitest'
import { sanitizeGroove } from '../../src/shared/groove'
import { christmasArrangement,carols } from '../../src/renderer/src/drum/christmas'
import { initialLiveState } from '../../src/renderer/src/live/stageLogic'
import { BandPlayer } from '../../src/renderer/src/audio/bandPlayer'
import { scheduleBand } from '../../src/renderer/src/audio/performance'
import { trackGain } from '../../src/renderer/src/audio/songScore'

it('keeps section notes and mutes through serialization and isolates the next verse',()=>{
 const {groove,song,band}=christmasArrangement(carols[0])
 groove.score={1:{melody:{notes:{'1-0':2,'1-1':99}},keys:{mute:true},bass:{pattern:'..5...',gain:.5},guitar:{pattern:'1.....'},kit:{mute:true},organ:{pattern:'C.....'}}}
 const saved=sanitizeGroove(JSON.parse(JSON.stringify(groove)))
 const player=new BandPlayer()
 player.settings=band
 function hear(sectionIndex:number){
   const piano:number[]=[],bass:number[]=[],organ:number[]=[],guitar:number[]=[]
   for(let beat=1;beat<=3;beat++)scheduleBand({
     playKeys:n=>piano.push(n.midi),playBass:n=>bass.push(beat),playOrgan:n=>organ.push(n.midi),
     playAccent:n=>guitar.push(n.midi)
   },player,{...initialLiveState({bpm:76,timeSignature:'3/4'}),transport:'playing',bar:5,barInSection:1,beat,
     sections:song.sections.map(s=>({name:s.name,bars:s.bars,chords:s.chords})),sectionIndex},
     {groove:saved,part:'mainA',startBar:1},0,60/76)
   return {piano,bass,organ,guitar}
 }
 const verse=hear(1)
 expect(verse.piano).toEqual([76,74])
 expect(verse.bass).toEqual([2])
 expect(verse.organ).toHaveLength(3)
 expect(verse.guitar).toHaveLength(1)
 expect(trackGain(saved,1,'kit')).toBe(0)
 expect(trackGain(saved,2,'kit')).toBe(1)
 expect(hear(2).piano[0]).toBe(74)
})
