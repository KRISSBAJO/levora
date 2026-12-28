import type {Groove} from '@shared/groove'
import type {Player,PartEdit} from '@shared/score'
import type {BandPlayer} from './bandPlayer'
import type {PerformanceOutput} from './performance'
import type {LiveState} from '../live/stageLogic'
import {themes} from './carolThemes'

export const voices=['keys','bass','organ','guitar','brass'] as const
type Voice=typeof voices[number]
// Piano, bass, organ, guitar and horns. Dots leave space for the choir.
const phrases:Record<string,Record<Voice,string>>={
 'silent-night':{keys:'1.53.5',bass:'1.....',organ:'C.....',guitar:'..3.5.',brass:'......'},
 'away-in-a-manger':{keys:'1.C.C.',bass:'1...5.',organ:'C.....',guitar:'.3.5.3',brass:'......'},
 'the-first-noel':{keys:'1.35.8',bass:'1..5..',organ:'C...C.',guitar:'..5.3.',brass:'5...3.'},
 'mary-did-you-know':{keys:'1.5.83.5',bass:'1....5..',organ:'C.......',guitar:'...3..5.',brass:'........'},
 'joy-to-the-world':{keys:'C..C.C..',bass:'1.5.8.5.',organ:'C...C...',guitar:'.3.5.3.5',brass:'C..5..C.'},
 'o-come-all-ye-faithful':{keys:'C...C.C.',bass:'1...5..1',organ:'C.......',guitar:'..C...C.',brass:'1.3.5...'}
}

export function phrase(g:Groove,section:number,name:string,voice:Voice){
  const row=phrases[g.description.slice('Christmas / '.length)]
  const pattern=row?.[voice]??''
  const custom=g.score?.[section]?.[voice]?.pattern
  if(custom?.length===pattern.length)return custom
  const rest='.'.repeat(pattern.length)
  if(name==='Intro')return rest
  if(/^(Outro|Finale|Amen)$/.test(name))return voice==='bass'?'1'+rest.slice(1):voice==='keys'||voice==='organ'?'C'+rest.slice(1):rest
  if(voice==='brass'&&!/Bridge|Verse 3|Refrain|Adoration|Lift/.test(name))return rest
  if(voice==='organ'&&name==='Verse 1')return rest
  if(voice==='guitar'&&name==='Verse 1'&&g.bpm<95)return rest
  return pattern
}
export const volume=(edit?:PartEdit)=>edit?.mute?0:edit?.gain??1
export function trackGain(g:Groove,index:number,voice:Player){
  return volume(g.score?.[index]?.[voice])
}

