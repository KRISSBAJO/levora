import {SIGNATURE_SOUNDS} from '@shared/band/signature'
import {signatureSong} from './signatureSongs'
import {practiceBand} from './practiceBand'
import {praiseTitles,groups as praiseGroups} from '../display/praiseList'
import {hymnScores} from './hymnScores'
import {erie,nicaea,expandScore} from './hymnBook'
import {themes} from '../audio/carolThemes'
import {lyrics} from '../display/frame'
import {parseChord} from '@shared/band/harmony'
import {pulses,type Hymn} from './readHymn'
import {assurance} from './assurance'
import {parseSteps} from '@shared/groove'

import {produce,sections} from '../drum/production'
import {DEFAULT_BAND,drumsFor,type BandSettings} from '@shared/band/settings'
import {carols,christmasArrangement} from '../drum/christmas'
import {scoreDrums,hymnDrums} from './songDrums'
import type {Groove} from '@shared/groove'
import { createSong, newSection, type Song } from '@shared/setlist'
import { GROOVE_LIBRARY } from '@shared/grooveLibrary'
import { grooveFromSpec } from '@shared/builtinGrooves'
import { GENRE_LABEL } from '@shared/groove'

// Rehearsal starting points. Each pair is a section label and a bar count.
type Chart = [string, string, number, ...[string,number][]]
const groups: Record<string,Chart[]> = {
  Christmas: [
    ['Mary, Did You Know?','hymn-ballad-44',72],
    ['Silent Night','hymn-34',78,['Verse',24],['Verse',24],['Verse',24]],
    ['Joy to the World','hymn-march-44',108,['Verse',16],['Verse',16],['Verse',16]],
    ['O Come, All Ye Faithful','hymn-march-44',96,['Verse',8],['Refrain',8],['Verse',8],['Refrain',8]],
    ['Hark! The Herald Angels Sing','hymn-march-44',104,['Verse',16],['Refrain',4],['Verse',16],['Refrain',4]],
    ['The First Noel','hymn-34',90,['Verse',16],['Refrain',8],['Verse',16],['Refrain',8]],
    ['Away in a Manger','hymn-34',84,['Verse',16],['Verse',16],['Verse',16]],
    ['Jingle Bells','hymn-march-24',120,['Verse',16],['Chorus',16],['Verse',16],['Chorus',16]],
    ['We Wish You a Merry Christmas','celebration-34',116,['Verse',8],['Refrain',8],['Verse',8],['Refrain',8]]
  ],
  Hymns: [
    ['Praise, My Soul, the King of Heaven','hymn-march-24',104],
    ['Amazing Grace','hymn-34',82,['Verse',16],['Verse',16],['Verse',16]],
    ['Blessed Assurance','hymn-34',82],
    ['Holy, Holy, Holy','hymn-ballad-44',72],
    ['What a Friend We Have in Jesus','hymn-ballad-44',88]
  ],
  'African praise': [
    ['Yoruba praise medley','yoruba-juju-praise',108,['Call',4],['Response',4],['Chorus',8],['Dance',16]],
    ['Igbo thanksgiving','igbo-highlife-praise',116,['Verse',8],['Response',8],['Dance',16],['Chorus',8]],
    ['Nigerian Fast Praise','nigerian-fast-praise',138,['Call',4],['Response',4],['Chorus',8],['Dance',16],['Vamp',8]],
    ['Ghanaian highlife','ghana-highlife-praise',120,['Verse',8],['Chorus',8],['Interlude',4],['Chorus',8]],
    ['African worship','african-worship-68',60,['Verse',8],['Chorus',8],['Vamp',8],['Chorus',8]]
  ]
}

