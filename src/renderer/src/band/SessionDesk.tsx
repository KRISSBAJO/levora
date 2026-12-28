import {useEffect,useState} from 'react'
import {channels,leads,type Mix} from '../audio/sessionMix'
import {usePerformance,useStageTransport} from '../audio/PerformanceContext'
import type {BandSettings} from '@shared/band/settings'

/** The channels a band is using now, with the levels, mutes and solos kept for that desk. */
export function useSessionDesk(band:BandSettings,stage=false,strings=false){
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
  return {visible,mix,setMix}
}
