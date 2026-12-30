import {Slide} from './Slide'
import {Opening} from './OpeningScreen'
import type {OpeningData} from './opening'
import {useEffect,useRef,useState} from 'react'
import type {ScreenData} from './frame'
import {screenKey} from './projector'
import './screen.css'
export function SongScreen(){
  const [data,set]=useState<ScreenData>()
  // The welcome fades out over the first lyric. Blackout is never delayed by the fade.
  const [leaving,leave]=useState<OpeningData>()
  const shown=useRef<OpeningData>(undefined)
  const fading=useRef(0)
  function put(next?:ScreenData){
    const words=next&&!next.blank&&!next.opening
    if(shown.current||!words)window.clearTimeout(fading.current)
    if(shown.current&&words){
      leave(shown.current)
      fading.current=window.setTimeout(()=>leave(undefined),1600)
    }else if(!words)leave(undefined)
    shown.current=next?.opening
    set(next)
  }
  useEffect(()=>{
    document.title='Levora - Projection'
    const bus=new BroadcastChannel('levora-screen-'+location.hash.split('/').pop())
    let last=Date.now()
    bus.onmessage=({data})=>{
      if(data==='close'){window.close();put(undefined);return}
      if(typeof data?.text!=='string')return
      last=Date.now()
      put(data)
    }
    const ping=()=>bus.postMessage('ready')
    ping()
    const timer=setInterval(()=>{ping();if(Date.now()-last>6000)put(undefined)},1500)
    const bye=()=>bus.postMessage('closed')
    window.addEventListener('pagehide',bye)
    // Esc is Panic here too, should the projector window have the keyboard.
    const key=(e:KeyboardEvent)=>{
      if(e.repeat)return
      if(e.key==='Escape')bus.postMessage('panic')
      const turn=screenKey(e.key)
      if(turn)bus.postMessage({key:turn})
    }
    window.addEventListener('keydown',key,true)
    return ()=>{clearInterval(timer);window.removeEventListener('pagehide',bye);window.removeEventListener('keydown',key,true);bus.close()}
  },[])
  return <div className="song-screen" onDoubleClick={()=>void(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}>
    {data&&!data.opening&&<Slide data={data}/>}
    {(data?.opening??leaving)&&<Opening data={(data?.opening??leaving)!} leaving={!data?.opening}/>}
  </div>
}
