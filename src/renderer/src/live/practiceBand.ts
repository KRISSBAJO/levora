import {produce} from '../drum/production'
import {pitchClass,transposeLine} from '@shared/band/harmony'
import {drumsFor,type Ensemble} from '@shared/band/settings'
import type {Song} from '@shared/setlist'

// Original practice charts only. Keep the four existing section slots for saved lyrics.
const profiles:{style:number;ensemble:Ensemble;tempos:number[]}[]=[
  {style:2,ensemble:'highlife',tempos:[124,130,128,136,122,132,120,126,118,128]},
  {style:1,ensemble:'nigerian',tempos:[116,120,126,112,118,122,128,114,120,124]},
  {style:2,ensemble:'afrobeat',tempos:[106,116,110,102,108,114,104,118,112,116]},
  {style:0,ensemble:'nigerian',tempos:[130,132,124,128,122,136,132,118,126,134]}
]
const calls=[
  'C C/E F G7','C Am7 Dm7 G7','C F C/G G','C Em7 F C/E',
  'C G/B Am7 Em7','C F G Am7','C C/E Dm7 G','C Em7 Am7 G',
  'C Dm7 Em7 F','C G/B F/A C/G'
]
const answers=['F G C C','Dm7 G7 C C','F C/E G7 C','Am7 Dm7 G7 C']
const lifts=['F G Em7 Am7','F C/E Dm7 G','Am7 F C/E G','Dm7 Em7 F G7']
const keys=['F','G','Eb','C','Bb','D','Ab','A','F','G']

export function practiceBand(song:Song,id:number,group:number){
  const slot=(id-1)%10
  const {style,ensemble,tempos}=profiles[group]
  const key=keys[(slot+group*3)%keys.length]
  const {g,band}=produce(style,key,53+id*17)
  const answer=answers[(slot+group)%4],lift=lifts[(slot+group*3)%4]
  const phrases=['C G7',[calls[slot],answer,calls[(slot+3+group)%10],lift].join(' '),lift+' '+answer,'F G7 C C']
  song.bpm=tempos[slot]
  song.key=key
  song.sections.forEach((s,i)=>{
    const bars=phrases[i].split(' ')
    s.chords=transposeLine(bars.join(' | '),pitchClass(key)!,key)
    s.bars=bars.length
    s.intensity=[2,3,5,2][i]
    s.transition=i===1?'fill':'none'
  })
  band.vamp=song.sections.map(s=>s.chords).join(' | ')
  band.percussion={on:true,ensemble,drums:{...drumsFor(ensemble),congas:true,agogo:group!==2}}
  g.id='builtin:'+song.id
  g.name='Original band demo · '+key+' · No song melody'
  g.bpm=song.bpm
  song.grooves[song.feel]=g.id
  return {g,band}
}
