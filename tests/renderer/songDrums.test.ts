import {expect,it} from 'vitest'
import {stageScores,repertoire} from '../../src/renderer/src/live/repertoire'
import {partHits} from '../../src/renderer/src/audio/grooveEngine'
import {carols,christmasArrangement,upgradeCarol} from '../../src/renderer/src/drum/christmas'
import {sanitizeGroove,beatsInBar} from '../../src/shared/groove'
import {builtInGrooves} from '../../src/shared/builtinGrooves'
import {songGroove} from '../../src/renderer/src/setlist/LibraryContext'
import {scheduleBand} from '../../src/renderer/src/audio/performance'
import {BandPlayer} from '../../src/renderer/src/audio/bandPlayer'
import {initialLiveState} from '../../src/renderer/src/live/stageLogic'

it('resolves distinct audible rhythms at rehearsal intensity for every named preset',()=>{
 const all=new Map([...builtInGrooves().map(g=>[g.id,g] as const),...stageScores])
 const rhythms=new Map<string,string>()
 for(const {category,song} of repertoire){
   if(category.startsWith('Grooves'))continue
   const g=songGroove(song.grooves,song.feel,song.timeSignature,all)!
   const pattern=Array.from({length:beatsInBar(g.timeSignature)*2},(_,i)=>{
     const beats=beatsInBar(g.timeSignature)
     return partHits(g,'mainA',Math.floor(i/beats),i%beats,2,()=>.5,true).map(h=>[h.sound,h.at]).sort()
   })
   const key=JSON.stringify(pattern)
   expect(rhythms.get(key),song.title).toBeUndefined()
   rhythms.set(key,song.title)
 }
 expect(rhythms.size).toBe(69)
})
it.each(carols)('upgrades factory $title but leaves custom hits intact',c=>{
 const old=sanitizeGroove({...christmasArrangement(c,true).groove,id:'saved'})
 expect(upgradeCarol(old).parts.mainA).toEqual(christmasArrangement(c).groove.parts.mainA)
 old.parts.mainA!.tracks[0].steps[0]=.23
 expect(upgradeCarol(old)).toBe(old)
})
it.each(carols)('allows $title piano guide with the other musicians off',c=>{
 const {song}=repertoire.find(e=>e.song.title===c.title)!
 const groove=stageScores.get(song.grooves[song.feel])!
 const notes:number[]=[]
 const state={...initialLiveState({bpm:song.bpm,timeSignature:song.timeSignature}),transport:'playing' as const,sections:[{name:'Intro',bars:2,chords:song.sections[0].chords}],barInSection:1,beat:1}
 const play=(guide:boolean)=>scheduleBand({playKeys:n=>notes.push(n.midi)},new BandPlayer(),state,{groove,part:'intro',startBar:1},0,.5,guide)
 play(false)
 expect(notes).toHaveLength(0)
 play(true)
 expect(notes.length).toBeGreaterThan(0)
})
