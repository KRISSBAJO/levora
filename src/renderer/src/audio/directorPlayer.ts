import type {PerformanceOutput} from './performance'
import type {BandPlayer} from './bandPlayer'
import type {Accent} from './sessionMix'
import type {DrumSound} from './synthKit'
import {beatsPerBar,type LiveState} from '../live/stageLogic'
import {isolated} from '../live/director'

export function replacesKit(s:LiveState){
  return !!s.director?.rhythm&&!s.activeEvent&&s.timeSignature==='4/4'&&!isolated(s.director.active?.cue)
}

export function playDirector(out:PerformanceOutput,band:BandPlayer,s:LiveState,time:number,len:number,kit=1,immediate=false){
  const d=s.director
  if(!d||s.transport!=='playing'||s.activeEvent==='break')return
  const hit=(sound:DrumSound,at=0,v=.8)=>{
    if(kit)out.trigger(sound,time+len*at,{velocity:Math.min(1,v*kit),bus:'drums'})
  }
  if(!immediate&&replacesKit(s)){
    const b=s.beat
    if(d.rhythm==='highlife'){
      hit('hatClosed',0,.43);hit('hatOpen',.5,.52)
      hit(b%2?'kick':'rim')
      if(b===2||b===3)hit('kick',.75,.62)
      if(b!==3)hit('cowbell',b===2?.25:.5,.42)
    }else{
      hit('shaker',0,.52);hit('shaker',.5,.38)
      if(b!==2)hit('kick')
      hit(b%2?'tomFloor':'snare',b%2?.75:0,.68)
      hit('cowbell',b%2?0:.5,.47)
      if(b===4)hit('tomMid',.75)
    }
  }
  if(!d.active)return
  const {cue,sax,step:i}=d.active
  const last=i===beatsPerBar(s.timeSignature)-1
  if(!i&&isolated(cue))out.stopAll(.009,time)
  if(cue==='drop')return
  if(cue==='drums'){
    hit(i%2?'snare':'kick')
    hit(i%2?'tomMid':'tomHigh',.5,.74)
    if(last||i%2)hit('tomFloor',.75)
    return
  }
  if(cue==='talking'){
    if(band.isMuted('percussion'))return
    out.playPerc?.({sound:'talking',velocity:.95,pitch:i%2?.8:.24,bend:i%2?-5:6},time)
    if(!last)out.playPerc?.({sound:'talking',velocity:.7,pitch:.49,bend:2},time+len*(i%2?.75:.5))
    return
  }
  if(cue==='fire'){hit(i?'tambourine':'crash',i?.5:0);return}
  if(cue==='hit'&&!last)return
  if(cue==='hit'||cue==='grand'){
    if(cue==='grand'&&i)return
    hit('kick');hit('crash')
  }
  const c=band.chordNow(s)
  if(!c)return
  const tones=c.intervals.slice(0,3)
  const tone=(j:number)=>c.root+(tones[j%3]??0)+12*Math.floor(j/3)
  const accent=(instrument:Accent['instrument'],midi:number,at:number,duration:number,velocity=.83)=>
    out.playAccent?.({voice:instrument?'brass':'guitar',instrument,midi,at,duration,velocity},time,len)
  switch(cue){
    case 'horns':case 'grand':case 'hit':{
      const at=!immediate&&cue==='horns'&&!last&&i%2===0?.5:0
      const dur=cue==='grand'?1.9:last?.82:.32
      accent('trombone',48+tone(i%2?2:0),at,dur,.71)
      accent('trumpet',60+tone(last?0:2-i%2),at+.012,dur)
      break
    }
    case 'sax':case 'flute':{
      const voice=cue==='flute'?'flute':sax
      const base=voice==='tenor'?48:voice==='alto'?60:72
      const root=base-(c.root>6?12:0)
      accent(voice,root+tone(last?0:[1,2,3,2][i%4]),0,last?.94:.52)
      if(!last&&i%2===0)accent(voice,root+tone(2),.63,.31,.68)
      break
    }
    case 'bells':if(i%2===0)accent('bells',60+tone(i?2:0),0,1.8);break
    case 'guitar':accent(undefined,60+tone(i%3),.25,.21);accent(undefined,60+tone(2),.75,.2);break
    case 'keys':if(!band.isMuted('keys'))tones.forEach(t=>out.playKeys?.({voice:'piano',midi:48+c.root+t+(i%2?12:0),duration:len*.88,velocity:.72},time));break
    case 'swell':if(!band.isMuted('organ'))tones.forEach(t=>out.playOrgan?.({midi:48+c.root+t,drawbars:band.settings.organ.drawbars,duration:len*.98,velocity:.42+.5*(i+1)/beatsPerBar(s.timeSignature),swell:'rise'},time));break
    case 'bass':if(!band.isMuted('bass'))for(const j of [0,1])out.playBass?.({tone:'finger',midi:36+tone(last?0:(i*2+j)%4),duration:.41*len,velocity:.8},time+j*.5*len)
  }
}
