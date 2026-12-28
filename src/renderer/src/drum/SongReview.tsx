import {StemDesk,type StemControl} from './StemDesk'
import {generated} from '../pages/AiStudio'
import {useEffect,useRef,useState} from 'react'
import {bridge} from '../bridge'
import {analyzeTracks,chart,rate,type Analysis} from './chordAnalysis'
import {parseChord} from '@shared/band/harmony'
import {extract} from './arranger'
import type {Groove} from '@shared/groove'
import {renderSound} from '../audio/synthKit'

import {arrangeTake,type Take} from './hybrid'
import {styles} from './production'
import {usePerformance} from '../audio/PerformanceContext'
import {VocalDraft} from './VocalDraft'
import {VideoLibrary} from '../display/VideoReference'
import {BandIcon} from '../band/BandIcon'
import {Choices,More} from '../band/parts'
import {Icon} from '../components/Icon'
import {styleArt} from '../groove/styleArt'

function demo(){
  const audio=new Float32Array(8*rate)
  const chords=[[60,64,67],[65,69,72],[67,71,74],[60,64,67]]
  for(let i=0;i<audio.length;i++){
    const notes=chords[Math.floor(i/(2*rate))]
    const time=(i/rate)%2
    for(const n of [...notes,notes[0]-24]){
      const x=2*Math.PI*440*2**((n-69)/12)*time
      audio[i]+=.095*(Math.sin(x)+.2*Math.sin(2*x))*Math.exp(-time*.65)
    }
  }
  for(let i=0;i<32;i++){
    const hit=renderSound(i%2?'hatClosed':i%4?'snare':'kick',rate,(_,length)=>{
      const a=new Float32Array(length);return {getChannelData:()=>a}
    }).getChannelData()
    for(let j=0;j<hit.length && i*rate/4+j<audio.length;j++)audio[i*rate/4+j]+=hit[j]*.48
  }
  return audio
}

