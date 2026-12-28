import {useEffect} from 'react'
import {usePerformance} from '../audio/PerformanceContext'

/**
 * Esc is Panic on every page, whatever has the focus. It listens on the window
 * before anything else sees the key, so no panel, dialog or text field can
 * swallow it. Nothing else in the app should decide whether Esc means Panic.
 */
export function useEmergencyStop():void{
  const perf=usePerformance()
  useEffect(()=>{
    if(!perf)return
    const onKey=(e:KeyboardEvent):void=>{
      if(e.key!=='Escape'||e.repeat)return
      perf.preview.stop()
      perf.controller.dispatch({type:'panic'})
    }
    window.addEventListener('keydown',onKey,true)
    return ()=>window.removeEventListener('keydown',onKey,true)
  },[perf])
}
