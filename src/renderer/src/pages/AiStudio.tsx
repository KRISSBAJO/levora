import {useEffect,useMemo,useState,useRef} from 'react'
import {demo,requestBody} from '@shared/ace'
import {reading} from '@shared/aceText'
import {bridge} from '../bridge'
import {keys} from '../drum/production'
import {useStageTransport,usePerformance,usePreviewPlaying} from '../audio/PerformanceContext'
import {BandIcon} from '../band/BandIcon'
import {Choices,More} from '../band/parts'
import {Icon} from '../components/Icon'
import {styleArt} from '../groove/styleArt'
import {Knob} from '../mixer/controls'
import {AI_STYLES,PLAYERS,describe,startRecipe,type PlayerId} from './aiStyles'
import {TakeRecord} from './TakeRecord'
import '../band/musicians.css'
import '../mixer/mixer.css'
import './aiStudio.css'

async function ace(action:string,value?:unknown){
 if(bridge.ace)return bridge.ace(action,value)
 const r=await fetch('/levora-ace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})})
 if(!r.ok)throw Error('The music maker did not answer.')
 if(r.headers.get('Content-Type')==='audio/wav')return new Uint8Array(await r.arrayBuffer())
 const data=await r.json()
 if(data.error)throw Error(data.error)
 return data.result as string
}
/** The message alone, without the wrapping Electron adds. */
const plain=(e:unknown)=>String(e).replace(/^.*Error: /s,'')
export let generated:File|undefined
export function AiStudio(){
 const [recipe,set]=useState(demo)
 const [style,pickStyle]=useState(AI_STYLES[0])
 const [players,pickPlayers]=useState<PlayerId[]>(AI_STYLES[0].players)
 const [own,setOwn]=useState(false)
 const [online,ready]=useState(false)
 const [status,say]=useState('')
 const [task,job]=useState(()=>sessionStorage.getItem('aceJob')||'')
 const [busy,lock]=useState(false)
 const [url,show]=useState('')
 const [file,save]=useState(generated)
 const player=useRef<HTMLAudioElement>(null)
 const stage=useStageTransport()!=='stopped'
 const perf=usePerformance()
 const preview=usePreviewPlaying()
 const [back,setBack]=useState('')
 const read=useMemo(()=>reading(recipe.prompt),[recipe.prompt])
 const alive=useRef(true)
 useEffect(()=>{
   alive.current=true
   void ace('health').then(()=>{if(alive.current)ready(true)},()=>{})
   return ()=>{alive.current=false}
 },[])
 /** Starts the music maker if it is not running, and waits until it answers. */
 async function wake(){
   if(await ace('health').then(()=>true,()=>false)){ready(true);return}
   ready(false)
   await ace('start')
   const since=Date.now()
   while(alive.current&&Date.now()-since<300000){
     say(Date.now()-since<45000?'Starting the music maker…':'Still starting. The first time after a restart is the slowest.')
     await new Promise(done=>setTimeout(done,2000))
     if(await ace('health').then(()=>true,()=>false)){ready(true);return}
     if(await ace('starting')==='off')break
   }
   if(alive.current)throw Error('The music maker did not start in time. Press Make music to try again.')
 }
 useEffect(()=>{if(stage||preview)player.current?.pause()},[stage,preview])
 useEffect(()=>{
   if(!file)return
   const href=URL.createObjectURL(file);show(href)
   return ()=>URL.revokeObjectURL(href)
 },[file])
 useEffect(()=>{
   if(!task)return
   let stopped=false,timer:number,misses=0
   const drop=(why:string)=>{sessionStorage.removeItem('aceJob');job('');say(why)}
   const poll=async()=>{
     try{
       const result=await ace('poll',task)
       if(stopped)return
       misses=0;ready(true)
       if(result==='failed'){drop('This one could not be finished. Press Make music to try again.');return}
       if(typeof result==='string'){say('Making your music on this computer. This can take several minutes.');timer=window.setTimeout(poll,3500);return}
       review(new File([result as BlobPart],'Levora-'+task+'.wav',{type:'audio/wav'}))
       sessionStorage.removeItem('aceJob');job('')
     }catch{
       // Making music keeps the computer busy, so one missed answer means nothing.
       if(stopped)return
       if(++misses<8){timer=window.setTimeout(poll,5000);return}
       ready(false);drop('The music maker stopped before it finished. Press Make music to try again.')
     }
   }
   void poll()
   return ()=>{stopped=true;clearTimeout(timer)}
 },[task])
 function review(take:File){
   player.current?.pause();generated=take;save(take)
   say('Your take is ready. Save it before closing Levora.')
 }
 async function openDemo(){
   lock(true)
   try{const data=await ace('demo');if(typeof data==='string')throw Error();review(new File([data as BlobPart],'Nigerian-Fast-Praise.wav',{type:'audio/wav'}))}
   catch{say('The local demo was not found. Open a saved recording instead.')}finally{lock(false)}
 }
 async function create(){
   lock(true)
   try{
     // Send only what the model can read, or the tempo and key would be cut off.
     const fits={...recipe,prompt:read.kept}
     requestBody(fits)
     await wake()
     if(!alive.current)return
     say('Starting your music…')
     const id=await ace('generate',fits)
     if(typeof id!=='string')throw Error('Invalid task')
     sessionStorage.setItem('aceJob',id);job(id);say('Starting…')
   }catch(e){if(alive.current)say(plain(e))}finally{if(alive.current)lock(false)}
 }
 /** Typed words are kept aside when a picture replaces them. */
 const keepWords=()=>{if(own&&!back&&recipe.prompt.trim())setBack(recipe.prompt)}
 function choose(next:typeof style){keepWords();pickStyle(next);pickPlayers(next.players);setOwn(false);set(startRecipe(next,recipe))}
 function toggle(id:PlayerId){
   const next=players.includes(id)?players.filter(p=>p!==id):[...players,id]
   keepWords();pickPlayers(next);setOwn(false);set({...recipe,prompt:describe(style,next)})
 }
 const making=!!task
 return <section className="musicians aistudio">
  <header><h1>AI Studio</h1>
   {online&&<span className="ais-engine"><i/>Music maker ready</span>}
  </header>

  <div className="ais-styles" role="radiogroup" aria-label="Style">{AI_STYLES.map(x=>
   <button key={x.id} role="radio" aria-checked={style.id===x.id&&!own} disabled={making} style={styleArt(x.id)} onClick={()=>choose(x)}><strong>{x.name}</strong></button>)}
  </div>

  <div className="ais-body">
   <div className="ais-build">
    <h2>Who is playing?</h2>
    <div className="ais-players" role="group" aria-label="Who is playing" data-own={own}>{PLAYERS.map(x=>
     <button key={x.id} aria-pressed={players.includes(x.id)&&!own} disabled={making} onClick={()=>toggle(x.id)}><BandIcon name={x.icon} size={25}/>{x.name}</button>)}
    </div>
    <div className="ais-set">
     <Knob label="Tempo" size={66} value={recipe.bpm} min={40} max={220} step={1} reset={style.bpm} format={v=>`${v} BPM`} onChange={bpm=>set({...recipe,bpm})}/>
     <div className="ais-choose"><h3>Key</h3><div className="ais-keys" role="radiogroup" aria-label="Key">{keys.map(k=><button key={k} role="radio" aria-checked={recipe.key===k} aria-label={`${k} major`} onClick={()=>set({...recipe,key:k})}>{k.replace('b','♭')}</button>)}</div>
     <h3>Length</h3><Choices label="Length" value={String(recipe.seconds)} onPick={v=>set({...recipe,seconds:Number(v)})} items={[15,20,30,60,120].map(n=>({id:String(n),name:n<60?`${n} s`:`${n/60} min`,description:`${n} seconds`}))}/></div>
    </div>
    <More label={own?'Your own words':'Use your own words'}><div className="ais-words"><textarea aria-label="Describe the band" aria-describedby="ais-reads" value={recipe.prompt} maxLength={8000} disabled={making} onChange={e=>{setOwn(true);setBack('');set({...recipe,prompt:e.target.value})}}/>
     <div className="ais-reads" id="ais-reads" data-over={read.left>0}>
      <i aria-hidden="true"><b style={{width:`${Math.min(100,read.used*100)}%`}}/></i>
      <span>{read.left?`Too long. The music maker stops at “…${read.kept.split(/\s+/).slice(-5).join(' ')}” and misses ${read.left} ${read.left===1?'word':'words'}.`:`${Math.round(Math.min(1,read.used)*100)}% full. The music maker reads all of it.`}</span>
      {read.left>0&&!making&&<button onClick={()=>{setBack(recipe.prompt);set({...recipe,prompt:read.kept})}}>Trim to fit</button>}
      {back&&!making&&<button onClick={()=>{setOwn(true);set({...recipe,prompt:back});setBack('')}}>Bring my words back</button>}
     </div></div></More>
   </div>

   <div className="ais-take" aria-label="Take" role="group">
    <TakeRecord player={player} url={url} file={file} style={style.id} making={making} locked={stage} onPlay={()=>{if(stage)player.current?.pause();else perf?.preview.stop()}}/>
    <p role="status">{stage?'Stop the Live Stage to make or hear music here.':status||(file?'':'Pick a style, then make your music.')}</p>
    {making?<button className="mus-toggle" onClick={()=>{sessionStorage.removeItem('aceJob');job('');say('Stopped waiting. The music maker may still finish this one.')}}>Stop waiting</button>
     :<button className="ais-make" disabled={busy||stage} onClick={create}><Icon name="spark"/>{busy?'Getting ready…':'Make music'}</button>}
    {file&&url&&<div className="ais-do"><a download={file.name} href={url}><BandIcon name="save" size={19}/>Save</a><button onClick={()=>location.hash='/beat-band'}><Icon name="sliders" size={19}/>Split and mix</button><button onClick={()=>{player.current?.pause();generated=undefined;save(undefined);show('');say('')}}>Clear</button></div>}
    {!making&&!file&&<div className="ais-do"><button disabled={busy||stage} onClick={openDemo}><Icon name="play" size={18}/>Hear an example</button>
     <label data-off={stage||busy}><Icon name="folder" size={18}/>Open a recording<input className="sr-only" type="file" aria-label="Open a recording" accept="audio/*" disabled={stage||busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)review(f)}}/></label></div>}
   </div>
  </div>
 </section>
}