export const stageScores=new Map<string,Groove>()
export const stageBands=new Map<string,BandSettings>()
function preset(category:string, [title,key,bpm,...form]:Chart) {
  const spec = GROOVE_LIBRARY.find(g=>g.key===key)!
  const {id,feel,timeSignature} = grooveFromSpec(spec)
  const song:Song = {
    ...createSong('preset-'+key+'-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-'),title),
    bpm,feel,timeSignature,grooves:{worship:'',praise:'',[feel]:id},
    sections:[newSection('Intro',2),...form.map(([name,bars],i)=>({
      ...newSection(name,bars), intensity: name==='Dance'?4:i===0 || name==='Verse'?2:3
    })),newSection('Outro',2)]
  }
  const hymn=[assurance,erie,nicaea].find(h=>h.title===title)
  if(category==='Hymns'&&hymn)return registerHymn(hymn,song.id)
  const lauda=title==='Praise, My Soul, the King of Heaven'
  if(title==='Nigerian Fast Praise'||title==='Amazing Grace'||lauda){
    const praise=title==='Nigerian Fast Praise'
    const scoreId='builtin:'+song.id
    const take=praise?produce(0,'F',4):null
    const g=take?.g??scoreDrums(grooveFromSpec(spec),title)
    if(take){
      song.key='F'
      song.sections=sections(take.band.vamp)
      song.sections[1].intensity=4
      stageBands.set('starter:'+song.id,take.band)
    }else{
      song.key=lauda?'D':'G'
      g.description=lauda?'Hymn / lauda-anima':'Hymn / amazing-grace'
      const verse='G G7 C G G G/B D D7 G G7 C G/B Em G D7 G'
      const stanza='D A7 D/F# G D Bm G Em A F#7 Bm D E7 A A7 Bm A D G D A7 D G A7 D'
      const chart=lauda?['D A7',stanza,stanza,stanza,stanza,'G D']:['G D7',verse,verse,verse,'C G']
      song.sections=chart.map((line,i)=>{
        const bars=line.split(' ')
        return {...newSection(i===0?'Intro':i===chart.length-1?'Amen':'Verse '+i,bars.length),
          intensity:(lauda?[2,3,2,3,4,2]:[2,2,3,4,2])[i],chords:bars.join(' | ')}
      })
      stageBands.set('starter:'+song.id,{...DEFAULT_BAND,production:true,arrangement:'everyone',
        keys:{on:true,sound:'piano',padUnder:false},bass:{on:true,style:'finger'},
        organ:{...DEFAULT_BAND.organ,on:true,style:'worship',drawbars:[3,0,8,5,0,2,0,0,0]},
        percussion:{on:true,ensemble:'worship',drums:drumsFor('worship')}})
    }
    song.grooves[feel]=scoreId
    stageScores.set(scoreId,{...g,id:scoreId,fullBand:true,bpm,name:title})
    return {category,song}
  }
  if(category==='Christmas'||category==='Hymns'){
    const carol=carols.find(c=>c.title===title)
    const arrangement=carol?christmasArrangement(carol):null
    const score=arrangement?.groove??scoreDrums(grooveFromSpec(spec),title)
    const scoreId='builtin:'+song.id
    const staged=arrangement?.song??song
    staged.id=song.id
    staged.grooves[feel]=scoreId
    stageScores.set(scoreId,{...score,id:scoreId,bpm:staged.bpm,name:title+' · '+spec.name})
    return {category,song:staged}
  }
  return {category,song}
}
export const writtenMeters=new Map<string,string>()
const storageKey='levora.hymns.v1'
export function registerHymn(h:Hymn,id:string,bookMeter?:number){
  const meter=bookMeter??pulses(h.meter)
  writtenMeters.set(h.title,h.meter)
  if(!h.names){
    const sizes=[2],names=['Intro'],words=['']
    for(let i=0;i<h.bars.length;i+=8){
      names.push('Part '+(1+i/8))
      sizes.push(Math.min(8,h.bars.length-i))
      words.push(h.words.slice(i,i+8).map((w,j)=>w.trim()?'@'+(j+1)+'.1 '+w.trim():'').filter(Boolean).join('\n'))
    }
    names.push('Outro');sizes.push(1);words.push('')
    h={...h,names,sizes,words,bars:[[],[],...h.bars,[]],chords:[h.chords[0],h.chords[0],...h.chords,h.chords.at(-1)!]}
  }
  const spec=GROOVE_LIBRARY.find(g=>g.key===(h.highlife?'igbo-highlife-praise':{2:'hymn-march-24',3:'hymn-34',4:'hymn-ballad-44'}[meter]))!
  const g=scoreDrums(grooveFromSpec(spec),h.title),song=createSong(id,h.title)
  const compound=h.meter.endsWith('/8')||h.meter==='6/4'
  const desc='Hymn / '+id,scoreId='builtin:'+id
  const {names=[],sizes=[],words}=h
  const starts=new Map<string,number>()
  let cursor=0
  song.sections=names.map((name,i)=>{
    starts.set(name,cursor)
    const chords=h.chords.slice(cursor,cursor+sizes[i]).join(' | ')
    cursor+=sizes[i]
    return {...newSection(name,sizes[i]),chords,intensity:name.startsWith('Chorus')?4:i===0?2:3}
  })
  const first=parseChord(h.chords[0].split(' ')[0])!
  song.bpm=h.bpm;song.feel=g.feel;song.timeSignature=g.timeSignature
  song.key=first.symbol;song.grooves[g.feel]=scoreId
  if(compound){
    g.stepsPerBeat=3
    for(const pattern of Object.values(g.parts)){
      if(!pattern)continue
      for(const track of pattern.tracks){
        const old=track.steps
        track.steps=Array.from({length:pattern.bars*meter*3},(_,i)=>old[Math.round(i*old.length/(pattern.bars*meter*3))]??0)
      }
    }
    const main={bars:1,tracks:([['kick','6..','...'],['ride','5.2','3.2'],['rim','...','4..']] as const).map(([instrument,first,other])=>({
      instrument,minIntensity:1,maxIntensity:5,steps:parseSteps(first+other.repeat(meter-1))
    }))}
    g.parts.mainA=main
    g.parts.mainB={bars:1,tracks:main.tracks.map(t=>({...t,steps:t.steps.map(v=>v*1.18)}))}
    g.parts.intro={bars:1,tracks:main.tracks.slice(0,2)}
  }
  if(bookMeter)hymnDrums(g,meter,h.bars.slice(2,4),h.bpm,h.title)
  themes.set(desc,{root:first.root,line:(section,bar)=>h.bars[(starts.get(section)??0)+bar-1]??[]})
  lyrics[h.title]=words
  stageScores.set(scoreId,{...g,id:scoreId,description:desc,fullBand:true,bpm:h.bpm,name:h.title+' · '+h.meter})
  stageBands.set('starter:'+id,{...DEFAULT_BAND,production:true,arrangement:'everyone',
    keys:{on:true,sound:'piano',padUnder:false},bass:{on:true,style:'finger'},
    organ:{...DEFAULT_BAND.organ,on:true,style:'worship',drawbars:[3,0,8,5,0,2,0,0,0]},
    percussion:{on:!compound||!!bookMeter,ensemble:h.highlife?'highlife':'worship',drums:drumsFor(h.highlife?'highlife':'worship')}})
  return {category:h.highlife?'African recordings':'Hymns',song}
}