type Props={active:boolean;live:boolean;stop():void;onApply(g:Groove,line:string,bpm:number):void}
export function SongAnalysis({active,live,stop,onApply}:Props){
  const perf=usePerformance()
  const [take,setTake]=useState<Take>()
  const [style,setStyle]=useState(0)
  const [bars,setBars]=useState(8)
  const [result,setResult]=useState<Analysis>()
  const [quick,setQuick]=useState(false)
  const [preview,setPreview]=useState('')
  const player=useRef<HTMLAudioElement>(null)
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview])
  useEffect(()=>{if(live||active)player.current?.pause()},[live,active])
  const [status,setStatus]=useState('')
  const [running,setRunning]=useState(false)
  const [start,setStart]=useState(0)
  const [title,setTitle]=useState('')
  const task=useRef<Worker|null>(null)
  const audio=useRef<StemControl>(null)
  const token=useRef(0)
  const cancel=()=>{token.current++;task.current?.terminate();task.current=null}
  useEffect(()=>()=>{cancel()},[])
  useEffect(()=>{if(live){cancel();setRunning(false)}},[live])
  async function run(file?:File,light=false){
    setPreview('')
    setQuick(light)
    audio.current?.pause();stop();cancel();setRunning(true);setTake(undefined);setResult(undefined);setStart(0);setStatus('Preparing audio…')
    const id=token.current
    const finish=(msg:string)=>{if(token.current===id){cancel();setStatus(msg);setRunning(false)}}
    try{
      let left:Float32Array,right:Float32Array
      if(file){
        if(file.size>120*1024*1024)throw Error('Choose a recording below 120 MB.')
        if(light&&file.size>24*1024*1024)throw Error('Choose an excerpt under 24 MB.')
        const buffer=await new OfflineAudioContext(2,1,rate).decodeAudioData(await file.arrayBuffer())
        if(buffer.duration>600||buffer.duration<2)throw Error('Choose 2 seconds to 10 minutes of music.')
        left=buffer.getChannelData(0).slice()
        if(light){
          if(id!==token.current)return
          const second=buffer.getChannelData(buffer.numberOfChannels>1?1:0)
          const bass=new Float32Array(left.length)
          for(let i=0;i<left.length;i++){
            left[i]=(left[i]+second[i])*.5
            bass[i]=(bass[i-1]||0)*.978+left[i]*.022
          }
          const estimate=analyzeTracks({other:left,drums:left,bass,vocals:new Float32Array(0)})
          setTitle(file.name.replace(/\.[^.]+$/,''))
          setResult(estimate)
          setPreview(URL.createObjectURL(file))
          finish('Done. Check the marked chords before you use them.')
          return
        }
        right=buffer.getChannelData(buffer.numberOfChannels>1?1:0).slice()
      }else{left=demo();right=left.slice()}
      if(token.current!==id)return
      setTitle(file?file.name.replace(/\.[^.]+$/,'').slice(0,50):'Practice mix')
      setStatus('Getting ready to split the song…')
      const asset=location.protocol==='file:'?bridge.analysisAsset:undefined
      const wasm=(await asset?.('ort-wasm-simd-threaded.wasm'))?.buffer
      const model=(await asset?.('htdemucs.onnx'))?.buffer
      if(token.current!==id)return
      const worker=new Worker(new URL('./separate.worker.ts',import.meta.url),{type:'module'})
      task.current=worker
      worker.onerror=e=>finish(e.message||'Unable to load the separation worker.')
      worker.onmessage=({data})=>{
        if(token.current!==id)return
        if(data.status)setStatus(data.status)
        if(data.error)finish(data.error)
        if(data.result){
          setResult(data.result)
          finish('Done. Each part now has its own level.')
        }
      }
      worker.postMessage({left,right,base:document.baseURI,wasm,model},[left.buffer,right.buffer,...(wasm&&model?[wasm,model]:[])])
    }catch(err){finish(String(err))}
  }
  const at=result?result.offset+start*240/result.bpm:0
  async function build(){
    if(!result||!perf||live||running)return
    audio.current?.pause()
    stop()
    const id=++token.current
    setRunning(true)
    setStatus('The new band is learning your song…')
    try{
      const bank=await perf.engine.studioSamples()
      if(token.current!==id)return
      const next=await arrangeTake(result,start,bars,style,bank)
      if(token.current!==id)return
      setTake(next)
      setStatus('Ready: '+next.bars+' bars with a new band. Press play.')
    }catch(e){if(token.current===id)setStatus(String(e))}
    finally{if(token.current===id)setRunning(false)}
  }
  function revert(){
    audio.current?.pause()
    setTake(undefined)
    setStatus('Back to your recording.')
  }
  function apply(all:boolean){
    if(!result)return
    const chords=all?result.chords:result.chords.slice(start,start+4)
    if(!chords.length||chords.some(c=>!parseChord(c.name))){setStatus('Fix the empty or wrong chords first.');return}
    let groove:Groove|null=null
    try{
      groove=extract(result.tracks.drums.slice(Math.floor(at*rate),Math.floor((at+4*240/result.bpm)*rate)),rate,Math.round(result.bpm),true)
      groove.name=title
    }catch{setStatus('Not enough drums here. Tap a different starting bar.');return}
    audio.current?.pause()
    onApply(groove,chords.map(c=>c.name).join(' | '),Math.round(result.bpm))
    setStatus('Sent to the band.')
  }
  const pick=(light:boolean)=>(e:React.ChangeEvent<HTMLInputElement>)=>{const f=e.target.files?.[0];e.target.value='';if(f)void run(f,light)}
  return <div className="bb-recording">
    {!result&&!running&&<>
      <div className="rec-start">
        <label data-off={live}><BandIcon name="steps" size={34}/><strong>Split a song</strong><small>Drums, bass, voices and the rest, each on its own. Can take longer than the song.</small>
          <input className="sr-only" aria-label="Split a song" type="file" accept="audio/*" disabled={live} onChange={pick(false)}/></label>
        <label data-off={live}><BandIcon name="chords" size={34}/><strong>Just the chords</strong><small>Quick: finds the tempo and the chords.</small>
          <input className="sr-only" aria-label="Just the chords" type="file" accept="audio/*" disabled={live} onChange={pick(true)}/></label>
        {generated&&<button disabled={live} onClick={()=>void run(generated)}><Icon name="spark" size={32}/><strong>Split my AI take</strong><small>The one you just made in AI Studio.</small></button>}
        <button disabled={live} onClick={()=>void run()}><Icon name="play" size={32}/><strong>Try an example</strong><small>Eight seconds, to see how it works.</small></button>
      </div>
      <p className="lib-note">Steady 4/4 songs work best, up to 10 minutes. Your recording stays on this computer.</p>
    </>}
    {running&&!result&&<div className="mus-panel rec-busy"><span aria-hidden="true">{Array.from({length:9},(_,i)=><i key={i}/>)}</span><strong>{title||'Your song'}</strong></div>}
    {(status||running)&&<div className="bb-line"><p role="status">{status}</p>{running&&<button className="mus-toggle" onClick={()=>{cancel();setRunning(false);setStatus('Stopped.')}}>Stop</button>}</div>}
    {result&&<>
      {quick?<section className="mus-panel"><div className="bb-line"><h2>{title}</h2><span>{Math.round(result.bpm)} BPM</span></div><audio controls ref={player} src={preview} onPlay={e=>{if(live||active)e.currentTarget.pause()}}/></section>:<>
      <StemDesk key={take?take.style+take.start+'-'+take.bars+'-'+token.current:'source'} ref={audio} blocked={live||active||running} stopBand={stop}
        tracks={take?.audio??result.tracks} labels={take?.labels} hybrid={!!take}
        title={take?title+' · '+take.style+' · bars '+(take.start+1)+'–'+(take.start+take.bars):title}/>
      <section className="mus-panel" aria-label="Add a new band">
        <div className="bb-line"><h2>Put a new band around it</h2><span>Keeps your drums and bass, from bar {start+1}</span></div>
        <div className="bb-pictures small" role="group" aria-label="New band style">{styles.map(([name],i)=><button key={name} disabled={running} aria-pressed={style===i} style={styleArt((['nigerian','yoruba','igbo','contemporary'] as const)[i])} onClick={()=>setStyle(i)}><strong>{name}</strong></button>)}</div>
        <div className="bb-line"><h3>Length</h3><Choices label="Length of the new band" value={String(bars)} onPick={v=>setBars(+v)} items={[2,4,8,16,32].map(n=>({id:String(n),name:n+' bars',description:'Up to '+n+' bars'}))}/>
          <button className="bb-stage" disabled={!perf||running||live} onClick={()=>void build()}><Icon name="users" size={18}/>{take?'Make it again':'Add the band'}</button>
          {take&&<button className="mus-toggle" disabled={running} onClick={revert}>Back to my recording</button>}</div>
      </section>
      </>}
      <fieldset className="bb-body" disabled={running}>
      <section className="mus-panel" aria-label="Chords in the recording">
      <div className="bb-line"><h2>The chords</h2><span>Tap a number to hear that bar. Marked chords are a guess: type over them.</span></div>
      <div className="chord-chart">{result.chords.map((c,i)=><div key={i} className={i>=start&&i<start+(quick?4:bars)?'chosen':''}>
        <button aria-label={'Hear bar '+(i+1)} onClick={()=>{setStart(i);if(live||active)return
          if(quick&&player.current){player.current.currentTime=result.offset+i*240/result.bpm;void player.current.play();return}
          if(take && (i<take.start||i>=take.start+take.bars)){audio.current?.pause();setStatus('That bar is outside the new band. Press Make it again to start from it.');return}
          audio.current?.play(take?(i-take.start)*240/result.bpm:result.offset+i*240/result.bpm)}}>{i+1}</button>
        <input aria-label={'Chord bar '+(i+1)} className={c.uncertain?'uncertain':''} value={c.name} maxLength={10} placeholder="?" onChange={e=>{
          const chords=[...result.chords];chords[i]={name:e.target.value,uncertain:!parseChord(e.target.value)}
          if(take)revert();setResult({...result,chords})
        }}/>
      </div>)}</div>
      <div className="bb-line">
        <button className="bb-stage" disabled={live} onClick={()=>apply(true)}><Icon name="users" size={18}/>Give it to the band</button>
        <button className="mus-toggle" disabled={live} onClick={()=>apply(false)}>Only bars {start+1}–{Math.min(result.chords.length,start+4)}</button>
      </div>
      <More label={`Tempo: ${result.bpm} BPM${result.confidence<.4?' (please check)':''}`}><form className="bb-line" key={result.bpm+'-'+result.offset} onSubmit={e=>{
        e.preventDefault()
        const fields=new FormData(e.currentTarget),bpm=Number(fields.get('tempo')),offset=Number(fields.get('offset'))
        revert();setResult({...result,bpm,offset,chords:chart(result.tracks,bpm,offset)})
        setStart(0);setStatus('Chords worked out again.')
      }}>
        <label>Tempo <input required type="number" min="30" max="260" step=".1" name="tempo" defaultValue={result.bpm}/></label>
        <label>First beat, in seconds <input type="number" required min="0" max={result.tracks.drums.length/rate-.5} step=".01" name="offset" defaultValue={result.offset.toFixed(2)}/></label>
        <button className="mus-toggle">Find the chords again</button>
        <small>This replaces the chords you typed.</small>
      </form></More>
      </section>
      {!quick&&<div className="mus-panel"><More keep label="Take the melody and words for the Live Stage"><VocalDraft key={[result.bpm,result.offset].join('/')} result={result} title={title} live={live||active}/></More></div>}
      <button className="mus-toggle" onClick={()=>{audio.current?.pause();setPreview('');setTake(undefined);setResult(undefined);setStatus('')}}><Icon name="folder" size={17}/>Choose another recording</button>
      </fieldset>
    </>}
    {!result&&!running&&<More label="YouTube links for African songs"><VideoLibrary/></More>}
  </div>
}
