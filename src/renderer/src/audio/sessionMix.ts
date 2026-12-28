import {HAND_DRUMS} from '@shared/band/settings'
import type {Chord} from '@shared/band/harmony'
import {midiToHz} from './bassVoice'
export const leads=[['trumpet','Trumpet'],['trombone','Trombone'],['alto','Alto sax'],['tenor','Tenor sax'],['soprano','Soprano sax'],['flute','Flute'],['bells','Bells']] as const
export const channels=[['kit','Drums'],['bass','Bass'],['melody','Melody'],['keys','Keys'],['organ','Organ'],['strings','Strings'],['signature','Signature sound'],['guitar','Guitar'],['brass','Brass'],...HAND_DRUMS.map(d=>[d.id,d.name])]
export type Desk='stage'|'studio'
export type Mix=Record<string,{gain:number;mute:boolean;solo:boolean}>
export function level(mix:Mix,id:string){
  const row=mix[id]
  return row?.mute||(!row?.solo&&Object.values(mix).some(x=>x.solo))?0:row?.gain??1
}
// Stage positions from the audience. Keep bass and the kit's own panorama intact.
const seats:Record<string,number>={
  trumpet:.31,trombone:-.25,alto:.18,tenor:-.12,soprano:.24,flute:-.17,strings:-.42,
  guitar:-.29,keys:.36,organ:-.24,brass:.23,talking:.32,dundun:-.34,
  bata:.45,agogo:-.54,congas:-.39,shekere:.58,bongos:.27,ogene:.42,djembe:-.2
}
function seat(input:GainNode,id:string,fader:GainNode){
  const ctx=input.context
  const pos=seats[id]
  if(pos===undefined){input.connect(fader);return}
  const pan=ctx.createStereoPanner()
  pan.pan.value=pos
  input.connect(pan).connect(fader)
  // Short, dark opposite-wall reflection. No feedback or extra delay on the dry path.
  // Both paths pass through the session fader, including during solo and panic.
  const delay=ctx.createDelay(.05),tone=ctx.createBiquadFilter()
  const reflected=ctx.createStereoPanner(),send=ctx.createGain()
  delay.delayTime.value=.012+Math.abs(pos)*.028
  tone.frequency.value=4300
  reflected.pan.value=pos>0?-.83:.83
  send.gain.value=id==='guitar'?.22:.13
  input.connect(delay).connect(tone).connect(reflected).connect(send).connect(fader)
}
export class SessionMix{
  private nodes=new Map<AudioNode,Map<string,GainNode>>()
  private faders=new Map<GainNode,string>()
  private mix:Mix={}
  // Keep cue automation separate from the operator's mute, solo and faders.
  private backing=new Map<GainNode,string>()
  private featured=false
  private balance(id:string){
    if(!this.featured)return 1
    if(id==='melody')return .48
    if(['keys','organ','strings','guitar','trumpet','trombone'].includes(id))return .7
    return id==='bass'?1:.87
  }
  feature(on:boolean,time:number){
    if(on===this.featured)return
    this.featured=on
    for(const [node,id] of this.backing){
      const at=Math.max(node.context.currentTime,time)
      node.gain.cancelScheduledValues(at)
      node.gain.setTargetAtTime(this.balance(id),at,on?.018:.09)
    }
  }
  /**
   * Two desks share these faders: the Live Stage and the Beat & Band workspace.
   * Each keeps its own settings for the session, and the one in focus is heard,
   * so leaving a page never brings a muted channel back.
   */
  readonly rows:Record<Desk,Mix>={stage:{},studio:{}}
  private applied:Record<Desk,Mix>={stage:{},studio:{}}
  private desk:Desk='stage'
  put(desk:Desk,mix:Mix){
    this.applied[desk]=mix
    if(desk===this.desk)this.set(mix)
  }
  focus(desk:Desk){
    this.desk=desk
    this.set(this.applied[desk])
  }
  clear(){this.nodes.clear();this.faders.clear();this.backing.clear();this.featured=false}
  set(mix:Mix){
    this.mix=mix
    for(const [node,id] of this.faders)
      node.gain.setTargetAtTime(level(mix,id),node.context.currentTime,.009)
  }
  input(id:string,dest:AudioNode){
    const inputs=this.nodes.get(dest)??new Map<string,GainNode>()
    this.nodes.set(dest,inputs)
    if(!inputs.has(id)){
      const gain=dest.context.createGain()
      gain.gain.value=level(this.mix,id)
      if(['alto','tenor','soprano','flute','bells'].includes(id))gain.connect(dest)
      else{
        const trim=dest.context.createGain()
        trim.gain.value=this.balance(id)
        this.backing.set(trim,id)
        gain.connect(trim).connect(dest)
      }
      this.faders.set(gain,id)
      const input=dest.context.createGain()
      // The guide piano sits in the center, distinct from the comping keys.
      if(id==='melody')input.gain.value=2.25
      seat(input,id,gain)
      inputs.set(id,input)
    }
    return inputs.get(id)!
  }
}
export type Accent={instrument?:typeof leads[number][0];voice:'guitar'|'brass';midi:number;at:number;duration:number;velocity:number}
export function accents(chord:Chord,beat:number,bar:number,intensity:number,soft:boolean,ending:boolean){
  const notes:Accent[]=[]
  const tones=chord.intervals.slice(0,3)
  if(!tones.length)return notes
  function add(voice:Accent['voice'],degree:number,at:number,duration:number,velocity:number){
    let midi=60+chord.root+tones[degree%tones.length]
    if(midi>76)midi-=12
    if(voice==='brass'&&midi>68)midi-=12
    notes.push({voice,midi,at,duration,velocity})
  }
  if(ending){
    if(beat===1)tones.forEach((_,i)=>add('guitar',i,.012*i,2,.7))
    return notes
  }
  // Interleaved highlife picking. Pairs are sixteenth positions and chord degrees.
  if(!soft && intensity>=3 && beat<=4){
    const riffs=[
      [[0,2],[3,1],[6,0],[7,2],[10,1],[12,2],[14,0]],
      [[2,1],[4,0],[6,2],[9,1],[11,2],[14,0]],
      [[0,1],[2,2],[5,0],[7,1],[10,2],[11,1],[14,0]],
      [[2,2],[3,1],[6,0],[8,2],[10,1]]
    ]
    for(const [step,degree] of riffs[(bar-1)%4]){
      if(Math.floor(step/4)!==beat-1)continue
      const short=step%2===1
      add('guitar',degree,(step%4)/4+(short?.014:0),short?.22:.52,short?.62:.89)
      if(step%8===0)add('guitar',degree+1,.018,.32,.54)
    }
  }
  const pick=[0,2,1,2,1,0,2,1][((bar-1)%2)*4+beat-1]??0
  // A four-bar call and response with a breath before the turnaround.
  const phase=(bar-1)%4
  const accent=[.76,.62,.72,.68][(beat+phase-1)%4]
  if(soft && beat%2===1)add('guitar',pick,0,1.7,.63)
  if(!soft && intensity<3 && !(phase===3&&beat===4)){
    const push=phase===2 && beat===3
    add('guitar',pick,push?.26:.5+(beat%2?.012:0),push?.58:beat%2?.53:.32,accent)
  }
  if(!soft&&intensity<3&&beat===1&&bar%2===1)add('guitar',pick+1,.521,.34,.52)

  if(!soft&&intensity<3&&phase===3&&beat===4)add('guitar',0,.025,.62,.69)
  if(intensity>=4&&(bar%2===0||intensity===5)&&(beat===2||beat===4)){
    tones.forEach((_,i)=>add('brass',i,(beat===2?.5:0)+i*.01,beat===2?.36:.72,.68-i*.035))
  }
  return notes
}
export function playAccent(ctx:BaseAudioContext,dest:AudioNode,n:Accent,time:number,beatSeconds:number){
  const start=Math.max(ctx.currentTime,time+n.at*beatSeconds)
  const horn=n.voice==='brass'
  const duration=Math.max(.075,n.duration*beatSeconds)
  const end=start+duration+(horn?.09:.16)
  const src=ctx.createOscillator(),filter=ctx.createBiquadFilter(),gain=ctx.createGain(),pan=ctx.createStereoPanner()
  const freq=midiToHz(n.midi)
  const reed=n.instrument==='alto'||n.instrument==='tenor'||n.instrument==='soprano'
  if(reed||n.instrument==='flute'||n.instrument==='bells'){
    const harmonics=Float32Array.from(n.instrument==='bells'?[0,1,.14,.5,.04,.28,0,.12]:
      n.instrument==='flute'?[0,1,.15,.06,.02]:n.instrument==='tenor'?[0,1,.85,.48,.39,.21,.08]:
      n.instrument==='alto'?[0,1,.56,.65,.25,.32,.16,.12]:[0,1,.38,.62,.15,.19,.08,.06,.05])
    src.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length),harmonics))
    if(reed){
      const lfo=ctx.createOscillator(),depth=ctx.createGain()
      lfo.frequency.value=n.instrument==='tenor'?4.8:5.5
      depth.gain.setValueAtTime(0,start)
      depth.gain.linearRampToValueAtTime(16,start+.24)
      lfo.connect(depth).connect(src.detune)
      lfo.start(start);lfo.stop(end)
    }
  }else if(horn)src.type='sawtooth'
  else{
    // Unequal partials from the pick and pickup positions, darkening after the attack.
    const harmonics=Float32Array.from({length:19},(_,i)=>i?Math.sin(.19*Math.PI*i)*Math.sin(.29*Math.PI*i)/Math.pow(i,.92):0)
    src.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length),harmonics))
  }
  src.frequency.setValueAtTime(freq*(horn?.977:1.009),start)
  src.frequency.exponentialRampToValueAtTime(freq,start+.04)
  filter.frequency.setValueAtTime(horn?650:6700,start)
  filter.frequency.exponentialRampToValueAtTime(horn?2200:920,start+(horn?.06:duration*.68))
  pan.pan.value=horn?.27:-.32
  const peak=n.velocity*(reed?.145:horn?.068:.195)
  gain.gain.setValueAtTime(0,start)
  gain.gain.linearRampToValueAtTime(peak,start+(horn?.035:.003))
  gain.gain.exponentialRampToValueAtTime(peak*(n.instrument==='bells'?.05:horn?.78:.34),start+duration)
  gain.gain.exponentialRampToValueAtTime(.0001,end)
  src.connect(filter).connect(gain).connect(pan).connect(dest)
  src.start(start);src.stop(end)
  return {src,gain,end,group:n.voice}
}
