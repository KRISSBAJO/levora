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
          finish('Mixed audio · '+estimate.bpm+' BPM · '+estimate.chords.filter(c=>c.uncertain).length+' uncertain bars. Review before using. No isolated vocals or stems.')
          return
        }
        right=buffer.getChannelData(buffer.numberOfChannels>1?1:0).slice()
      }else{left=demo();right=left.slice()}
      if(token.current!==id)return
      setTitle(file?file.name.replace(/\.[^.]+$/,'').slice(0,50):'Practice mix')
      setStatus('Loading local separation model…')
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
          finish('Review the tempo, first downbeat and highlighted chords before applying.')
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
    setStatus('Rendering the band locally…')
    try{
      const bank=await perf.engine.studioSamples()
      if(token.current!==id)return
      const next=await arrangeTake(result,start,bars,style,bank)
      if(token.current!==id)return
      setTake(next)
      setStatus('Ready · '+Object.keys(next.audio).length+' tracks · '+next.bars+' complete bars. Press Play performance.')
    }catch(e){if(token.current===id)setStatus(String(e))}
    finally{if(token.current===id)setRunning(false)}
  }
  function revert(){
    audio.current?.pause()
    setTake(undefined)
    setStatus('Source stems ready. Rebuild to hear chart changes.')
  }
  function apply(all:boolean){
    if(!result)return
    const chords=all?result.chords:result.chords.slice(start,start+4)
    if(!chords.length||chords.some(c=>!parseChord(c.name))){setStatus('Correct the blank or invalid chords first.');return}
    let groove:Groove|null=null
    try{
      groove=extract(result.tracks.drums.slice(Math.floor(at*rate),Math.floor((at+4*240/result.bpm)*rate)),rate,Math.round(result.bpm),true)
      groove.name=title
    }catch{setStatus('Too few distinct drum hits. Select a different starting bar.');return}
    audio.current?.pause()
    onApply(groove,chords.map(c=>c.name).join(' | '),Math.round(result.bpm))
    setStatus('Draft ready. Use Preview band and the Live mix below. Save a copy to load on stage.')
  }
  return <details open={!!generated} className="song-analysis">
    <summary>Full-song analysis <span>Demucs · 4 stems · chord chart</span></summary>
      <VideoLibrary/>
      <p>Local processing for steady 4/4 songs up to 10 minutes. Separation can take longer than the song. No uploads.</p>
    <div className="arr-band">
      {generated&&<button className="tool" disabled={running||live} onClick={()=>void run(generated)}>Separate AI Studio take</button>}
      <input aria-label="Analyze a complete song" type="file" accept="audio/*" disabled={running||live} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void run(f)}}/>
      <label>Low-memory preview · tempo and chords
        <input aria-label="Low-memory preview" type="file" accept="audio/*" disabled={running||live} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void run(f,true)}}/>
      </label>
      <button className="tool" disabled={running||live} onClick={()=>void run()}>Analyze practice mix</button>
      {running&&<button className="tool" onClick={()=>{cancel();setRunning(false);setStatus('Canceled.')}}>Cancel analysis</button>}
    </div>
    <p role="status">{status}</p>
    {result&&<>
      {quick?<><strong>{title}</strong><audio controls ref={player} src={preview} onPlay={e=>{if(live||active)e.currentTarget.pause()}}/></>:<>
      <div className="hy-build">
        <div><small>HYBRID PERFORMANCE</small><h3>Keep the groove. Arrange the band.</h3>
          <p>Choose a starting bar in the chart below. Check estimated chords and tempo first. Piano, organ, guitar, brass and percussion are new parts. Only complete bars are used.</p></div>
        <div className="arr-band">
          <select aria-label="Performance style" disabled={running} value={style} onChange={e=>setStyle(+e.target.value)}>{styles.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select>
          <label>From bar <input type="number" min={1} max={result.chords.length} disabled={running} value={start+1} onChange={e=>setStart(Math.max(0,Math.min(result.chords.length-1,Math.floor(+e.target.value)-1)))}/></label>
          <select aria-label="Performance length" disabled={running} value={bars} onChange={e=>setBars(+e.target.value)}>{[2,4,8,16,32].map(n=><option key={n} value={n}>Up to {n} bars</option>)}</select>
          <button className="tool lit" disabled={!perf||running||live} onClick={()=>void build()}>{take?'Rebuild performance':'Create performance'}</button>
          {take&&<button className="tool" disabled={running} onClick={revert}>Return to full recording</button>}
        </div>
      </div>
      <StemDesk key={take?take.style+take.start+'-'+take.bars+'-'+token.current:'source'} ref={audio} blocked={live||active||running} stopBand={stop}
        tracks={take?.audio??result.tracks} labels={take?.labels} hybrid={!!take}
        title={take?title+' · '+take.style+' · bars '+(take.start+1)+'–'+(take.start+take.bars):title}/>
      </>}
      <fieldset disabled={running}>
        <button className="tool" onClick={()=>{audio.current?.pause();setPreview('');setTake(undefined);setResult(undefined);setStatus("Analysis cleared. The draft is unchanged.")}}>{quick?'Clear preview':'Release stems'}</button>
      <form className="arr-band" key={result.bpm+'-'+result.offset} onSubmit={e=>{
        e.preventDefault()
        const fields=new FormData(e.currentTarget),bpm=Number(fields.get('tempo')),offset=Number(fields.get('offset'))
        revert();setResult({...result,bpm,offset,chords:chart(result.tracks,bpm,offset)})
        setStart(0);setStatus('Chart recalculated. Check the new bar positions.')
      }}>
        <label>BPM <input required type="number" min="30" max="260" step=".1" name="tempo" defaultValue={result.bpm}/></label>
        <label>First beat (s) <input type="number" required min="0" max={result.tracks.drums.length/rate-.5} step=".01" name="offset" defaultValue={result.offset.toFixed(2)}/></label>
        <button className="tool">Recalculate chart</button>
        <small>{result.confidence<.4?'Check tempo · ':''}{result.chords.length} bars</small>
      </form>
      <p>One estimated major or minor chord per bar. Choose a bar number to audition it. Editing chords returns to source stems. Use selected bars extracts up to four bars. Recalculating replaces corrections.</p>
      <div className="chord-chart">{result.chords.map((c,i)=><div key={i} className={i>=start&&i<start+bars?'chosen':''}>
        <button onClick={()=>{setStart(i);if(live||active)return
          if(quick&&player.current){player.current.currentTime=result.offset+i*240/result.bpm;void player.current.play();return}
          if(take && (i<take.start||i>=take.start+take.bars)){audio.current?.pause();setStatus('Outside the current loop. Rebuild performance from the selected bar.');return}
          audio.current?.play(take?(i-take.start)*240/result.bpm:result.offset+i*240/result.bpm)}}>{i+1}</button>
        <input aria-label={'Chord bar '+(i+1)} className={c.uncertain?'uncertain':''} value={c.name} maxLength={10} placeholder="?" onChange={e=>{
          const chords=[...result.chords];chords[i]={name:e.target.value,uncertain:!parseChord(e.target.value)}
          if(take)revert();setResult({...result,chords})
        }}/>
      </div>)}</div>
      <div className="arr-band">
        <button className="tool" disabled={live} onClick={()=>apply(false)}>Use selected bars</button>
        <button className="tool lit" disabled={live} onClick={()=>apply(true)}>Build live band from chart</button>
      </div>
        {!quick&&<VocalDraft key={[result.bpm,result.offset].join('/')} result={result} title={title} live={live||active}/>}
      </fieldset>
    </>}
  </details>
}
