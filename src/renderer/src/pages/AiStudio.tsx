import {useEffect,useState,useRef} from 'react'
import {demo,requestBody} from '@shared/ace'
import {bridge} from '../bridge'
import {keys} from '../drum/production'
import {useStageTransport,usePerformance,usePreviewPlaying} from '../audio/PerformanceContext'
import './aiStudio.css'

async function ace(action:string,value?:unknown){
 if(bridge.ace)return bridge.ace(action,value)
 const r=await fetch('/levora-ace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})})
 if(!r.ok)throw Error('Local ACE-Step service unavailable. Run Start-Levora-AI.cmd and reconnect.')
 if(r.headers.get('Content-Type')==='audio/wav')return new Uint8Array(await r.arrayBuffer())
 const data=await r.json()
 if(data.error)throw Error(data.error)
 return data.result as string
}
export let generated:File|undefined
export function AiStudio(){
 const [recipe,set]=useState(demo)
 const [online,ready]=useState(false)
 const [status,say]=useState('Checking the local engine…')
 const [task,job]=useState(()=>sessionStorage.getItem('aceJob')||'')
 const [busy,lock]=useState(false)
 const [url,show]=useState('')
 const [file,save]=useState(generated)
 const player=useRef<HTMLAudioElement>(null)
 const stage=useStageTransport()!=='stopped'
 const perf=usePerformance()
 const preview=usePreviewPlaying()
 async function connect(){
   lock(true)
   try{await ace('health');ready(true);say('Engine connected. Generate a test take.')}
   catch{ready(false);say('ACE-Step is offline. Run Start-Levora-AI.cmd on this computer, then reconnect.')}
   finally{lock(false)}
 }
 useEffect(()=>{void connect()},[])
 useEffect(()=>{if(stage||preview)player.current?.pause()},[stage,preview])
 useEffect(()=>{
   if(!file)return
   const href=URL.createObjectURL(file);show(href)
   return ()=>URL.revokeObjectURL(href)
 },[file])
 useEffect(()=>{
   if(!task||!online)return
   let stopped=false,timer:number
   const poll=async()=>{
     try{
       const result=await ace('poll',task)
       if(stopped)return
       if(typeof result==='string'){say('Generating on this computer. CPU rendering can take several minutes.');timer=window.setTimeout(poll,3500);return}
       review(new File([result as BlobPart],'Levora-'+task+'.wav',{type:'audio/wav'}))
       sessionStorage.removeItem('aceJob');job('')
     }catch(e){if(!stopped){ready(false);say(String(e))}}
   }
   void poll()
   return ()=>{stopped=true;clearTimeout(timer)}
 },[task,online])
 function review(take:File){
   player.current?.pause();generated=take;save(take)
   say('Take ready. Choose Mix instruments to separate it in Beat & Band.')
 }
 async function openDemo(){
   lock(true)
   try{const data=await ace('demo');if(typeof data==='string')throw Error();review(new File([data as BlobPart],'Nigerian-Fast-Praise.wav',{type:'audio/wav'}))}
   catch{say('The local demo was not found. Open a saved recording instead.')}finally{lock(false)}
 }
 async function create(){
   lock(true)
   try{
     requestBody(recipe)
     const id=await ace('generate',recipe)
     if(typeof id!=='string')throw Error('Invalid task')
     sessionStorage.setItem('aceJob',id);job(id);say('Queued for generation.')
   }catch(e){say(String(e))}finally{lock(false)}
 }
 return <section className="airoom">
  <header><div><small>LEVORA / LOCAL GENERATION</small><h1>AI Studio</h1></div><button onClick={()=>location.hash='/beat-band'}>Beat &amp; Band →</button></header>
  <div className="aigrid"><article>
   <small>01 / Instrumental</small><h2>Describe the band</h2>
   <button onClick={()=>set(demo)}>Nigerian fast praise</button>
   <textarea aria-label="Describe the band" value={recipe.prompt} maxLength={1500} onChange={e=>set({...recipe,prompt:e.target.value})}/>
   <div className="aifields"><label>Tempo<input type="number" min={40} max={220} value={recipe.bpm||''} onChange={e=>set({...recipe,bpm:Number(e.target.value)})}/></label>
   <label>Key<select value={recipe.key} onChange={e=>set({...recipe,key:e.target.value})}>{keys.map(k=><option key={k} value={k}>{k} major</option>)}</select></label>
   <label>Duration<select value={recipe.seconds} onChange={e=>set({...recipe,seconds:Number(e.target.value)})}>{[15,20,30,60,120].map(n=><option key={n} value={n}>{n} sec</option>)}</select></label></div>
   <button className="make" disabled={!!task||busy||stage||!online} onClick={create}>{task?'Rendering…':'Generate instrumental'}</button>
   <p role="status">{stage?'Stop Live Stage before generating or listening.':status}</p>
   {task&&<button onClick={()=>{sessionStorage.removeItem('aceJob');job('');say('Tracking stopped. The local engine may still finish the take.')}}>Stop tracking</button>}
  </article><aside><article><small>02 / Engine</small><h2>ACE-Step 1.5 Turbo</h2>
   <p>{online?'Connected':'Disconnected'} · On demand CPU · 8 steps</p><p>The local engine exits after two idle minutes following a render. Saved takes work offline without it.</p><button disabled={busy} onClick={connect}>Reconnect</button></article>
   <article><small>03 / Review</small><h2>{file?'Latest take':'No take yet'}</h2>
   <div className="ai-takes"><button disabled={busy||!!task||stage} onClick={openDemo}>Open Nigerian Fast Praise</button>
   <label>Open saved recording<input type="file" accept="audio/*" disabled={!!task||stage||busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)review(f)}}/></label></div>
   {file&&url?<><audio controls ref={player} src={url} onPlay={()=>{if(stage)player.current?.pause();else perf?.preview.stop()}}/>
   <a download={file.name} href={url}>Save original</a> <button onClick={()=>location.hash='/beat-band'}>Mix instruments →</button></>:null}
   {file&&<button onClick={()=>{player.current?.pause();generated=undefined;save(undefined);show("");say("Take released from memory.")}}>Release take</button>}
   <p>Generation produces a stereo mix. Separate four stems in Beat &amp; Band, then choose Create performance to add individually mixed parts from the chord chart. Save the WAV before closing Levora.</p></article></aside></div>
 </section>
}
