import {drawn,type Look} from './looks'
import {Cinema} from './Cinema'
import './looks.css'

export function Backdrop({look,thumbnail=false}:{look:Look;thumbnail?:boolean}){
  if(drawn(look.theme))return <div aria-hidden="true" className="scene">
    <Cinema scene={look.theme} speed={look.speed/100} paused={look.paused} fps={thumbnail?15:60}/>
    {!thumbnail&&<span style={{opacity:look.dim/100}}/>}
  </div>
  return <div aria-hidden="true" className={'scene scene-'+look.theme}
    style={{backgroundImage:look.theme==='Photo'&&look.photo?'url("'+look.photo+'")':undefined,backgroundSize:look.fit}}>
    {!thumbnail&&<span style={{opacity:look.dim/100}}/>}
  </div>
}
