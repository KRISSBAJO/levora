import {it,expect} from 'vitest'
import {readHymn} from '../../src/renderer/src/live/readHymn'
import {repertoire,stageBands,stageScores,registerHymn} from '../../src/renderer/src/live/repertoire'
import {themes} from '../../src/renderer/src/audio/carolThemes'
import {lyrics} from '../../src/renderer/src/display/frame'
import {beatSlide} from '../../src/renderer/src/display/importSong'
import {songToStage} from '../../src/renderer/src/live/songStage'
import {initialLiveState,liveReducer} from '../../src/renderer/src/live/stageLogic'
import {BandPlayer} from '../../src/renderer/src/audio/bandPlayer'
import {playScore} from '../../src/renderer/src/audio/songScore'
const xml=(data:string)=>new TextEncoder().encode('<score-partwise><part><measure><attributes><divisions>2</divisions><time><beats>9</beats><beat-type>8</beat-type></time></attributes>'+data+'</measure></part></score-partwise>')
it('retains XML harmony, lyric syllables and pickup position',()=>{
 const {hymn}=readHymn(xml('<harmony><root><root-step>G</root-step></root><kind>major</kind></harmony><note><pitch><step>B</step><octave>4</octave></pitch><duration>3</duration><lyric><text>Test</text></lyric></note>'),'Example')
 expect(hymn.bars[0]).toEqual([{midi:71,at:2,beats:1}])
 expect(hymn.chords).toEqual(['G'])
 const {song}=registerHymn(hymn,'case')
 expect(lyrics[song.title][1]).toContain('Test')
 expect(stageScores.get(song.grooves[song.feel])!.stepsPerBeat).toBe(3)
})
it('keeps note durations, tempo and words in MIDI and excludes drum channel',()=>{
 const track=[0,255,81,3,7,161,32,0,255,5,2,72,105,0,153,36,90,0,144,64,92,96,128,64,0,0,255,47,0]
 const {hymn}=readHymn(Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,track.length,...track]),'Fixture')
 expect(hymn.bpm).toBe(120)
 expect(hymn.words).toEqual(['Hi'])
 expect(hymn.bars).toEqual([[{midi:64,at:0,beats:1}]])
})
it('rejects unsupported repeat marks and non-score input',()=>{
 expect(()=>readHymn(xml('<repeat/>'),'')).toThrow(/repeat/)
 expect(()=>readHymn(new Uint8Array(2),'')).toThrow()
})
it('plays Assurance with pickups, three refrains, and transposes the guide with harmony',()=>{
 const {song}=repertoire.find(r=>r.song.title==='Blessed Assurance')!
 const g=stageScores.get(song.grooves[song.feel])!
 const line=themes.get(g.description)!.line
 expect(line('Intro',2)).toHaveLength(3)
 expect(song.sections).toHaveLength(8)
 expect(beatSlide(lyrics[song.title][1],8,3,8,3)).toMatch(/story/)
 const band=new BandPlayer()
 band.settings={...stageBands.get('starter:'+song.id)!,transpose:2}
 const stage=songToStage(song)
 const state={...liveReducer(initialLiveState(stage),{type:'load-song',song:stage}),sectionIndex:1,beat:1,barInSection:1}
 const lead:number[]=[]
 playScore({playKeys:n=>{if(n.hymnLead)lead.push(n.midi)}},band,state,g,0,.7,true)
 expect(lead).toEqual([71])
 expect(band.chordNow(state)?.symbol).toBe('E')
})
