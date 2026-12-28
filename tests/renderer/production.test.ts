import {it,expect} from 'vitest'
import {produce,styles,keys,sections} from '../../src/renderer/src/drum/production'
import {level,accents} from '../../src/renderer/src/audio/sessionMix'
import {parseChord,badChords} from '../../src/shared/band/harmony'
import {sanitizeBand} from '../../src/shared/band/settings'
it('builds valid charts in every key and style',()=>{
  styles.forEach((_,i)=>keys.forEach((key,k)=>{
    const {g,band}=produce(i,key,k)
    expect(g.timeSignature).toBe('4/4')
    expect(badChords(band.vamp)).toEqual([])
    expect(sanitizeBand(band).production).toBe(true)
    expect(band.vamp.split('|')).toHaveLength(56)
    for(const s of sections(band.vamp))expect(s.chords.split('|')).toHaveLength(s.bars)
  }))
})
it('keeps live mutes independent and solos exclusive',()=>{
 const mix={guitar:{mute:false,gain:.6,solo:true},organ:{mute:true,gain:.7,solo:true}}
 expect(level(mix,'guitar')).toBe(.6)
 expect(level(mix,'organ')).toBe(0)
 expect(level(mix,'kit')).toBe(0)
 expect(level({},'kit')).toBe(1)
})
it('answers the guitar with horns at high intensity',()=>{
 const c=parseChord('D')!
 expect(accents(c,2,2,2,false,false).map(x=>x.voice)).toEqual(['guitar'])
 expect(accents(c,2,2,5,false,false).filter(x=>x.voice==='brass')).toHaveLength(3)
})

import {sanitizeGroove} from '../../src/shared/groove'
import {scheduleBand} from '../../src/renderer/src/audio/performance'
import {BandPlayer} from '../../src/renderer/src/audio/bandPlayer'
import {initialLiveState} from '../../src/renderer/src/live/stageLogic'
it('plays saved accents on stage and drops pitched parts during the percussion break',()=>{
 const {g,band}=produce(0,'D',2)
 const player=new BandPlayer()
 player.settings=sanitizeBand(band)
 const current={groove:sanitizeGroove({...g,id:'test-saved'}),part:'mainB' as const,startBar:1}
 const heard:string[]=[]
 const out={playAccent:(n:{voice:string})=>{heard.push(n.voice)},playBass:()=>heard.push('bass'),playPerc:()=>heard.push('hand')}
 const state={...initialLiveState({bpm:138,timeSignature:'4/4'}),feel:g.feel,transport:'playing' as const,bar:2,barInSection:2,beat:2,intensity:5,sectionIndex:0,sections:[{name:'Chorus',bars:8,chords:'D'}]}
 scheduleBand(out,player,state,current,0,.435)
 expect(heard).toContain('brass')
 expect(heard).toContain('guitar')
 heard.length=0
 for(let beat=1;beat<=4;beat++)scheduleBand(out,player,{...state,bar:3,beat,sections:[{name:'Percussion',bars:4,chords:'D'}]},current,0,.435)
 expect(new Set(heard)).toEqual(new Set(['hand']))
})

it('stages Nigerian praise entrances and leaves a clear drum turnaround',()=>{
  const {g,band}=produce(0,'D',2)
  const player=new BandPlayer()
  player.settings=band
  const heard=new Set<string>()
  const out={playAccent:(n:{voice:string})=>heard.add(n.voice),playBass:()=>heard.add('bass'),
    playKeys:()=>heard.add('keys'),playOrgan:()=>heard.add('organ')}
  function listen(bar:number,part:'mainA'|'fill',start=1){
    heard.clear()
    for(let beat=start;beat<=4;beat++){
      scheduleBand(out,player,{...initialLiveState({bpm:138,timeSignature:'4/4'}),transport:'playing',
        bar,barInSection:bar,beat,feel:g.feel,intensity:2,sections:[{name:'Intro',bars:4,chords:'D'}]},
        {groove:g,part,startBar:1},0,.435)
    }
    return [...heard]
  }
  expect(listen(1,'mainA')).toEqual([])
  expect(listen(2,'mainA')).toEqual(['guitar'])
  expect(listen(3,'mainA')).toContain('bass')
  expect(listen(4,'fill',3)).not.toContain('guitar')
})
it('varies highlife picking across four bars',()=>{
  const phrases=new Set<string>()
  for(let bar=1;bar<=4;bar++){
    const notes=[1,2,3,4].flatMap(beat=>accents(parseChord('D')!,beat,bar,3,false,false)
      .map(n=>{expect(n.at).toBeLessThan(1);return beat+n.at}))
    phrases.add(notes.join(','))
  }
  expect(phrases.size).toBe(4)
})
