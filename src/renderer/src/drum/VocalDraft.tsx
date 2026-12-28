import {useState,useEffect,useRef} from 'react'
import {parseChord,noteName} from '@shared/band/harmony'
import {useGrooves} from '../audio/PerformanceContext'
import {bridge} from '../bridge'
import {saveHymn} from '../live/repertoire'
import type {Hymn} from '../live/readHymn'
import {rate,type Analysis} from './chordAnalysis'
import {vocalBars,vocalWords} from './vocalScore'

async function resample(samples:Float32Array,hz:number){
  const ctx=new OfflineAudioContext(1,Math.ceil(samples.length*hz/rate),hz)
  const source=ctx.createBufferSource()
  source.buffer=ctx.createBuffer(1,samples.length,rate)
  source.buffer.getChannelData(0).set(samples)
  source.connect(ctx.destination)
  source.start()
  return (await ctx.startRendering()).getChannelData(0)
}

export function VocalDraft({result,title,live}:{result:Analysis;title:string;live:boolean}){
  const {refreshGrooves}=useGrooves()
  const [bars,setBars]=useState<Hymn['bars']>([])
  const [words,setWords]=useState<string[]>([])
  const [index,select]=useState(0)
  const [name,rename]=useState(title+' (recording)')
  const [highlife,style]=useState(true)
  const [busy,setBusy]=useState(false)
  const [status,report]=useState('')
  const task=useRef<AbortController|null>(null)
  useEffect(()=>()=>task.current?.abort(),[])
  const {tracks,bpm,offset,chords}=result
  async function extract(){
    const {signal}=task.current=new AbortController()
    setBusy(true)
    report('Tracing the vocal melody locally...')
    try{
      const notes=await vocalBars(await resample(tracks.vocals,8000),bpm,offset,chords.length,signal)
      if(!notes.some(b=>b.length))throw Error('No clear melody detected. Try a recording with one clear lead singer.')
      setBars(notes)
      setWords(Array(notes.length).fill(''))
      if(bridge.transcribe){
        report('Drafting lyrics with local Whisper...')
        const mono=await resample(tracks.vocals,16000)
        signal.throwIfAborted()
        const parts=await bridge.transcribe(mono)
        signal.throwIfAborted()
        const lines=vocalWords(parts,bpm,offset,notes.length)
        setWords(lines)
        report(lines.some(Boolean)?'Review the notes, chords and words before saving.':'No words detected. Enter lyrics by bar below.')
      }else report('Melody ready. Automatic lyrics require Levora Desktop with Whisper. You can enter words below.')
    }catch(e){if(!signal.aborted)report(String(e))}
    finally{if(!signal.aborted)setBusy(false)}
  }
  async function save(){
    const bad=chords.findIndex(c=>!parseChord(c.name.trim()))
    if(bad>=0)return report('Correct the chord at bar '+(bad+1)+' above.')
    if(!name.trim()||!bars.some(b=>b.length))return report('Enter a title and at least one melody note.')
    try{
      saveHymn({title:name.trim(),highlife,meter:'4/4',bpm:Math.round(bpm),chords:chords.map(c=>c.name.trim()),bars,words})
      report('Saved to Live Stage under '+(highlife?'African':'Hymns')+' as '+name.trim()+'.')
      await refreshGrooves()
    }catch(e){report(String(e))}
  }
  return <section>
    <h3>Recording to Live Stage</h3>
    <p>Check the first beat and tempo above before extracting. Recalculating resets this draft. Best with one clear singer in steady 4/4. Choir harmonies can confuse pitch detection.</p>
    {!bars.length&&<button type="button" className="tool lit" disabled={busy||live||!chords.length||chords.length>512} onClick={extract}>Extract vocal melody {bridge.transcribe?'and lyrics':''}</button>}
    {chords.length>512&&<p>Split this recording into sections of up to 512 bars.</p>}
    <p role="status">{status}</p>
    {!!bars.length&&<fieldset disabled={live||busy}>
      <div className="arr-band">
        <label>Title <input maxLength={90} value={name} onChange={e=>rename(e.target.value)}/></label>
        <select aria-label="Band style" value={highlife?'highlife':'ballad'} onChange={e=>style(e.target.value==='highlife')}>
          <option value="highlife">African highlife</option><option value="ballad">Hymn ballad</option>
        </select>
        <label>Review bar <select value={index} onChange={e=>select(+e.target.value)}>
          {bars.map((b,i)=><option key={i} value={i}>{i+1} · {chords[i].name} · {b.length} notes</option>)}
        </select></label>
      </div>
      <div className="arr-band" style={{flexWrap:'wrap'}}>
        {bars[index].map((n,i)=><label key={i}>Beat {n.at+1}
          <select value={n.midi} onChange={e=>{
            const copy=bars.slice()
            copy[index]=bars[index].slice()
            if(e.target.value==='remove')copy[index].splice(i,1)
            else copy[index][i]={...n,midi:+e.target.value}
            setBars(copy)
          }}>
            {Array.from({length:73},(_,k)=>k+24).map(m=><option key={m} value={m}>{noteName(m%12)}{Math.floor(m/12)-1}</option>)}
            <option value="remove">Remove</option>
          </select>
        </label>)}
      </div>
      <label>Lyrics starting in this bar <input style={{width:'100%'}} value={words[index]} onChange={e=>setWords(words.map((w,i)=>i===index?e.target.value:w))}/></label>
      <p>Uses the chord chart above and a new band accompaniment with a two-bar intro and one-bar outro. The original recording stays separate.</p>
      <button className="tool lit" type="button" onClick={save}>Save full band to Live Stage</button>
    </fieldset>}
  </section>
}
