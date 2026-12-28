import {scoreDrums} from '../live/songDrums'
import {sanitizeGroove,type Groove} from '@shared/groove'
import {createSong,newSection} from '@shared/setlist'
import {DEFAULT_BAND,drumsFor,type BandSettings} from '@shared/band/settings'
import {grooveFromSpec} from '@shared/builtinGrooves'
import {GROOVE_LIBRARY} from '@shared/grooveLibrary'

type Phrase=[string,number,string]
type Carol={id:string;title:string;key:string;bpm:number;rhythm:string;form:Phrase[]}
const silent='G G G G D7 D7 G G C C G G C C G G D7 D7 G Em G/D D7 G G'
const mary='Em D Cmaj7 B7 Em D Cmaj7 B7 Am7 D G Em Am7 C B7 B7'
const joy='D A D D G A D D D D A A D G D/A A7'
const faithful='G D G D Em A7 D D G C G D G Em D7 G'
const manger='G G C G D7 D7 G G G G C G D7 G D7 G'
const noel='D A G D G D A D D A G D G D A D'
export const carols:Carol[]=[
  {id:'silent-night',title:'Silent Night',key:'G',bpm:76,rhythm:'hymn-34',form:[
    ['Intro',1,'G C G/D D7'],['Verse 1',1,silent],['Verse 2',2,silent],['Verse 3',3,silent],['Amen',1,'C G/D D7 G']]},
  {id:'mary-did-you-know',title:'Mary, Did You Know?',key:'Em',bpm:72,rhythm:'hymn-ballad-44',form:[
    ['Intro',1,'Em D Cmaj7 B7'],['Verse 1',2,mary],['Verse 2',3,mary],['Bridge',4,'C D Em Em C D B7 B7'],['Final verse',3,mary],['Outro',1,'Em D Cmaj7 Em']]},
  {id:'away-in-a-manger',title:'Away in a Manger',key:'G',bpm:84,rhythm:'hymn-34',form:[
    ['Intro',1,'G D7'],['Verse 1',1,manger],['Verse 2',2,manger],['Verse 3',3,manger],['Outro',1,'C G']]},
  {id:'the-first-noel',title:'The First Noel',key:'D',bpm:90,rhythm:'hymn-34',form:[
    ['Intro',1,'D G D A'],['Verse 1',2,noel],['Refrain',3,'D A G D G D A D'],['Verse 2',2,noel],['Refrain',4,'D A G D G D A D'],['Outro',2,'G D A D']]},
  {id:'o-come-all-ye-faithful',title:'O Come, All Ye Faithful',key:'G',bpm:98,rhythm:'hymn-march-44',form:[
    ['Intro',2,'G C G D'],['Verse 1',2,faithful],['Adoration',3,'G G G D G C G/D D7 G G'],['Verse 2',3,faithful],['Adoration',4,'G G G D G C G/D D7 G G'],['Outro',2,'C G']]},
  {id:'joy-to-the-world',title:'Joy to the World',key:'D',bpm:112,rhythm:'hymn-march-44',form:[
    ['Intro',2,'D G D A'],['Verse 1',3,joy],['Verse 2',4,joy],['Lift',3,'D G D A'],['Verse 3',5,joy],['Finale',3,'D G A7 D']]}
]
export function christmasPlan(c:Carol,line:string){
  const bars=line.split('|')
  let start=0
  return c.form.map(([name,intensity,part])=>{
    const count=part.split(' ').length
    const chords=bars.slice(start,start+count).join('|').trim()
    start+=count
    return {...newSection(name,count),intensity,chords}
  })
}
export function christmasArrangement(c:Carol,legacy=false){
  const groove=grooveFromSpec(GROOVE_LIBRARY.find(g=>g.key===c.rhythm)!)
  const soft=c.bpm<95
  groove.description='Christmas / '+c.id
  groove.name=c.title
  groove.bpm=c.bpm
  groove.fullBand=true
  for(const pattern of Object.values(groove.parts)){
    for(const lane of pattern?.tracks??[])lane.steps=lane.steps.map(v=>v*(soft?.59:.8))
  }
  const vamp=c.form.map(p=>p[2]).join(' ').split(' ').join(' | ')
  const band:BandSettings={...DEFAULT_BAND,production:true,vamp,arrangement:'build',
    keys:{on:true,sound:'piano',padUnder:soft},bass:{on:true,style:'finger'},
    organ:{...DEFAULT_BAND.organ,on:true,style:'worship'},
    percussion:{on:!soft,ensemble:'worship',drums:drumsFor('worship')}}
  const song=createSong('',c.title)
  song.key=c.key
  song.bpm=c.bpm
  song.timeSignature=groove.timeSignature
  song.feel=groove.feel
  song.intensity=c.form[0][1]
  song.grooves[song.feel]=groove.id
  song.sections=christmasPlan(c,vamp)
  song.notes='Levora Christmas • Instrumental rehearsal arrangement. Confirm the key and section lengths with your choir.'
  return {groove:legacy?groove:scoreDrums(groove,c.title),band,song}
}

// Upgrade only untouched factory rhythms. Leave operator edits and saved IDs intact.
export function upgradeCarol(g:Groove){
  const c=carols.find(c=>g.description==='Christmas / '+c.id)
  if(!c)return g
  const original=christmasArrangement(c,true).groove
  const parts=JSON.stringify(g.parts)
  if(parts!==JSON.stringify(original.parts)&&parts!==JSON.stringify(sanitizeGroove(original).parts))return g
  return scoreDrums(g,c.title)
}
