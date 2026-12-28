import {forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react'
import {usePerformance} from '../audio/PerformanceContext'
import {level,type Mix} from '../audio/sessionMix'
import {original,preset,mixdown,type Layers} from './hybrid'
import {rate,stemWav} from './chordAnalysis'
import {BandIcon,type BandIconName} from '../band/BandIcon'
import {Choices} from '../band/parts'
import {Icon} from '../components/Icon'

const ICONS:Record<string,BandIconName>={drums:'kick',bass:'finger',other:'piano',vocals:'mic',keys:'piano',organ:'organ',guitar:'guitar',brass:'brass',
  talking:'talking',dundun:'dundun',bata:'bata',agogo:'agogo',ogene:'ogene',congas:'congas',bongos:'bongos',shekere:'shekere',djembe:'djembe'}
const SCENES=[['recording','My recording'],['hybrid','Full band'],['pianist','Leave room for my pianist'],['rhythm','Rhythm only']].map(([id,name])=>({id,name,description:name}))
const clock=(t:number)=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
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
  return <section className="mus-panel stem-desk" aria-label="Recording mixer">
    <div className="stem-top">
      <button className="bb-play" aria-label={playing?'Pause':'Play the recording'} disabled={blocked} onClick={()=>playing?pause():void play(position)}><Icon name={playing?'pause':'play'} size={24}/></button>
      <div><strong>{title}</strong>
        <input type="range" aria-label="Recording position" aria-valuetext={clock(position)} min={0} max={duration} step=".01" value={position} style={{'--p':`${position/duration*100}%`} as React.CSSProperties} onChange={e=>{
          const at=Number(e.target.value);pause();setPosition(at)
        }}/></div>
      <output>{clock(position)} / {clock(duration)}</output>
      <button className="mus-toggle" role="switch" aria-checked={loop} onClick={()=>{
        current.current?.channels.forEach(({source})=>{source.loop=!loop})
        setLoop(!loop)
      }}><Icon name="repeat" size={16}/>Repeat</button>
    </div>
    {hybrid&&<Choices label="Who is heard" items={SCENES} value={scene} onPick={recall}/>}
    {[true,false].map(recorded=>{
      const group=ids.filter(id=>(id in original)===recorded)
      if(!group.length)return null
      return <div key={String(recorded)}>{hybrid&&<h3>{recorded?'From your recording':'New players'}</h3>}
      <div className="stem-rows">{group.map(id=>{
      const name=labels[id].split(' · ').pop()!,row=mix[id]??{gain:1,mute:false,solo:false}
      const change=(patch:Partial<typeof row>)=>{setScene('custom');setMix(prev=>({...prev,[id]:{...row,...patch}}))}
      return <div key={id} data-silent={!level(mix,id)}>
        <button className="stem-who" aria-label={(row.mute?'Turn on ':'Mute ')+name} aria-pressed={!row.mute} onClick={()=>change({mute:!row.mute})}><BandIcon name={ICONS[id]??'piano'} size={26}/>{name}</button>
        <input type="range" aria-label={name+' level'} min="0" max="1.5" step=".01" value={row.gain} style={{'--p':`${row.gain/1.5*100}%`} as React.CSSProperties} onChange={e=>change({gain:Number(e.target.value)})}/>
        <button aria-label={'Hear only '+name} title={'Hear only '+name} aria-pressed={row.solo} onClick={()=>change({solo:!row.solo})}><BandIcon name="headphones" size={18}/></button>
        <button aria-label={'Save '+name+' as WAV'} title={'Save '+name+' as WAV'} onClick={()=>download(id)}><BandIcon name="save" size={18}/></button>
      </div>
    })}</div></div>})}
    <div className="bb-line"><button className="mus-toggle" onClick={()=>download('mix')}><BandIcon name="save" size={18}/>Save this mix</button>
      <button className="mus-toggle" onClick={()=>recall(hybrid?'hybrid':'recording')}><Icon name="repeat" size={16}/>Reset levels</button></div>
    {error&&<p role="alert">{error}</p>}
  </section>
})
