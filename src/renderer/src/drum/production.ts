import {generate,sources} from './arranger'
import {DEFAULT_BAND,drumsFor,type BandSettings} from '@shared/band/settings'
import {transposeLine,pitchClass} from '@shared/band/harmony'
import {newSection} from '@shared/setlist'

export const styles=[
  ['Nigerian fast praise','nigerian-fast-praise','nigerian'],
  ['Yoruba jùjú','yoruba-juju-praise','highlife'],
  ['Igbo highlife','igbo-highlife-praise','highlife'],
  ['Atmospheric worship','atmospheric-worship','worship']
] as const
export const keys=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B']
export const form=[
  ['Intro',4,2],['Verse',8,3],['Chorus',8,4],['Verse',8,3],['Chorus',8,4],
  ['Percussion',4,3],['Build',4,4],['Celebration',8,5],['Outro',4,2]
] as const
export const length=form.reduce((sum,[,bars])=>sum+bars,0)
export function sections(line:string){
  const bars=line.split('|').map(x=>x.trim())
  let start=0
  return form.map(([name,n,intensity],i)=>{
    const chords=bars.slice(start,start+n).join(' | ')
    start+=n
    return {...newSection(name,n),chords,intensity,transition:i===form.length-1?'none' as const:'fill' as const}
  })
}
export function produce(index:number,key:string,seed:number){
  const [name,id,ensemble]=styles[index]
  const source=sources.find(s=>s.id==='builtin:'+id)!
  const worship=index===3
  const g=generate(source,seed,worship?2:3)
  // Reserve space for the other musicians and keep backbeats clear of random flams.
  for(const [part,pattern] of Object.entries(g.parts)){
    if(!pattern)continue
    for(const t of pattern.tracks){
      const scale=t.instrument==='snare'?.63:t.instrument==='kick'?.89:.82
      t.steps=t.steps.map((v,i)=>{
        if(!worship&&part.startsWith('main')&&t.instrument==='snare'){
          if(i%8===4)return .64
          if(i%4===1||i%4===3)return Math.min(.29,v*scale)
        }
        return v*scale
      })
    }
  }
  g.fullBand=true
  g.description='Levora full band · '+name
  g.name=name+' · '+key+' · Take '+seed
  const verse=['C G/B Am7 F','C Em7 F G7','C F Dm7 G','Am7 G F C'][seed%4]
  const hook=['F G Em7 Am7','C F G C','F C/E Dm7 G7'][(index+seed)%3]
  const line=['C F G C',verse,'F C/E Dm7 G7',hook,'F G C C',verse,'Am7 F Dm7 G7',hook,'F G C C',
    'C C C C','Dm7 Em7 F G7',hook,'F G C C','F G C C'].join(' ').split(' ').join(' | ')
  const band:BandSettings={...DEFAULT_BAND,production:true,arrangement:'everyone',vamp:transposeLine(line,pitchClass(key)!,key),
    bass:{on:true,style:worship?'finger':'african'},keys:{on:true,sound:'piano',padUnder:worship},
    organ:{...DEFAULT_BAND.organ,on:true,style:worship?'worship':'gospel'},
    percussion:{on:true,ensemble,drums:{...drumsFor(ensemble),congas:true}}}
  return {g,band}
}
