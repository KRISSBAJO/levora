import {forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react'
import {usePerformance} from '../audio/PerformanceContext'
import {level,type Mix} from '../audio/sessionMix'
import {original,preset,mixdown,type Layers} from './hybrid'
import {rate,stemWav} from './chordAnalysis'

export type StemControl={pause():void;play(at:number):void}
type Props={tracks:Layers;labels?:Record<string,string>;hybrid?:boolean;title:string;blocked:boolean;stopBand():void}
type Channel={source:AudioBufferSourceNode;gain:GainNode}
export function startStems(ctx:AudioContext,output:AudioNode,tracks:Layers,mix:Mix,at:number,loop=false){
  const channels=new Map<string,Channel>()
  const close=()=>{
    for(const {source,gain} of channels.values()){
      source.onended=null
      source.stop()
      source.disconnect()
      gain.disconnect()
    }
    channels.clear()
  }
  try{
    for(const id of Object.keys(tracks)){
      const buffer=ctx.createBuffer(1,tracks[id].length,rate)
      buffer.getChannelData(0).set(tracks[id])
      const source=ctx.createBufferSource(),gain=ctx.createGain()
      source.buffer=buffer
      source.loop=loop
      const pan:Record<string,number>={keys:.32,organ:-.26,guitar:-.42,brass:.24,agogo:-.46,shekere:.54,talking:.25,congas:-.27}
      gain.gain.value=level(mix,id)
      source.connect(gain)
      if(pan[id]){
        const seat=ctx.createStereoPanner()
        seat.pan.value=pan[id]
        gain.connect(seat).connect(output)
      }else gain.connect(output)
      channels.set(id,{source,gain})
    }
    const when=ctx.currentTime+.025
    for(const {source} of channels.values())source.start(when,at)
    return {channels,close,position:()=>{const elapsed=at+Math.max(0,ctx.currentTime-when);return channels.get("drums")?.source.loop?elapsed%(tracks.drums.length/rate):elapsed}}
  }catch(error){close();throw error}
}

export const StemDesk=forwardRef<StemControl,Props>(function StemDesk({tracks,title,blocked,stopBand,labels=original,hybrid=false},ref){
  const perf=usePerformance()
  const ids=Object.keys(tracks)
  const [mix,setMix]=useState<Mix>(()=>hybrid?preset(ids,'hybrid'):{})
  const [loop,setLoop]=useState(hybrid)
  const [scene,setScene]=useState(hybrid?'hybrid':'recording')
  function recall(mode:string){setScene(mode);setMix(preset(ids,mode))}
  const [playing,setPlaying]=useState(false)
  const [position,setPosition]=useState(0)
  const [error,setError]=useState('')
  const current=useRef<ReturnType<typeof startStems>|undefined>(undefined)
  const release=useRef<(()=>void)|undefined>(undefined)
  const token=useRef(0)
  const duration=tracks.drums.length/rate
  const mixRef=useRef(mix)
  function clear(){
    token.current++
    current.current?.close()
    release.current?.()
    release.current=undefined
    current.current=undefined
  }
  function pause(){
    if(current.current)setPosition(current.current.position())
    clear()
    setPlaying(false)
  }
  async function play(at:number){
    if(!perf||blocked)return
    clear()
    stopBand()
    const seq=token.current
    setError('')
    try{
      const output=await perf.engine.stemOutput(()=>pause())
      if(seq!==token.current){output.release();return}
      release.current=output.release
      const run=startStems(output.ctx,output.output,tracks,mixRef.current,at>=duration?0:at,loop)
      current.current=run
      run.channels.get('drums')!.source.onended=()=>{
        if(seq===token.current){clear();setPosition(0);setPlaying(false)}
      }
      setPlaying(true)
    }catch(e){if(seq===token.current){pause();setError(String(e))}}
  }
  useImperativeHandle(ref,()=>({play,pause}))
  useEffect(()=>()=>clear(),[])
  useEffect(()=>{if(blocked)pause()},[blocked])
  useEffect(()=>{
    if(!playing)return
    const timer=setInterval(()=>{if(current.current)setPosition(current.current.position())},150)
    return ()=>clearInterval(timer)
  },[playing])
  useEffect(()=>{
    mixRef.current=mix
    current.current?.channels.forEach(({gain},id)=>gain.gain.setTargetAtTime(level(mix,id),gain.context.currentTime,.01))
  },[mix])
  function download(id:string){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(stemWav(id==='mix'?mixdown(tracks,mix):tracks[id]))
    a.download=title+'-'+id+'.wav'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }
  return <section className="stem-desk" aria-label="Recording mixer">
    <h3>{hybrid?'Performance mixer':'Recording mixer'} · {title}</h3>
    {hybrid&&<div className="hy-scenes">
      {[['recording','Source stems'],['hybrid','Full band'],['pianist','Live pianist'],['rhythm','Rhythm only']].map(([id,name])=>
        <button key={id} aria-pressed={scene===id} onClick={()=>recall(id)}>{name}</button>)}
      <button onClick={()=>download('mix')}>Export mix WAV</button>
    </div>}
    <div className="arr-band">
      <button className="tool lit" disabled={blocked} onClick={()=>playing?pause():void play(position)}>{playing?'Pause stems':hybrid?'Play performance':'Play stems'}</button>
      <button className="tool" onClick={()=>{pause();setPosition(0)}}>Stop</button>
      <input type="range" aria-label="Recording position" min={0} max={duration} step=".01" value={position} onChange={e=>{
        const at=Number(e.target.value);pause();setPosition(at)
      }}/>
      <output>{position.toFixed(1)} / {duration.toFixed(1)} s</output>
      <button className="tool" aria-pressed={loop} onClick={()=>{
        current.current?.channels.forEach(({source})=>{source.loop=!loop})
        setLoop(!loop)
      }}>Repeat {loop?'on':'off'}</button>
      <button className="tool" onClick={()=>recall(hybrid?'hybrid':'recording')}>Reset mix</button>
    </div>
    {[true,false].map(recorded=>{
      const group=ids.filter(id=>(id in original)===recorded)
      if(!group.length)return null
      return <div key={String(recorded)}>{hybrid&&<small>{recorded?'01 / Separated recording':'02 / Generated from chords'}</small>}
      <div className="desk-grid">{group.map(id=>{
      const name=labels[id],row=mix[id]??{gain:1,mute:false,solo:false}
      const change=(patch:Partial<typeof row>)=>{setScene('custom');setMix(prev=>({...prev,[id]:{...row,...patch}}))}
      return <div key={id} data-silent={!level(mix,id)}>
        <strong>{name}</strong><output>{Math.round(row.gain*100)}%</output>
        <button aria-label={'Mute '+name} aria-pressed={row.mute} onClick={()=>change({mute:!row.mute})}>M</button>
        <button aria-label={'Solo '+name} aria-pressed={row.solo} onClick={()=>change({solo:!row.solo})}>S</button>
        <input type="range" aria-label={name+' stem level'} min="0" max="1.5" step=".01" value={row.gain} onChange={e=>change({gain:Number(e.target.value)})}/>
        <button className="stem-save" onClick={()=>download(id)}>Save {name.toLowerCase()} WAV</button>
      </div>
    })}</div></div>})}
    {error&&<p role="alert">{error}</p>}
    {hybrid?<p>Full band keeps the recorded drums and bass. Live pianist removes generated keys. Source stems includes the vocal channel. Mix export is one mono pass with current levels, solos and mutes. Individual WAVs are dry.</p>:<p>M mutes a track. S isolates it. WAV downloads keep the original stem level. Apply the chart below to rebuild piano, organ and percussion as separate live parts.</p>}
  </section>
})

