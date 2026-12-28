import {it,expect} from 'vitest'
import {carols,christmasArrangement} from '../../src/renderer/src/drum/christmas'
import {badChords,parseChordLine} from '../../src/shared/band/harmony'
import {sanitizeSong} from '../../src/shared/setlist'
import {sanitizeGroove} from '../../src/shared/groove'
import {sanitizeBand} from '../../src/shared/band/settings'
it.each(carols)('retains the $title arrangement across storage',c=>{
 const {song,groove,band}=christmasArrangement(c)
 const stored=sanitizeSong({...song,id:c.id})
 const g=sanitizeGroove({...groove,id:c.id})
 expect(g.description).toEqual('Christmas / '+c.id)
 expect(stored.sections.map(s=>s.chords)).toEqual(song.sections.map(s=>s.chords))
 expect(badChords(band.vamp)).toEqual([])
 expect(sanitizeBand(band).vamp).toEqual(band.vamp)
 expect(parseChordLine(band.vamp)).toHaveLength(stored.sections.reduce((n,s)=>n+s.bars,0))
 expect(g.parts.mainA).toBeDefined()
 expect(g.parts.mainB).toBeDefined()
 expect(g.timeSignature).toBe(c.rhythm==='hymn-34'?'3/4':'4/4')
})

import {scheduleBand} from '../../src/renderer/src/audio/performance'
import {BandPlayer} from '../../src/renderer/src/audio/bandPlayer'
import {initialLiveState} from '../../src/renderer/src/live/stageLogic'
it('plays the Silent Night theme immediately and honors the keys mute',()=>{
  const {song,band,groove}=christmasArrangement(carols[0])
  const player=new BandPlayer()
  player.settings=band
  const notes:number[]=[]
  function opening(){
    for(let bar=1;bar<=2;bar++)for(let beat=1;beat<=3;beat++){
      scheduleBand({playKeys:n=>notes.push(n.midi)},player,{
        ...initialLiveState({bpm:song.bpm,timeSignature:'3/4'}),transport:'playing',sectionIndex:0,
        sections:[{name:'Intro',bars:4,chords:song.sections[0].chords}],bar,barInSection:bar,beat
      },{groove,part:'mainA',startBar:1},0,60/song.bpm)
    }
  }
  opening()
  expect(notes).toEqual([74,76,74,71])
  notes.length=0
  player.setMuted('keys',true)
  opening()
  expect(notes).toEqual([])
})

import {themes} from '../../src/renderer/src/audio/carolThemes'
it.each(carols)('plays a distinct $title piano theme through each section',c=>{
  const {song,groove,band}=christmasArrangement(c)
  const theme=themes.get(groove.description!)!
  const meter=Number(song.timeSignature[0])
  for(const section of song.sections){
    const notes=Array.from({length:section.bars},(_,i)=>theme.line(section.name,i+1)).flat()
    expect(notes.reduce((sum,n)=>sum+n.beats,0),section.name).toBe(section.bars*meter)
  }
  const player=new BandPlayer()
  player.settings=band
  const heard:number[]=[]
  for(let beat=1;beat<=meter;beat++)scheduleBand({playKeys:n=>heard.push(n.midi)},player,{
    ...initialLiveState({bpm:song.bpm,timeSignature:song.timeSignature}),transport:'playing',sectionIndex:0,
    sections:[{name:'Intro',bars:4,chords:song.sections[0].chords}],bar:1,barInSection:1,beat
  },{groove,part:'mainA',startBar:1},0,60/song.bpm)
  expect(heard).toEqual(theme.line('Intro',1).map(n=>n.midi))
})
