import {Congregation} from '../display/Congregation'
import {locate} from '../display/frame'
import {ScoreEditor} from './ScoreEditor'
import {carols,christmasArrangement,christmasPlan,upgradeCarol} from './christmas'
import {createSetlist,songItem} from '@shared/setlist'
import {SessionDesk} from '../band/SessionDesk'
import {produce,styles,keys,sections,length as standardBars} from './production'
import {SongAnalysis} from './SongReview'
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_BAND, ENSEMBLES, drumsFor, KEYS_SOUNDS, type BandSettings, type KeysSound } from '@shared/band/settings'
import { INSTRUMENTS } from '@shared/kit'
import { badChords,parseChordLine,transposeLine } from '@shared/band/harmony'
import { createSong,newSection } from '@shared/setlist'
import { stepsPerBar,type Groove } from '@shared/groove'
import { useEngineStatus,usePerformance,usePreviewPlaying,useLiveState,useGrooves } from '../audio/PerformanceContext'
import { useLibrary } from '../setlist/LibraryContext'
import { useSettings } from '../settings/SettingsContext'
import { bridge } from '../bridge'
import { setEditGroove } from '../groove/selection'
import { generate,extract,sources } from './arranger'
import { Icon } from '../components/Icon'
import './arranger.css'

type Session=NonNullable<ReturnType<typeof usePerformance>>
const initial=sources.find(s=>s.id==='builtin:nigerian-fast-praise')!
const initialBand:BandSettings={...DEFAULT_BAND,arrangement:'everyone',vamp:'C | G | Am | F',
  keys:{on:true,sound:'piano',padUnder:false},bass:{on:true,style:'follow'},
  organ:{...DEFAULT_BAND.organ,on:true},percussion:{on:true,ensemble:'nigerian',drums:drumsFor('nigerian')}}
