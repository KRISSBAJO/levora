import {useEffect,useRef} from 'react'
import {isStill,type Scene} from './looks'
import type {CinemaMessage} from './cinema.worker'
import './cinema.css'

let worker:Worker|null|undefined
let next=1
const waiting=new Map<number,()=>void>()
function engine():Worker|null{
  if(worker!==undefined)return worker
  try{
    if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')return worker=null
    worker=new Worker(new URL('./cinema.worker.ts',import.meta.url),{type:'module'})
    worker.onmessage=({data})=>{
      if(data.ready)waiting.get(data.ready)?.()
      if(data.failed)console.warn('Cinematic display unavailable:',data.failed,data.reason)
    }
    worker.onerror=()=>{worker?.terminate();worker=null}
  }catch{worker=null}
  return worker
}
/** A living background. The painted gradient behind it stays if the graphics card can't draw the scene. */
export function Cinema({scene,speed=1,paused=false,fps=60}:{scene:Scene;speed?:number;paused?:boolean;fps?:number}){
  const host=useRef<HTMLDivElement>(null)
  const view=useRef(0)
  useEffect(()=>{
    const box=host.current,draw=engine()
    if(!box||!draw)return
    const canvas=document.createElement('canvas')
    if(!canvas.transferControlToOffscreen)return
    const id=view.current=next++
    box.append(canvas)
    waiting.set(id,()=>{canvas.className='on'})
    const calm=window.matchMedia?.('(prefers-reduced-motion:reduce)').matches
    const size=()=>{
      const ratio=Math.min(1,1920/Math.max(1,box.clientWidth*devicePixelRatio))*devicePixelRatio
      return {w:Math.round(box.clientWidth*ratio),h:Math.round(box.clientHeight*ratio)}
    }
    const offscreen=canvas.transferControlToOffscreen()
    draw.postMessage({id,canvas:offscreen,scene,speed,still:paused||calm||isStill(scene),fps,...size()} satisfies CinemaMessage,[offscreen])
    const observer=new ResizeObserver(()=>draw.postMessage({id,...size()} satisfies CinemaMessage))
    observer.observe(box)
    return ()=>{
      observer.disconnect();waiting.delete(id)
      // The last scene stays until the next has faded in over it.
      setTimeout(()=>{draw.postMessage({id,close:true} satisfies CinemaMessage);canvas.remove()},1000)
    }
  },[scene,fps])
  useEffect(()=>{
    const calm=window.matchMedia?.('(prefers-reduced-motion:reduce)').matches
    if(view.current)engine()?.postMessage({id:view.current,speed,still:paused||calm||isStill(scene)} satisfies CinemaMessage)
  },[speed,paused])
  return <div ref={host} aria-hidden="true" className={'cinema scene-'+scene.replace(' ','-')}/>
}
