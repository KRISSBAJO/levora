import {useState} from 'react'
import type {LiveAction,LiveState} from './stageLogic'
import {cues,tonal,type Cue,type Timing,type Sax} from './director'
import './director.css'

const times={now:'Now',beat:'Next beat',bar:'Next bar',section:'Section end'}
export function BandDirector({state,dispatch,chord,following}:{state:LiveState;dispatch:(a:LiveAction)=>void;chord?:string;following?:boolean}){
  const [when,timing]=useState<Timing>('bar')
  const [sax,voice]=useState<Sax>('alto')
  const [more,expand]=useState(false)
  const d=state.director
  const ready=state.transport==='playing'&&!state.locked&&state.activeEvent!=='ending'
  function button(cue:Cue){
    const active=cue===d?.active?.cue||cue===d?.rhythm||(cue==='vamp'&&d?.vamp)
    const queued=d?.pending?.cue===cue
    const reason=!ready?'Start playback and unlock to direct':following&&['up','down','home'].includes(cue)?'Following live chords':tonal(cue)&&!chord?'Needs a chord chart or live chord':
      (cue==='highlife'||cue==='woro')&&state.timeSignature!=='4/4'?'Requires 4/4':''
    return <button key={cue} type="button" disabled={!!reason} title={reason||(cue==='grand'?'Ends on a bar boundary':cues[cue])}
      aria-pressed={!!active} data-queued={queued} onClick={()=>dispatch({type:'direct',command:{cue,when,sax}})}>
      {cue==='vamp'&&active?'Release vamp':cues[cue]}</button>
  }
  return <section className="director" aria-label="Live Band Director" onKeyDown={e=>{if(e.target instanceof HTMLSelectElement&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.stopPropagation()}}>
    <div><strong>Band Director</strong>
      <select aria-label="Cue timing" value={when} onChange={e=>timing(e.target.value as Timing)}>
        {Object.entries(times).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
      {(['horns','sax','fire','hit'] as Cue[]).map(button)}
      <button aria-expanded={more} onClick={()=>expand(!more)}>{more?'Less −':'More cues +'}</button>
      <output aria-live="polite">{[state.locked?'Locked':state.transport!=='playing'?'Press Play to cue':chord||'No chord',
        d?.rhythm&&cues[d.rhythm],d?.shift?'Key '+(d.shift>0?'+':'')+d.shift:'',d?.vamp&&'Vamp',
        d?.active&&cues[d.active.cue],d?.pending&&cues[d.pending.cue]+' · '+times[d.pending.when]].filter(Boolean).join('  /  ')}</output>
      {d?.pending&&<button disabled={state.locked} onClick={()=>dispatch({type:'cancelCue'})}>Cancel cue</button>}
    </div>
    {more&&<>
      <div><label>Sax <select aria-label="Sax voice" value={sax} onChange={e=>voice(e.target.value as Sax)}>
        <option value="alto">Alto</option><option value="tenor">Tenor</option><option value="soprano">Soprano</option></select></label>
        {(Object.keys(cues) as Cue[]).slice(4,13).map(button)}</div>
      <div>{(Object.keys(cues) as Cue[]).slice(13).map(button)}</div>
      <small>Solos and responses last one bar. Congregation drops the band for one bar. Fire up sets intensity to 5.
      Groove, key and vamp stay until changed or stopped. Grand ending starts on a downbeat.</small>
    </>}
  </section>
}
