import {parseSteps,stepsPerBar,type Groove,type Track,type Pattern} from '@shared/groove'
import type {InstrumentId} from '@shared/kit'

// Two-bar phrases. Each group is one quarter note, each character a sixteenth.
// The first bar also supplies the opening, without a generic snare roll.
type Rows = Partial<Record<InstrumentId,string>>
const scores:Record<string,Rows>={
  'Silent Night': {kick:'5... .... .... 4... .... ....',hatPedal:'.... 2... .... .... 2... 2...',ride:'3... .... .... .... .... ....'},
  'Away in a Manger': {kick:'6... .... .... 5... .... ..3.',rim:'.... .... 4... .... .... 4...',shaker:'4.2. 3.2. 3... 4.2. 3... 3.2.'},
  'The First Noel': {kick:'6... .... ..4. 6... .... ....',ride:'5... 3... 4.2. 5... 3... 4...',tomMid:'.... .... .... .... ..3. ....',tomFloor:'.... .... .... .... .... 5...'},
  'Mary, Did You Know?': {kick:'7... .... ..5. .... 7... ...4 .... ..4.',rim:'.... .... 6... .... .... .... 6... ....',hatClosed:'4... ..3. 4... ..3. 4... ..3. 4.2. ..3.'},
  'Joy to the World': {kick:'8... ..5. 7... .... 8... .... 7.5. ....',snare:'.... 7... .... 7... .... 7... ...3 7...',ride:'6.3. 5.3. 6.3. 5.3. 6.3. 5.3. 6.3. 5...',tambourine:'.... 5... .... 5... .... 5... .... 5.3.'},
  'O Come, All Ye Faithful': {kick:'8... .... 6... .... 8... .... 6... ..4.',snare:'.... 6..3 .... 6... .... 6... ..34 6...',hatPedal:'.... 5... .... 5... .... 5... .... 5...',tomFloor:'5... .... .... .... 5... .... .... ....'},
  'Hark! The Herald Angels Sing': {kick:'7... .... 6.4. .... 7... ..5. 6... ....',hatClosed:'6... 4.3. 5... 4.3. 6... 4.3. 5... 4.3.',snare:'.... 6... .... 6..3 .... 6... .... 6.34'},
  'Jingle Bells': {kick:'8... ..5. 7... ....',rim:'.... 7... .... 7...',tambourine:'6.5. 6.5. 6.5. 6.55',splash:'.... .... .... ..3.'},
  'We Wish You a Merry Christmas': {kick:'8... .... .... 7... .... ..4.',snare:'.... 6... .... .... 6... ....',tambourine:'.... ..5. 6.4. .... ..5. 6...',hatOpen:'.... .... .... .... .... ..4.'},
  'Praise, My Soul, the King of Heaven': {kick:'7... .... 6... ..3.',snare:'.... 5... .... 5..2',hatClosed:'5.2. 4.2. 5.2. 4.3.'},
  'Amazing Grace': {kick:'6... .... .... 6... .... ....',rim:'.... 4... .... .... 4... ....',ride:'5... 3... 3... 5... 3... ..3.'},
  'Blessed Assurance': {kick:'7... .... ..4. 7... .... ....',hatClosed:'5..3 4..3 4..3 5..3 4..3 4..3',rim:'.... 5... 4... .... 5... 4.3.'},
  'Holy, Holy, Holy': {kick:'6... .... .... .... 6... .... 4... ....',ride:'4... .... 4... .... 4... .... 4... ....',tomFloor:'.... .... 4... .... .... .... .... 4...'},
  'What a Friend We Have in Jesus': {kick:'7... .... 5... ..4. 7... ..4. 5... ....',rim:'.... 5... .... 5... .... 5... .... 5...',shaker:'5.3. 4.3. 5.3. 4... 5.3. 4.3. 5.3. 4.3.'}
}

export function scoreDrums(g:Groove,title:string):Groove {
  const rows=scores[title]
  if(!rows)return g
  const width=stepsPerBar(g)
  const tracks:Track[]=Object.entries(rows).map(([id,text])=>{
    const steps=parseSteps(text)
    if(steps.length!==2*width)throw Error('Incorrect drum meter for '+title)
    return {instrument:id as InstrumentId,steps,minIntensity:1,maxIntensity:5}
  })
  const mainA:Pattern={bars:2,tracks}
  const mainB:Pattern={bars:2,tracks:tracks.map(t=>({...t,steps:t.steps.map((v,i)=>
    t.instrument==='kick' && i===2*width-2 ? .65 : Math.min(1,v*1.14))}))}
  mainB.tracks.push({instrument:'tomHigh',minIntensity:1,maxIntensity:5,
    steps:Array.from({length:2*width},(_,i)=>i===2*width-3?.5:0)})
  const intro={bars:1,tracks:tracks.map(t=>({...t,steps:t.steps.slice(0,width).map(v=>v*.82)}))}
  return {...g,parts:{...g.parts,mainA,mainB,intro}}
}

/** Shape a two-bar kit part around the opening rhythm and the written pulse. */
export function hymnDrums(g:Groove,meter:number,opening:{at:number,midi:number}[][],bpm:number,title:string){
  const spb=g.stepsPerBeat
  const length=2*meter*spb
  const tracks:Track[]=[]
  function add(instrument:InstrumentId,velocity:(beat:number,step:number)=>number){
    tracks.push({instrument,minIntensity:1,maxIntensity:5,steps:Array.from({length},(_,i)=>velocity(Math.floor(i/spb),i%spb))})
  }
  const lively=bpm>=96
  add('kick',(b,s)=>s?0:b%meter===0?.69:meter===4&&b%4===2?.43:0)
  add(lively?'snare':'rim',(b,s)=>s?0:b%meter===meter-1?.45:meter===4&&b%4===1?.41:0)
  add(lively?'shaker':'ride',(b,s)=>s===0?(b%meter===0?.45:.25):0)
  // Light offbeats answer the vocal attacks, leaving space under long notes.
  for(let b=0;b<2*meter;b++){
    const phrase=opening[Math.floor(b/meter)]
    const step=spb===3?2:spb/2
    if(phrase.some(n=>Math.floor(n.at)===b%meter))tracks[2].steps[b*spb+step]=.22
  }
  add('hatClosed',(b,s)=>s===0&&opening[Math.floor(b/meter)].some(n=>n.at===b%meter&&n.midi>=69)?.24:0)
  // Cadence accents for the longer compound phrases and the final lift.
  if(title==='The Old Rugged Cross')add('tomFloor',(b,s)=>b===3&&s===2?.32:0)
  if(title==='Under His Wings')add('shaker',(b,s)=>s===1&&b%2===0?.25:0)
  if(title==='Whiter Than Snow')add('tomHigh',(b,s)=>b===5&&s===2?.28:0)
  g.parts.mainA={bars:2,tracks}
  g.parts.mainB={bars:2,tracks:tracks.map(t=>({...t,steps:t.steps.map(x=>x*1.14)}))}
  g.parts.intro={bars:1,tracks:tracks.slice(0,1).map(t=>({...t,steps:t.steps.slice(0,length/2)}))}
}
