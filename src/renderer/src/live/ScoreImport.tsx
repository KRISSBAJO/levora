import {useRef,useState} from 'react'
import {parseChord} from '@shared/band/harmony'
import {useGrooves} from '../audio/PerformanceContext'
import {readHymn,pulses,type Hymn} from './readHymn'
import {saveHymn} from './repertoire'
import './scoreImport.css'

export function ScoreImport({locked,onLoad}:{locked:boolean;onLoad:(id:string,title:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [passes,setPasses]=useState(0)
  const [source,setSource]=useState<Uint8Array>()
  const [score,setScore]=useState<Hymn>()
  const [parts,setParts]=useState<string[]>([])
  const [error,setError]=useState('')
  const [chart,setChart]=useState('')
  const {refreshGrooves}=useGrooves()
  function load(bytes:Uint8Array,title:string){
    const {hymn,parts}=readHymn(bytes,title)
    setSource(bytes);setScore(hymn);setParts(parts);setChart(hymn.chords.join(' | '))
  }
  async function save(){
    if(!score||locked)return
    try{
      const chords=chart.split('|').map(s=>s.trim().replace(/\s+/g,' '))
      if(!score.title.trim())throw Error('Enter a title.')
      if(chords.length!==score.bars.length)throw Error('Use one bar per | separator. Expected '+score.bars.length+' bars.')
      for(const [i,bar] of chords.entries()){
        const names=bar.split(' ')
        if((names.length!==1&&names.length!==pulses(score.meter))||names.some(n=>!parseChord(n)))throw Error('Check bar '+(i+1)+'. Enter one chord or one for each pulse.')
      }
      const h={...score,title:score.title.trim(),chords}
      if(passes){
        if(score.meter!=='4/4'||score.bars.length>32||!Number.isInteger(passes)||passes<1||passes>16)throw Error('Use 1–16 passes of a 4/4 chorus up to 32 bars.')
        const indices=Array.from({length:passes},(_,i)=>i)
        h.highlife=true
        h.names=indices.map(i=>'Chorus '+(i+1))
        h.sizes=indices.map(()=>score.bars.length)
        h.words=indices.map(()=>score.words.map((w,i)=>w.trim()?'@'+(i+1)+'.1 '+w.trim():'').filter(Boolean).join('\n'))
        h.bars=indices.flatMap(()=>score.bars)
        h.chords=indices.flatMap(()=>chords)
      }
      const id=saveHymn(h)
      await refreshGrooves()
      onLoad(id,h.title);dialog.current?.close()
    }catch(e){setError((e as Error).message)}
  }
  return <>
    <button type="button" disabled={locked} onClick={()=>dialog.current?.showModal()}>Import score</button>
    <dialog className="score-import" aria-label="Import hymn score" ref={dialog}
      onKeyDown={e=>e.stopPropagation()} onClose={()=>{setScore(undefined);setSource(undefined);setError('');setPasses(0)}}>
      <form onSubmit={e=>{e.preventDefault();void save()}}>
        <h2>Import hymn score</h2>
        <p>Choose MIDI or uncompressed MusicXML. Use concert pitch and write out repeats. The band follows one tempo.</p>
        <input aria-label="Score file" type="file" accept=".mid,.midi,.xml,.musicxml" onChange={async e=>{
          const file=e.target.files?.[0]
          if(!file)return
          e.target.value='';setScore(undefined);setError('');setPasses(0)
          try{
            if(file.size>2000000)throw Error('Use a score under 2 MB.')
            load(new Uint8Array(await file.arrayBuffer()),file.name.replace(/\.[^.]+$/,''))
          }catch(err){setError((err as Error).message)}
        }}/>
        {score&&<>
          <div className="score-fields">
            <label>Song title<input required maxLength={90} value={score.title} onChange={e=>setScore({...score,title:e.target.value})}/></label>
            <label>Pulse BPM<input type="number" required min={30} max={260} value={score.bpm||''} onChange={e=>setScore({...score,bpm:Number(e.target.value)})}/></label>
          </div>
          <label>Melody<select onChange={e=>{
            try{setScore({...score,bars:readHymn(source!,score.title,e.target.value).hymn.bars});setError('')}
            catch(err){setError((err as Error).message)}
          }}><option value="">Highest note at each onset</option>{parts.map(p=><option key={p}>{p}</option>)}</select></label>
          <strong>{score.meter} · {pulses(score.meter)} pulses per bar · {score.bars.length} bars · {score.words.filter(w=>w.trim()).length} bars with lyrics</strong>
          <label>Review chords<textarea rows={4} value={chart} onChange={e=>setChart(e.target.value)}/></label>
          {score.meter==='4/4'&&score.bars.length<=32&&<label>Arrangement<select value={passes} onChange={e=>setPasses(Number(e.target.value))}>
            <option value={0}>Hymn with intro and outro</option>
            {Array.from({length:16},(_,i)=><option key={i} value={i+1}>Highlife chorus × {i+1}</option>)}
          </select></label>}
          <p>Separate bars with | and use one chord per bar or per pulse. {passes?'Piano lead and full band, no recorded vocals. Saved under African.':'Levora adds an intro and outro. Review words in Lyrics.'}</p>
        </>}
        {error&&<p role="alert">{error}</p>}
        <footer><button type="button" onClick={()=>dialog.current?.close()}>Cancel</button>
          <button type="submit" disabled={locked||!score}>Save locally &amp; load</button></footer>
      </form>
    </dialog>
  </>
}
