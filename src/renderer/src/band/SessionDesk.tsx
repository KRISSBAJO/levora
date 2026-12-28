import {useEffect,useState} from 'react'
import {channels,leads,type Mix} from '../audio/sessionMix'
import {usePerformance,useStageTransport} from '../audio/PerformanceContext'
import type {BandSettings} from '@shared/band/settings'
import './desk.css'

export function SessionDesk({band,locked=false,stage=false,strings=false}:{band:BandSettings;locked?:boolean;stage?:boolean;strings?:boolean}){
  const perf=usePerformance()
  const faders=perf?.engine.sessionMix
  const desk=stage?'stage':'studio'
  // Kept with the audio engine, so mutes and levels survive a visit to another page.
  const [mix,setMix]=useState<Mix>(()=>faders?.rows[desk]??{})
  useEffect(()=>{if(faders)faders.rows[desk]=mix},[faders,desk,mix])
  // The workspace desk is heard only while its page is open and the stage is silent.
  const performing=useStageTransport()!=='stopped'
  useEffect(()=>{
    if(stage||!faders)return
    faders.focus(performing?'stage':'studio')
    return ()=>faders.focus('stage')
  },[stage,faders,performing])
  const visible=[...channels,...leads].filter(([id])=>{
    if(leads.some(([key])=>key===id))return stage||((id==='trumpet'||id==='trombone')&&!!band.production)
    if(id==='brass')return false
    if(stage&&['talking','keys','organ','bass','guitar'].includes(id))return true
    if(id==='strings'||id==='melody')return strings
    if(['keys','organ','bass'].includes(id))return band[id as 'keys'|'organ'|'bass'].on
    if(id==='kit')return true
    if(id==='signature')return !!band.signature
    if(id==='guitar')return !!band.production
    return band.percussion.on&&band.percussion.drums[id as keyof typeof band.percussion.drums]
  })
  const selected=visible.map(([id])=>id).join(',')
  useEffect(()=>{
    const ids=selected.split(',')
    faders?.put(desk,Object.fromEntries(Object.entries(mix).filter(([id])=>ids.includes(id))))
  },[faders,desk,mix,selected])
  return <details className="session-desk" open={!stage}>
    <summary>Live mix · {visible.length} channels {visible.some(([id])=>mix[id]?.solo)?' · SOLO':''}</summary>
    <div className="desk-grid">{visible.map(([id,name])=>{
      const row=mix[id]??{gain:1,mute:false,solo:false}
      const change=(delta:Partial<typeof row>)=>setMix(prev=>({...prev,[id]:{...row,...delta}}))
      return <div key={id}><strong>{id==='talking'?'Talking drum':name}</strong>
        <output>{Math.round(row.gain*100)}%</output>
        <button type="button" disabled={locked} aria-label={'Mute '+name} aria-pressed={row.mute} onClick={()=>change({mute:!row.mute})}>M</button>
        <button type="button" disabled={locked} aria-label={'Solo '+name} aria-pressed={row.solo} onClick={()=>change({solo:!row.solo})}>S</button>
        <input type="range" disabled={locked} min="0" max="1.25" step=".01" value={row.gain} aria-label={name+' level'} onChange={e=>change({gain:Number(e.target.value)})}/>
      </div>
    })}</div>
    <button className="tool" disabled={locked} onClick={()=>setMix({})}>Reset mix</button> · M mute · S solo · Session only
  </details>
}