// Each entry has its own rehearsal chart, separate from any imported score.
const praiseRhythms=['igbo-highlife-praise','yoruba-juju-praise','nigerian-moderate-praise','nigerian-fast-praise']
export const africanSongs=praiseTitles.map(({id,title,group})=>{
  const key=praiseRhythms[praiseGroups.indexOf(group)]
  const bpm=GROOVE_LIBRARY.find(g=>g.key===key)!.bpm
  const entry=preset('African · '+group,[title,key,bpm,['Verse',16],['Chorus',8]])
  entry.song.id='winners-praise-'+id
  const {g,band}=practiceBand(entry.song,id,praiseGroups.indexOf(group))
  stageScores.set(g.id,g)
  stageBands.set('starter:'+entry.song.id,band)
  return entry
})
export const signatureSongs=SIGNATURE_SOUNDS.map(({id,mood})=>{
  const {song,groove,band}=signatureSong(id)
  stageScores.set(groove.id,groove)
  stageBands.set('starter:'+song.id,band)
  return {category:'Signature · '+(mood==='praise'?'African praise':'Worship'),song}
})
export const repertoire = [
  ...signatureSongs,
  ...Object.entries(groups).flatMap(([category,charts])=>charts.map(c=>preset(category,c))),
  ...hymnScores.map(s=>registerHymn(expandScore(s),'hymnal-'+s.title.toLowerCase().replace(/[^a-z0-9]+/g,'-'),s.meter)),
  ...GROOVE_LIBRARY.map(g=>preset('Grooves · '+GENRE_LABEL[g.genre],[g.name,g.key,g.bpm,['Verse',8],['Chorus',8],['Vamp',8]]))
]

function storedHymns():{id:string;h:Hymn}[]{
  const rows=JSON.parse(localStorage.getItem(storageKey)??'[]')
  if(!Array.isArray(rows))throw Error('Could not read the saved hymn library.')
  return rows
}
export function saveHymn(h:Hymn){
  if(repertoire.some(r=>r.song.title.toLowerCase()===h.title.toLowerCase())||h.title in lyrics)throw Error('Give this arrangement a unique title.')
  const id='import-'+crypto.randomUUID()
  const rows=storedHymns()
  localStorage.setItem(storageKey,JSON.stringify([...rows,{id,h}]))
  repertoire.unshift(registerHymn(h,id))
  return 'starter:'+id
}
try{
  for(const {id,h} of storedHymns())repertoire.unshift(registerHymn(h,id))
}catch{/* The built-in library also works when storage is unavailable. */}