const christmasAudio=import.meta.glob('./christmas/*.mp3',{eager:true,query:'?url',import:'default'}) as Record<string,string>
const vault='levora.arrangements.v1'
type Draft={groove:Groove;band:BandSettings;level:number;songId:string;part:'mainA'|'mainB'}
function readDrafts():Draft[]{
  try{return JSON.parse(localStorage.getItem(vault)||'[]').map((d:Draft)=>({...d,groove:upgradeCarol(d.groove)}))}catch{return []}
}
export function ArrangerButton(){
  const perf=usePerformance()
  return <button className="tool lit" disabled={!perf} onClick={()=>{window.location.hash='/beat-band'}}><Icon name="spark" size={16}/> Beat &amp; band</button>
}
let working:(Omit<Draft,'songId'>&{saved?:string;seed:number;style:number;home:string})|undefined
export function BandPage(){
  const perf=usePerformance()
  return perf?<Arranger perf={perf}/>:<p>Preparing instruments…</p>
}
function Arranger({perf}:{perf:Session}){
  const {controller,preview}=perf
  const recording=useRef<HTMLAudioElement>(null)
  const studio=useEngineStatus(perf.engine)?.studio
  const stage=useLiveState(controller)
  const active=usePreviewPlaying()
  const live=stage.transport!=='stopped'||stage.locked
  const {refreshGrooves}=useGrooves()
  const library=useLibrary()
  const {update}=useSettings()

  const [base,setBase]=useState(initial)
  const [dock,setDock]=useState<HTMLDivElement|null>(null)
  const [seed,setSeed]=useState(working?.seed??1)
  const [g,setG]=useState(()=>working?.groove??generate(initial,1,3))
  const [band,setBand]=useState(working?.band??initialBand)
  const [level,setLevel]=useState(working?.level??3)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [drafts,setDrafts]=useState(readDrafts)

  const [harmony,setHarmony]=useState(0)
  const [manual,setManual]=useState(false)
  const [part,setPart]=useState<'mainA'|'mainB'>(working?.part??'mainA')
  const saved:string|undefined=drafts.find(d=>d.groove===g&&d.band===band&&d.level===level&&d.part===part)?.songId??(working?.groove===g&&working.band===band&&working.level===level&&working.part===part?working.saved:undefined)
  
  const [style,setStyle]=useState(working?.style??0)
  const [home,setHome]=useState(working?.home??"D")
  const [editSection,setEditSection]=useState(1)
  const [loop,setLoop]=useState(false)
  const [pulse,setPulse]=useState(0)
  const [cursor,setCursor]=useState(0)
  const full=band.production===true
  useEffect(()=>{if(live||active)recording.current?.pause()},[live,active])
  const carol=full?carols.find(c=>g.description==='Christmas / '+c.id):undefined
  const plan=full?(carol?christmasPlan(carol,band.vamp):sections(band.vamp)):undefined
  const loopSection=carol&&loop?editSection:undefined
  const totalBars=plan?.reduce((a,b)=>a+b.bars,0)??standardBars
  const displayBar=locate(plan??[],cursor)
  const sequence=plan?.map(s=>({...s,feel:undefined,intensity:Math.max(1,Math.min(5,s.intensity!+level-3)),transition:s.transition==="none"?undefined:s.transition}))
  useEffect(()=>{if(!active||!full)return;const timer=setInterval(()=>{const pos=preview.position();setCursor((pos?.bar??0)%totalBars);setPulse(Math.floor((pos?.step??0)/g.stepsPerBeat)+1)},70);return ()=>clearInterval(timer)},[active,full,preview])
  const invalid=!!(full&&(band.vamp.split("|").length!==totalBars||band.vamp.split("|").some(s=>!s.trim())))||badChords(band.vamp).length>0||!parseChordLine(band.vamp).flat().length
  const pattern=g.parts[part]!
  const width=stepsPerBar(g)
  useEffect(()=>()=>preview.stop(),[preview])
  useEffect(()=>{working={groove:g,band,part,level,saved,seed,style,home}},[g,band,part,level,saved,seed,style,home])
  useEffect(()=>{
    if(active){
      if(g.bpm<30||g.bpm>260){preview.stop();return}
      if(live||invalid)preview.stop()
      else preview.update({groove:g,part:full?"mainA":part,bpm:g.bpm,intensity:level,band,loopSection,sections:sequence})
    }
  },[active,g,part,band,level,preview,live,invalid,loopSection])
  function reset(next:Groove){
    recording.current?.pause()
    preview.stop();setCursor(0);setEditSection(1);setLoop(false);setBand(b=>b.production?initialBand:b);setG(next);setPart('mainA');setNotice('')
  }
  async function analyze(file:File){
    preview.stop();setBusy(true);setNotice('Listening for drum hits…')
    try{
      if(file.size>16*1024*1024)throw Error('Choose a short loop under 16 MB.')
      const context=new OfflineAudioContext(1,1,22050)
      const audio=await context.decodeAudioData(await file.arrayBuffer())
      const data=audio.getChannelData(0).slice(0,22050*16)
      const next=extract(data,audio.sampleRate,manual?g.bpm:undefined)
      next.name=file.name.replace(/\.[^.]+$/,'').slice(0,55)
      reset(next)
      setNotice('Estimated '+next.bpm+' BPM · '+next.parts.mainA!.bars+' bars. Check the grid and enter your chords.')
    }catch(e){setNotice(e instanceof Error?e.message:'Could not read audio.')}
    finally{setBusy(false)}
  }
  async function saveChristmas(){
    preview.stop()
    setBusy(true)
    try{
      const next=readDrafts()
      const set=createSetlist('','Christmas • Choir rehearsal')
      for(const c of carols){
        const {band,groove,song}=christmasArrangement(c)
        const existing=next.find(d=>d.groove.name===c.title&&!d.groove.score&&d.groove.description===groove.description&&library.songs.some(s=>s.id===d.songId))
        if(existing){set.items.push(songItem(existing.songId));continue}
        const stored=await bridge.saveGroove({...groove,id:''})
        song.grooves[song.feel]=stored.id
        const item=await library.save('song',song)
        set.items.push(songItem(item.id))
        next.push({band,groove:stored,part:'mainA',songId:item.id,level:3})
        localStorage.setItem(vault,JSON.stringify(next))
        setDrafts([...next])
      }
      if(!library.setlists.some(s=>s.name===set.name&&s.items.length===set.items.length&&s.items.every((x,i)=>x.songId===set.items[i].songId)))
        await library.save('setlist',set)
      await refreshGrooves()
      setNotice('Six Christmas arrangements saved. Choose a title above or open Christmas • Choir rehearsal in Setlists.')
    }catch(e){setNotice(String(e))}
    finally{setBusy(false)}
  }
  function chooseCarol(id:string){
    const c=carols.find(c=>c.id===id)
    if(!c)return
    const draft=drafts.find(d=>d.groove.name===c.title&&!d.groove.score&&d.groove.description==='Christmas / '+id)??christmasArrangement(c)
    reset(draft.groove);setBand(draft.band);setLevel(3);setHome(c.key.replace(/m$/,''))
    setNotice(c.title+' · '+c.key+' · '+draft.groove.timeSignature+' · instrumental rehearsal arrangement')
  }
  async function save(){
    preview.stop();setBusy(true)
    try{
      const copy=structuredClone(g)
      // Live Stage selects A at 1–3 and B at 4–5. Preserve the auditioned part.
      if (!full && (level>=4)!==(part==='mainB')) [copy.parts.mainA,copy.parts.mainB]=[copy.parts.mainB,copy.parts.mainA]
      if(parseChordLine(band.vamp).length>1024)throw Error('Select a shorter chart (maximum 1,024 bars).')
      const groove=await bridge.saveGroove({...copy,id:''})
      await refreshGrooves()
      setEditGroove(groove.id)
      const song=createSong('',groove.name)
      if(carol)song.key=carol.key
      song.bpm=g.bpm;song.feel=g.feel;song.timeSignature=g.timeSignature;song.intensity=sequence?.[0].intensity??level
      song.grooves[g.feel]=groove.id
      const bars=parseChordLine(band.vamp).length
      const lines=band.vamp.split('|').map(s=>s.trim()).filter(Boolean)
      song.sections=plan?plan.map((s,i)=>({...s,intensity:sequence![i].intensity})):bars<=4?[{...newSection('Vamp',Math.min(64,bars*pattern.bars)),chords:band.vamp,hold:true}]:
        Array.from({length:Math.ceil(lines.length/16)},(_,i)=>{
          const chunk=lines.slice(i*16,i*16+16)
          return {...newSection('Bars '+(i*16+1)+'–'+(i*16+chunk.length),chunk.length),chords:chunk.join(' | ')}
        })
      const savedSong=await library.save('song',song)
      const next=[{groove:g,band,level,part,songId:savedSong.id},...drafts]
      localStorage.setItem(vault,JSON.stringify(next))
      setDrafts(next);
      setNotice('Saved to My songs and Groove Library. Loading on stage replaces the current song and global band settings.')
    }catch(e){setNotice(String(e))}
    finally{setBusy(false)}
  }
  return <div className="band-work"><section aria-label="Beat and band workspace" className="arranger" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){recording.current?.pause();preview.stop();perf.engine.panic()}}}>
    <header><div><button className="arr-back" onClick={()=>{window.location.hash="/drum-studio"}}>← Back to Drum Studio</button><h2>Beat &amp; Band</h2></div>
      <Congregation dock={dock} frame={{title:g.name||'Levora',chart:carol?.title??g.name,labels:plan?.map(s=>s.name)??['Song'],
        lengths:plan?.map(s=>s.bars)??[standardBars],beatRate:g.bpm*(g.timeSignature.endsWith('/8')?3:1),
        bpm:g.bpm,beat:active?pulse:0,meter:width/g.stepsPerBeat,next:loop?'Repeat':plan?.[displayBar.index+1]?.name??'End',
        chord:band.vamp.split('|')[cursor]?.trim()??'',...displayBar,bars:plan?.[displayBar.index]?.bars??1}}/>
      <select aria-label="Saved arrangements" value="" onChange={e=>{const d=drafts[Number(e.target.value)];if(d){reset(d.groove);setBand(d.band);setLevel(d.level);setPart(d.part);const c=carols.find(x=>d.groove.description==='Christmas / '+x.id);if(c)setHome(c.key.replace(/m$/,''))}}}>
        <option value="" disabled>Saved arrangements ({drafts.length})</option>
        {drafts.map((d,i)=><option key={d.songId} value={i}>{d.groove.name}</option>)}
      </select></header>
    <div className="arr-band" style={{marginTop:16}}>
      <small>Christmas collection</small>
      <select aria-label="Christmas arrangement" disabled={busy||live} value={carol?.id??''} onChange={e=>chooseCarol(e.target.value)}>
        <option value="" disabled>Choose a carol</option>
        {carols.map(c=><option key={c.id} value={c.id}>{c.title} · {c.key} · {c.bpm} BPM</option>)}
      </select>
      <button className="tool" disabled={live||busy||!library.loaded} onClick={()=>void saveChristmas()}>Save Christmas set</button>
      {carol&&<audio ref={recording} key={carol.id} controls preload="metadata" aria-label="Christmas rehearsal MP3" src={christmasAudio['./christmas/'+carol.id+'.mp3']} onPlay={e=>{if(live)e.currentTarget.pause();else preview.stop()}}/>}
      {carol&&<a className="tool" download={carol.id+'.mp3'} href={christmasAudio['./christmas/'+carol.id+'.mp3']}>Download rehearsal MP3</a>}
    </div>
    {carol&&plan&&<fieldset style={{margin:0}} disabled={live||busy}><ScoreEditor key={carol.id} g={g} change={setG} sections={plan} index={editSection} select={setEditSection} loop={loop} toggle={()=>setLoop(!loop)} band={band} updateBand={setBand} cursor={cursor} playing={active}/></fieldset>}
    <SongAnalysis active={active} live={live||busy} stop={()=>preview.stop()} onApply={(next,line,bpm)=>{
      reset({...next,bpm})
      setBand({...band,production:false,vamp:line})
    }}/>
    <fieldset disabled={busy||live}>
      <div className="producer">
        <h3>Full band · Instrumental</h3>
        <div className="arr-band">
          <select aria-label="Production style" value={style} onChange={e=>setStyle(Number(e.target.value))}>{styles.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select>
          <select aria-label="Production key" value={home} onChange={e=>setHome(e.target.value)}>{keys.map(k=><option key={k}>{k}</option>)}</select>
          <button className="tool lit" onClick={()=>{
            const take=produce(style,home,seed+1)
            reset(take.g);setBand(take.band);setLevel(3);setSeed(seed+1)
            setNotice('Preview the full arrangement or save a copy to load on stage.')
          }}>Generate full band</button>
          <span>{totalBars} bars · {plan?.length??9} sections · {studio==='ready'?'Studio samples ready':studio==='fallback'?'Synth fallback':'Loading samples…'}</span>
        </div>
        {plan&&<><div className="arr-band">{plan.map((s,i)=>{
          const from=plan.slice(0,i).reduce((n,x)=>n+x.bars,0)
          return <span key={i} data-now={cursor>=from&&cursor<from+s.bars}>{s.name} {s.bars} {i<plan.length-1?' / ':''}</span>
        })}</div></>}
      </div>
      <details open={!full}><summary>Single groove &amp; audio loop</summary><div className="arr-columns">
        <div><h3>01 / Generate</h3>
          <select aria-label="Starting groove" value={base.id} onChange={e=>setBase(sources.find(s=>s.id===e.target.value)!)}>
            {sources.map(s=><option key={s.id} value={s.id}>{s.name} · {s.bpm} BPM</option>)}
          </select>
          <button className="tool" onClick={()=>{setSeed(seed+1);reset(generate(base,seed+1,level))}}>Generate variation</button>
          <p>Uses patterns from Levora’s groove library.</p>
        </div>
        <div><h3>Or extract from audio</h3>
          <input aria-label="Extract rhythm" type="file" accept="audio/*" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void analyze(f)}}/>
          <label><input type="checkbox" checked={manual} onChange={e=>setManual(e.target.checked)}/> Use my BPM for analysis</label>
          <p>Use a 4/4 drum loop starting on beat one. Estimates the dominant hit per step for up to four bars. Chords are manual.</p>
        </div>
      </div>
      </details><div className="arr-title"><input aria-label="Arrangement title" value={g.name} onChange={e=>setG({...g,name:e.target.value})}/>
        <label>BPM <input type="number" min="30" max="260" value={g.bpm||''} onChange={e=>setG({...g,bpm:Number(e.target.value)})}/></label>
        <label>Intensity {level}<input type="range" min="1" max="5" value={level} onChange={e=>setLevel(Number(e.target.value))}/></label>
        {(['mainA','mainB'] as const).map(p=><button key={p} className="tool" aria-pressed={part===p} onClick={()=>setPart(p)}>{p==='mainA'?'A':'B'}</button>)}
      </div>
      {full&&<small>Edit rhythm · A for lower intensity, B for builds and choruses</small>}
      <div className="arr-grid">{pattern.tracks.map((track,i)=><div key={i} style={{gridTemplateColumns:'96px repeat('+track.steps.length+',minmax(13px,1fr))'}}>
        <span>{INSTRUMENTS.find(s=>s.id===track.instrument)?.name ?? track.instrument}</span>{track.steps.map((v,j)=><button key={j} aria-pressed={!!v} aria-label={track.instrument+' step '+(j+1)} style={{opacity:v ? .45+.55*v : 1,borderLeft:j%width===0?'2px solid var(--accent)':undefined}} onClick={()=>{
          const next=structuredClone(g);next.parts[part]!.tracks[i].steps[j]=v?0:.8;setG(next)
        }}/>)}
      </div>)}</div>
      <h3>02 / Band &amp; harmony</h3>
      <div className="arr-band">
        {(['keys','organ','bass','percussion'] as const).map(id=><button key={id} className="tool capitalize" aria-pressed={band[id].on} onClick={()=>setBand({...band,[id]:{...band[id],on:!band[id].on}})}>{id==='percussion'?'African percussion':id}</button>)}
        <select aria-label="Keyboard voice" value={band.keys.sound} onChange={e=>setBand({...band,keys:{...band.keys,on:true,sound:e.target.value as KeysSound}})}>
          {KEYS_SOUNDS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="tool" aria-pressed={band.keys.padUnder} onClick={()=>setBand({...band,keys:{...band.keys,on:true,padUnder:!band.keys.padUnder}})}>Layer pad</button>
      </div>
      <div className="arr-band">
        <button className="tool" onClick={()=>{
          const progressions=['C | G | Am | F','C | F | G | C','Am7 | Fmaj7 | C | G','C | Am7 | Dm7 | G7','C | G | F | C | Dm7 | G7 | C | C']
          const next=(harmony+1)%progressions.length
          setHarmony(next);setBand({...band,vamp:progressions[next]})
        }} disabled={full}>Suggest chords</button>
        {[-1,1].map(n=><button key={n} className="tool" disabled={invalid} onClick={()=>setBand({...band,vamp:transposeLine(band.vamp,n)})}>{n>0?'+1':'−1'} semitone</button>)}
        <select aria-label="Percussion ensemble" value={band.percussion.ensemble} onChange={e=>{
          const ensemble=e.target.value as BandSettings['percussion']['ensemble']
          setBand({...band,percussion:{on:true,ensemble,drums:drumsFor(ensemble)}})
        }}>{ENSEMBLES.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </div>
      <SessionDesk band={band}/>
      <label>Chords <input aria-label="Chord progression" value={band.vamp} maxLength={12000} onChange={e=>setBand({...band,vamp:e.target.value})}/> One bar per |</label>
    </fieldset>
    <footer><p role="status">{live?'Stop playback and unlock Live Stage to arrange.':invalid&&full?'Keep '+totalBars+' valid bars in the chart.':invalid?'Enter valid chords such as C | Am | F | G.':notice||'Preview only. Loading on stage replaces the current song and global band settings.'}</p>
      <button className="tool lit" disabled={!active&&(busy||live||invalid||g.bpm<30||g.bpm>260)} onClick={()=>active?preview.stop():void preview.play({groove:g,part:full?"mainA":part,bpm:g.bpm,intensity:level,band,loopSection,sections:sequence}).catch(e=>{preview.stop();setNotice(String(e))})}>{active?'Stop preview':loopSection!==undefined?'Play section':'Preview band'}</button>
      <button className="tool" disabled={busy||live||invalid||!g.name.trim()||g.bpm<30||g.bpm>260} onClick={()=>void save()}>Save copy</button>
      {saved&&<button className="tool" disabled={live||busy} onClick={async()=>{preview.stop();try{await update({band,stageSetlistId:'song:'+saved,stageSetlistIndex:0});window.location.hash='/live-stage'}catch(e){setNotice(String(e))}}}>Load on stage</button>}
    </footer>
  </section><div ref={setDock} className="screen-dock"/></div>
}
