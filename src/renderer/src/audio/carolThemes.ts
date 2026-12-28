import {silentNightLine} from './silentNight'

// Scale degrees in the home key. 8 is the octave, 0 the lower seventh.
// Durations are quarter-note beats. Each string between bars starts a new measure.
const joy = '8:1.5 7:.5 6:.75 5:.25 4|3:1.5 2:.5 1:2|5:2 6:1.5 6:.5|7:1.5 7:.5 8:2|8 8:.5 7:.5 6:.5 5:.5 5|4:.5 3:.5 8 8:.5 7:.5 6:.5 5:.5|5 4:.5 3:.5 3 3|3 3:.5 3:.5 3 4:.5 5:.5|4:.5 3:.5 2 2 2|2 3:.5 4:.5 3:.5 2:.5 3|1:4|6:3 5|4:2 3:2|4:2 3:2|2:4|1:4'
const manger = '5 5:1.5 4:.5|3:2 3|2 1 1|0 -1 -2|-2 -2:1.5 -1:.5|-2:2 -2|2 0 -1|-2 1 3|5 5:1.5 4:.5|3:2 3|2 1 1|0 -1 -2|-2 4:1.5 3:.5|2 3 2|1 2 -1:.5 0:.5|1:3'
const noelLine = '3:.5 2:.5 1:1.5 2:.5|3 4 5|6:2 7:.5 8:.5|7:.5 6:.5 5:2|6:2 7:.5 8:.5|7:.5 6:.5 5 6|7 8 5:.5 4:.5|3:3'
const noelChorus = '3:.5 2:.5 1:1.5 2:.5|3 4 5|8:2 7|6:2 6|5 5 8:.5 7:.5|6:.5 5:.5 6 7|8:1.5 5:.5 4|3:3'
const faithful = '1 1:2 -2|1:3 2|-2:4|3 2 3 4|3:2 2 1|1:2 0 -1|0 1 2 3|0:2 -1:2|-2:3 -2|8:2 7 6|7:2 6:2|5:2 6 3|2:2 0:2|-1:2 -2:2|5 3 2 1|2:4'
const adore = '1 1 0 1|2:2 1 -2|3 3 2 3|4:2 3 2|3 4 3 2|1:2 0:2|1:2 4:2|3:2 2 1|1:4|1:4'
const maryCall = '1:.5 2:.5 3:.5 4:.5 5:2|1:.5 5:.5 4:.5 3:.5 2:2|0:.5 1:.5 2:.5 3:.5 4:2|3 2:3'
const mary = maryCall+'|1:.5 2:.5 3:.5 4:.5 5:2|1:.5 5:.5 4:.5 3:.5 2:2|0:.5 1:.5 2:.5 3:.5 4:2|6 5:3|5:.5 8:.5 8 8:2|10 9 8 7|4:.5 5:.5 5 7:2|8:2 8:2|4:.5 5:.5 6 5 4|3 4 5 3|4:.5 5:.5 5 6 5|5:4'
const bridge = '5 8 8:2|8 8 9:2|9 9 9 10|9 8 7 8|7 8 8 8|8 9 10 9|9 10 11 10|10:2 9:2'

// NEW BRITAIN, William Walker, The Southern Harmony (1835), no. 8.
// G major. The pickup lands on beat three before each 16-bar stanza.
const grace='1:2 3:.5 1:.5|3:2 2|1:2 -1| -2:2 -2|1:2 3:.5 1:.5|3:2 2|5:3|5:2 3|5:2 3:.5 5:.5|3:2 1| -2:2 -1|1:2 -1| -2:2 -2|1:2 3:.5 1:.5|3:2 2|1:2 -2'.replaceAll('| ','|')
type Line = typeof silentNightLine
function score(root:number, verse:string, parts:Record<string,string>, minor=false){
  const steps=minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11]
  const phrases=new Map(Object.entries({Verse:verse,...parts}).map(([name,text])=>[name,text.split('|').map(bar=>{
    let at=0
    return bar.split(' ').map(token=>{
      const [degree,beats=1]=token.split(':').map(Number)
      const index=degree-1
      const midi=root+12*Math.floor(index/7)+steps[(index+7)%7]
      const note={midi,at,beats}
      at+=beats
      return note
    })
  })]))
  const line:Line=(section,bar)=>phrases.get(/verse/i.test(section)?'Verse':section)?.[bar-1]??[]
  return {root:root%12,line}
}
const graceTune=score(67,grace,{Amen:'1:3|1:3'})
// John Goss, LAUDA ANIMA (1869), public-domain soprano in D, 2/4.
const lauda=[ [69,69],[69,69],[74,73],[71],[69],[67,66],[71,69],[66,67],[64],
  [66,66],[66,66],[71,69],[69,68],[69,71],[73,74],[66,68],[69],
  [74,73,73],[71,69],[74,73],[71,69],[71,69],[67,64],[62,61],[62] ]
export const themes=new Map<string,{root:number,line:Line}>([
  ['Hymn / lauda-anima',{root:2,line:(name,bar)=>{
    const notes=name==='Intro'?[[69,69],[69,69]][bar-1]:name==='Amen'?[[67],[66]][bar-1]:lauda[bar-1]
    if(!notes)return []
    const dotted=name.startsWith('Verse')&&(bar===11||bar===15)
    const lengths=notes.length===1?[2]:notes.length===3?[1,.5,.5]:dotted?[1.5,.5]:[1,1]
    return notes.map((midi,i)=>({midi,beats:lengths[i],at:lengths.slice(0,i).reduce((s,n)=>s+n,0)}))
  }}],
  ['Hymn / amazing-grace',{root:7,line:(section,bar)=>{
    if(section==='Intro')return bar===2?[{at:2,midi:62,beats:.96}]:[]
    const notes=graceTune.line(section,bar)
    return section==='Verse 3'&&bar===16?[{at:0,midi:67,beats:2.95}]:notes
  }}],
  ['Christmas / silent-night',{root:7,line:silentNightLine}],
  ['Christmas / mary-did-you-know',score(64,mary,{Intro:maryCall,Bridge:bridge,Outro:'5 4 3 1|0:2 1:2|3 2 1:2|1:4'},true)],
  ['Christmas / joy-to-the-world',score(62,joy,{Intro:joy,Lift:joy,Finale:'6:1.5 5:.5 4 3|4:2 3:2|2:4|1:4'})],
  ['Christmas / away-in-a-manger',score(67,manger,{Intro:manger,Outro:'1 2 -1:.5 0:.5|1:3'})],
  ['Christmas / o-come-all-ye-faithful',score(67,faithful,{Intro:faithful,Adoration:adore,Outro:'3:2 2 1|1:4'})],
  ['Christmas / the-first-noel',score(62,noelLine+'|'+noelLine,{Intro:noelLine,Refrain:noelChorus,Outro:'5 5 8:.5 7:.5|6:.5 5:.5 6 7|8:1.5 5:.5 4|3:3'})]
])

