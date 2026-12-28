import {it,expect} from 'vitest'
import {africanSongs,repertoire,stageScores,stageBands} from '../../src/renderer/src/live/repertoire'
import {songToStage} from '../../src/renderer/src/live/songStage'
import {initialLiveState,liveReducer,type LiveState} from '../../src/renderer/src/live/stageLogic'
import {BandPlayer} from '../../src/renderer/src/audio/bandPlayer'
import {GroovePlayer} from '../../src/renderer/src/audio/grooveEngine'
import {scheduleBand} from '../../src/renderer/src/audio/performance'

import {lyrics} from '../../src/renderer/src/display/frame'
import {timeline} from '../../src/renderer/src/display/importSong'
const lauda='Praise, My Soul, the King of Heaven'
it('projects all four verses on their three musical phrases',()=>{
  expect(lyrics[lauda]).toHaveLength(6)
  for(const verse of lyrics[lauda].slice(1,5))
    expect(timeline(verse,25,2).map(c=>c.start)).toEqual([0,18,34])
})
const allSongs=[...repertoire,...africanSongs]
it('assigns distinct practice charts to all 40 titles',()=>{
  expect(new Set(africanSongs.map(e=>e.song.sections.map(s=>s.chords).join('|'))).size).toBe(40)
})
for(const title of ['Nigerian Fast Praise',...africanSongs.map(e=>e.song.title),...repertoire.filter(e=>e.category==='Hymns').map(e=>e.song.title)]){
  it(title+' plays the written bars and all band channels on the shared clock',()=>{
    const {song}=allSongs.find(e=>e.song.title===title)!
    const groove=stageScores.get(song.grooves[song.feel])!
    const kit=new GroovePlayer(()=>groove,()=>.5)
    const band=new BandPlayer()
    band.settings=stageBands.get('starter:'+song.id)!
    const channels=new Set<string>()
    const arrangement=songToStage(song)
    let state=liveReducer(initialLiveState(arrangement),{type:'load-song',song:arrangement})
    state=liveReducer(state,{type:'play'})
    let prev:LiveState|null=null
    const bars=arrangement.sections.reduce((sum,s)=>sum+s.bars,0)
    for(let i=0;i<bars*Number(song.timeSignature[0]);i++){
      const hits=kit.hitsForBeat(prev,state,{metronome:false})
      if(hits.length)channels.add('kit')
      expect(band.chordsFor(state)).toHaveLength(state.sections[state.sectionIndex].bars)
      expect(band.chordNow(state)).toBeTruthy()
      scheduleBand({
        playKeys:n=>channels.add(n.sectionStrings?'strings':n.hymnLead?'melody':'keys'),
        playBass:()=>channels.add('bass'),playOrgan:()=>channels.add('organ'),
        playAccent:n=>channels.add(n.voice),playPerc:n=>channels.add(n.sound==='talking'?'talking':'hand')
      },band,state,kit.current,i*60/song.bpm,60/song.bpm)
      prev=state
      state=liveReducer(state,{type:'tick'})
    }
    const demo=song.id.startsWith('winners-praise-')
    if(demo)expect(channels.has('melody')).toBe(false)
    else if(title!=='Nigerian Fast Praise')expect(channels.has('melody')).toBe(true)
    for(const name of ['kit','bass','keys','organ','guitar','brass',...(title==='Blessed Assurance'?[]:['hand']),demo||title==='Nigerian Fast Praise'?'talking':'strings'])
      expect(channels.has(name),name).toBe(true)
  })
}

import {themes} from '../../src/renderer/src/audio/carolThemes'
it('ships every hymn with playable melody, harmony and timed slides without imports',()=>{
  const hymns=repertoire.filter(r=>r.category==='Hymns'&&!r.song.id.startsWith('import-'))
  expect(hymns.length).toBeGreaterThanOrEqual(55)
  for(const {song} of hymns){
    const score=stageScores.get(song.grooves[song.feel])!
    expect(score.fullBand,song.title).toBe(true)
    const tune=themes.get(score.description)!
    const meter=Number(song.timeSignature[0])
    expect(lyrics[song.title]).toHaveLength(song.sections.length)
    song.sections.forEach(({name,bars,chords},i)=>{
      expect(chords?.split('|')).toHaveLength(bars)
      if(name==='Intro'||name==='Amen')return
      const slides=timeline(lyrics[song.title][i],bars,meter)
      expect(slides[0].start).toBe(0)
      expect(slides.length).toBeGreaterThan(1)
      expect(slides.every(c=>!c.invalid&&c.text.trim())).toBe(true)
      for(let bar=1;bar<=bars;bar++){
        const notes=tune.line(name,bar)
        if(bar===1)expect(notes.length,song.title).toBeGreaterThan(0)
        for(const n of notes)expect(n.midi>0&&n.at>=0&&n.beats>0&&n.at<meter&&n.beats<=meter*3).toBe(true)
      }
    })
  }
})
