import {useLayoutEffect, useRef} from 'react'
import type {ScreenData} from './frame'
import {Backdrop} from './Backdrop'
import {base,fonts} from './looks'
export function Slide({data}:{data:ScreenData}){
  const look=data.look??base
  const footer=[look.church,data.credit].filter(Boolean).join('  •  ')
  const area=useRef<HTMLDivElement>(null)
  const words=useRef<HTMLDivElement>(null)
  const cues=!!(data.top || data.bottom || data.chord)
  useLayoutEffect(()=>{
    const box=area.current, text=words.current
    if(!box || !text || !data.text)return
    function fit(){
      if(!box || !text || !box.clientHeight)return
      // Measure wrapped lines in the actual projection font, including space for chords.
      let low=0, high=Math.min(box.clientWidth*.078,box.clientHeight*.153)*look.size/100
      for(let i=0;i<10;i++){
        const size=(low+high)/2
        text.style.fontSize=size+'px'
        if(box.scrollHeight>box.clientHeight || text.scrollWidth>box.clientWidth)high=size
        else low=size
      }
      text.style.fontSize=low+'px'
    }
    fit()
    const observer=new ResizeObserver(fit)
    observer.observe(box)
    document.fonts.addEventListener('loadingdone',fit)
    return ()=>{
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone',fit)
    }
  },[data.text,data.blank,data.chord,cues,look.font,look.caps,look.spacing,look.weight,look.size,look.align,look.position])
  if(data.blank)return null
  return <div className="slide-face" style={{paddingInline:look.margin+'%',color:look.color,
    textShadow:look.shadow?'0 .16cqh .8cqh #000b':'none',
    gridTemplateRows:(cues?'16%':look.logo?look.logoSize+3+'%':'7%')+' minmax(0,1fr) '+(cues?'16%':footer?'14%':'7%')}}>
    <Backdrop look={look}/>
    <div className="slide-meta">{data.top}</div>
    {look.logo&&<img className="slide-logo" src={look.logo} alt="" style={{height:look.logoSize+'cqh',[look.corner]:'3%',top:'1.5cqh'}}/>}
    <div ref={area} className="slide-area" style={{justifyContent:'safe '+look.position}}>{data.chord&&<strong style={{fontSize:data.text?'14cqh':'29cqh'}}>{data.chord}</strong>}
      <div ref={words} className="slide-lyrics" style={{fontFamily:fonts[look.font],fontWeight:look.weight,lineHeight:look.spacing/100,textAlign:look.align,textTransform:look.caps?'uppercase':'none'}}>{data.text}</div>
    </div>
    <div className="slide-meta">{data.bottom}{footer&&<div className="slide-credit" style={{color:look.color,fontSize:Math.min(3,380/footer.length)+'cqh'}}>{footer}</div>}</div>
  </div>
}
