import type {LiveState} from './stageLogic'

export const cues = {
  horns:'Horn response', sax:'Sax solo', fire:'Fire up', hit:'Band cut & hit',
  drums:'Drum solo', talking:'Talking drum solo', keys:'Keys only', drop:'Congregation',
  bass:'Bass run', swell:'Organ swell', flute:'Flute', bells:'Bells', guitar:'Guitar answer',
  highlife:'Highlife', woro:'Woro', original:'Original groove',
  up:'Key +1', down:'Key −1', home:'Original key', vamp:'Vamp last 2 bars', grand:'Grand ending'
}
export type Cue=keyof typeof cues
export type Sax='alto'|'tenor'|'soprano'
export type Timing='now'|'beat'|'bar'|'section'
export type Command={cue:Cue;when:Timing;sax:Sax}
export type Director={
  pending?:Command
  active?:{cue:Cue;sax:Sax;step:number}
  rhythm?:'highlife'|'woro'
  shift?:number
  vamp?:boolean
}
export const isolated=(cue?:Cue)=>cue==='drums'||cue==='talking'||cue==='keys'||cue==='drop'||cue==='hit'
export const tonal=(cue:Cue)=>['horns','sax','keys','bass','swell','flute','bells','guitar','up','down'].includes(cue)
function start(s:LiveState,cmd:Command):LiveState {
  const {cue,sax}=cmd
  const d:Director={...s.director,pending:undefined}
  switch(cue){
    case 'highlife':case 'woro':d.rhythm=cue;break
    case 'original':d.rhythm=undefined;break
    case 'up':case 'down':case 'home':
      d.shift=cue==='home'?0:Math.max(-6,Math.min(6,(d.shift??0)+(cue==='up'?1:-1)));break
    case 'vamp':d.vamp=!d.vamp;break
    case 'grand':return {...s,activeEvent:'ending',queuedEvent:null,director:{...d,active:{cue,sax,step:0}}}
    default:
      d.active={cue,sax,step:0}
      if(cue==='fire')return {...s,director:d,intensity:5,targetIntensity:5}
  }
  return {...s,director:d}
}
export function direct(s:LiveState,cmd:Command):LiveState {
  if(s.transport!=='playing'||s.activeEvent==='ending')return s
  if((cmd.cue==='highlife'||cmd.cue==='woro')&&s.timeSignature!=='4/4')return s
  if(cmd.cue==='grand')cmd={...cmd,when:cmd.when==='section'?'section':'bar'}
  if(cmd.when==='now'&&s.activeEvent!=='break')return start(s,cmd)
  return {...s,director:{...s.director,pending:cmd}}
}
export function advanceDirector(next:LiveState,beats:number):LiveState {
  if(!next.director||next.transport!=='playing')return next
  const {pending,active}=next.director
  const d={...next.director,active:active&&active.step+1<beats?{...active,step:active.step+1}:undefined}
  if(next.activeEvent==='ending'&&active?.cue!=='grand'&&pending?.cue!=='grand')
    return {...next,director:{shift:d.shift}}
  if(next.activeEvent==='break')return {...next,director:{...d,active:undefined}}
  const s={...next,director:d}
  if(!pending)return s
  if(pending.when==='section'&&next.barInSection!==1&&next.activeEvent!=='ending')return s
  if((pending.when==='bar'||pending.when==='section')&&next.beat!==1)return s
  return start(s,pending)
}
