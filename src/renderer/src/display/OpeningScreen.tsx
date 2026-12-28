import {useEffect,useState} from 'react'
import {Cinema} from './Cinema'
import {clock,secondsLeft,type OpeningData} from './opening'

function Countdown({minutes,until}:{minutes:number;until?:number}){
  const [now,tick]=useState(Date.now)
  useEffect(()=>{
    if(!until)return
    tick(Date.now())
    const timer=setInterval(()=>tick(Date.now()),200)
    return ()=>clearInterval(timer)
  },[until])
  const left=until?secondsLeft(until,now):minutes*60
  // At zero the clock leaves and the welcome stays; only the operator starts the lyrics.
  return <div className="opening-clock" data-done={left===0||undefined}>
    <time>{clock(left)}</time>
    <i><b style={{transform:'scaleX('+Math.min(1,left/(minutes*60))+')'}}/></i>
  </div>
}
export function Opening({data,leaving=false,fps=60}:{data:OpeningData;leaving?:boolean;fps?:number}){
  return <div className={'opening'+(leaving?' leaving':'')} data-testid="opening">
    <Cinema scene={data.scene} fps={fps}/>
    <div className="opening-shade"/>
    <div className="opening-words" key={data.scene}>
      {data.logo&&<img src={data.logo} alt=""/>}
      {data.church&&<p className="opening-church">{data.church}</p>}
      {data.title&&<h1 style={{fontSize:Math.min(19,150/Math.max(7,data.title.length))+'cqw'}} aria-label={data.title}>
        {data.title.split(' ').map((word,i)=><span key={i+word} aria-hidden="true" style={{animationDelay:.9+i*.22+'s'}}>{word}</span>)}
      </h1>}
      {data.minutes>0&&<Countdown minutes={data.minutes} until={data.until}/>}
    </div>
  </div>
}
