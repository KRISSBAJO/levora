import {useState} from 'react'
import {cinematics,isMotion,motions} from './looks'
import {Cinema} from './Cinema'
import {Opening} from './OpeningScreen'
import {countdowns,messages,moods,type OpeningChoice} from './opening'

/**
 * Choose the screen people see before the first lyric. It covers the stage but
 * never the toolbar, so Panic stays under the operator's finger, and every
 * stage key except Space (which presses the focused button) keeps working.
 */
export function DisplayGallery({choice,change,church,logo,setChurch,behind,setBehind,monitors,target,aim,connected,start,skip,close}:{
  choice:OpeningChoice;change:(v:OpeningChoice)=>void;church:string;logo?:string;setChurch:(v:string)=>void
  behind:boolean;setBehind:(v:boolean)=>void
  monitors:{id:number;name:string}[];target?:number;aim:(id:number)=>void
  connected:boolean;start:()=>void;skip:()=>void;close:()=>void
}){
  const [set,showSet]=useState(isMotion(choice.scene)?'Motion':'Cinematic')
  return <section className="gallery" role="dialog" aria-label="Choose a display" onKeyDown={e=>{if(e.key===' ')e.stopPropagation()}}>
    <header>
      <div><h2>Choose your display</h2><p>{connected?'Send a new welcome screen to the room.':'This is what the room sees until you take the first song live.'}</p></div>
      <button className="gallery-close" onClick={close} aria-label="Close display chooser">Close</button>
    </header>
    <div className="gallery-body">
      <div className="gallery-stage">
        <div className="gallery-screen"><Opening data={{...choice,church,logo}} fps={30}/></div>
        <div className="gallery-fields">
          <label>Message
            <input value={choice.title} maxLength={60} placeholder="No message" onChange={e=>change({...choice,title:e.target.value})}/>
          </label>
          <label>Church name<input value={church} maxLength={60} placeholder="Optional" onChange={e=>setChurch(e.target.value)}/></label>
        </div>
        <div className="gallery-chips" role="group" aria-label="Ready-made messages">
          {messages.map(m=><button key={m} aria-pressed={choice.title===m} onClick={()=>change({...choice,title:m})}>{m}</button>)}
        </div>
        <div className="gallery-chips" role="group" aria-label="Countdown"><span>Countdown</span>
          {countdowns.map(n=><button key={n} aria-pressed={choice.minutes===n} onClick={()=>change({...choice,minutes:n})}>{n?n+' min':'Off'}</button>)}
        </div>
      </div>
      <div>
      <div className="gallery-chips gallery-sets" role="group" aria-label="Kinds of display">
        {(['Cinematic','Motion'] as const).map(name=><button key={name} aria-pressed={set===name} onClick={()=>showSet(name)}>{name} · {name==='Motion'?motions.length:cinematics.length}</button>)}
      </div>
      <div className="gallery-wall" role="group" aria-label="Displays">
        {(set==='Motion'?motions:cinematics).map(scene=><button key={scene} aria-pressed={choice.scene===scene} onClick={()=>change({...choice,scene})} onDoubleClick={start}>
          <Cinema scene={scene} fps={15}/><span><strong>{scene}</strong>{moods[scene]}</span>
        </button>)}
      </div>
      </div>
    </div>
    <footer>
      {monitors.length>0&&!connected&&<select aria-label="Send to monitor" value={target} onChange={e=>aim(+e.target.value)}>
        {monitors.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </select>}
      <label><input type="checkbox" checked={behind} onChange={e=>setBehind(e.target.checked)}/>Keep it behind the lyrics</label>
      {!connected&&<button onClick={skip}>Start with a black screen</button>}
      <button className="gallery-go" onClick={start}>{connected?'Show on screen':'Open the display'}</button>
    </footer>
  </section>
}