export function playScore(output:Partial<PerformanceOutput>,band:BandPlayer,state:LiveState,g:Groove,time:number,length:number,guide?:boolean){
  const section=state.sectionIndex,name=state.sections[section]?.name??''
  const theme=themes.get(g.description)
  if(!theme)return
  const edits=g.score?.[section]
  const root=band.chordsFor(state,0)[0]?.[0]?.root??theme.root
  const shift=g.description.startsWith('Hymn / ')?band.settings.transpose+band.liveShift:(root-theme.root+18)%12-6
  const lead=volume(edits?.melody)
  if(lead && (guide??band.settings.keys.on) && !band.isMuted('keys')){
    for(const [i,note] of theme.line(name,state.barInSection).entries()){
      const change=edits?.melody?.notes?.[state.barInSection+'-'+i]??0
      if(change===99)continue
      const offset=note.at-(state.beat-1)
      if(offset<0||offset>=1)continue
      output.playKeys?.({voice:'piano',hymnLead:g.description.startsWith('Hymn / '),midi:note.midi+change+shift+(edits?.melody?.pitch??0),
        velocity:Math.min(1,lead*(note.at===0?.96:note.beats<1?.74:.85)),duration:note.beats*length},time+offset*length)
    }
  }
  const chord=band.chordNow(state)
  if(!chord)return
  if(g.description.startsWith('Hymn / ')){
    const march=g.timeSignature==='2/4',meter=Number(g.timeSignature[0])
    // Keep harmony below the sung line. Shift each chord tone into a compact register.
    const tones=chord.intervals.slice(0,3).map(i=>52+(chord.root+i+8)%12).sort((a,b)=>a-b)
    const beat=state.beat,bar=state.barInSection
    const lift=name.startsWith('Chorus')||section===state.sections.length-2||name===(march?'Verse 4':'Verse 3'),closing=name==='Amen'||name==='Outro',intro=name==='Intro'
    const drive=.78+state.intensity*.075
    const on=(voice:'keys'|'bass'|'organ')=>band.settings[voice].on&&!band.isMuted(voice)
    const changes=band.chordsFor(state)[bar-1]??[]
    const newChord=beat===1||changes.length===meter&&changes[beat-1]?.symbol!==changes[beat-2]?.symbol
    let hold=1
    while(beat+hold<=meter && (changes.length!==meter||changes[beat-1+hold]?.symbol===chord.symbol))hold++
    if(on('keys')){
      const notes=newChord?tones:beat===2?[tones[1],tones[2]]:[tones[bar%3]]
      if(newChord||(!closing&&!(bar%4===0&&beat===3)))notes.forEach((midi,i)=>{
        const sound=band.settings.keys.sound
        output.playKeys?.({voice:sound==='follow'?'piano':sound,midi,velocity:(beat===1?.52:.34)*drive,
          duration:length*(newChord?Math.min(hold,1.65):.78)},time+.012*i)
      })
    }
    if(on('bass')&&(newChord||(beat===3&&bar%2===1&&!closing))){
      const pitch=newChord?chord.bass:(chord.root+7)%12
      output.playBass?.({tone:'finger',midi:31+(pitch+5)%12,velocity:(beat===1?.68:.46)*drive,
        duration:length*(newChord?Math.min(hold-.08,bar%2?1.91:3.83):.83)},time)
    }
    if(newChord&&on('organ'))tones.slice(lift?0:1).forEach(midi=>output.playOrgan?.({midi,drawbars:band.settings.organ.drawbars,
      velocity:lift?.42:.24,swell:bar%4===3?'rise':undefined,duration:length*hold},time+.014))
    if(!band.settings.production)return
    if(newChord&&!intro)for(const midi of tones.slice(0,2)){
      output.playKeys?.({voice:'strings',sectionStrings:true,midi:midi+12,velocity:lift?.44:.19,
        duration:length*(hold-.1),swell:bar%4===3},time+.027)
    }
    if(!closing||beat===1)output.playAccent?.({voice:'guitar',midi:tones[[0,2,1,2][beat-1]]+12,
      velocity:beat===1?.36:.28,duration:1.12,at:beat===1?.02:.5},time,length)
    if(lift&&bar%4===0&&beat===1)tones.forEach((midi,i)=>output.playAccent?.({
      voice:'brass',midi:midi+12,velocity:.46,at:.02*i,duration:1.75},time,length))
    return
  }
  for(const voice of voices){
        if(voice==='brass'||voice==='guitar'){
      if(!band.settings.production)continue
    }else if(!band.settings[voice].on||band.isMuted(voice))continue
    const edit=edits?.[voice],level=volume(edit)
    if(!level)continue
    const line=phrase(g,section,name,voice)
    for(let half=0;half<2;half++){
      const pos=(state.beat-1)*2+half
      const step=line[pos]
      if(!step||step==='.')continue
      const next=line.slice(pos+1).search(/[^.]/)
      const beats=(next<0?line.length-pos:next+1)/2
      const rootNote=voice==='bass'?36+chord.bass-(chord.bass>7?12:0):48+chord.root+(voice==='guitar'||voice==='brass'?12:0)
      const intervals=step==='C'?chord.intervals.slice(0,3):[step==='8'?12:step==='5'?chord.intervals[2]??7:step==='3'?chord.intervals[1]??4:0]
      const gain={keys:.34,bass:.52,organ:.21,guitar:.33,brass:.32}[voice]
      const velocity=Math.min(1,gain*level*(.74+.08*state.intensity)*(half?.82:1)*(name==='Intro'?.6:1))
      intervals.forEach((interval,j)=>{
        const midi=rootNote+interval+(edit?.pitch??0)
        const at=time+half*.5*length+j*.009
        const duration=length*beats
        if(voice==='keys'){
          const sound=band.settings.keys.sound
          const keyboard=sound==='follow'?'epiano':sound
          output.playKeys?.({voice:keyboard,midi,velocity,duration:duration*.93},at)
        }else if(voice==='bass'){
          const style=band.settings.bass.style
          output.playBass?.({tone:style==='slap'?style:'finger',midi,velocity,duration:duration*.89},at)
        }else if(voice==='organ')output.playOrgan?.({midi,velocity,duration,drawbars:band.settings.organ.drawbars},at)
        else output.playAccent?.({voice,midi,at:0,velocity,duration:Math.min(voice==='guitar'?.48:.85,beats*.86)},at,length)
      })
    }
  }
}
