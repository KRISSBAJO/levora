import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { DEFAULT_BAND, drumsFor, type BandSettings } from '@shared/band/settings'
import { parseChordLine, transposeLine } from '@shared/band/harmony'
import { createSetlist, createSong, newSection, songItem } from '@shared/setlist'
import { GENRES, stepsPerBar, type GenreId, type Groove } from '@shared/groove'
import { useEngineStatus, useGrooves, useLiveState, usePerformance, usePreviewPlaying } from '../audio/PerformanceContext'
import { BandIcon } from '../band/BandIcon'
import { Choices, More } from '../band/parts'
import { bridge } from '../bridge'
import { Icon, type IconName } from '../components/Icon'
import { Loader } from '../components/Loader'
import { Congregation } from '../display/Congregation'
import { locate } from '../display/frame'
import { setEditGroove } from '../groove/selection'
import { styleArt } from '../groove/styleArt'
import { Knob } from '../mixer/controls'
import { generated } from '../pages/AiStudio'
import { useLibrary } from '../setlist/LibraryContext'
import { useSettings } from '../settings/SettingsContext'
import art from '../assets/sounds.webp'
import { BandPlayers } from './BandPlayers'
import { BeatGrid } from './BeatGrid'
import { ChordBars, wrongBars } from './ChordBars'
import { ScoreEditor } from './ScoreEditor'
import { SongAnalysis } from './SongReview'
import { extract, generate, sources } from './arranger'
import { carols, christmasArrangement, christmasPlan, upgradeCarol } from './christmas'
import { keys, produce, sections, styles } from './production'
import '../band/musicians.css'
import '../mixer/mixer.css'
import './arranger.css'

type Session=NonNullable<ReturnType<typeof usePerformance>>
const initial=sources.find(s=>s.id==='builtin:nigerian-fast-praise')!
const initialBand:BandSettings={...DEFAULT_BAND,arrangement:'everyone',vamp:'C | G | Am | F',
  keys:{on:true,sound:'piano',padUnder:false},bass:{on:true,style:'follow'},
  organ:{...DEFAULT_BAND.organ,on:true},percussion:{on:true,ensemble:'nigerian',drums:drumsFor('nigerian')}}
const christmasAudio=import.meta.glob('./christmas/*.mp3',{eager:true,query:'?url',import:'default'}) as Record<string,string>
const vault='levora.arrangements.v1'
type Draft={groove:Groove;band:BandSettings;level:number;songId:string;part:'mainA'|'mainB';home?:string}
type Start='band'|'groove'|'recording'|'christmas'|'saved'
const STARTS:{id:Start;name:string;icon:IconName}[]=[
  {id:'band',name:'Full band',icon:'users'},{id:'groove',name:'Single groove',icon:'drum'},
  {id:'recording',name:'My recording',icon:'wave'},{id:'christmas',name:'Christmas',icon:'spark'}]
const STYLE_ART:GenreId[]=['nigerian','yoruba','igbo','contemporary']
/** Which picture of sounds.webp suits each carol. */
const CAROL_ART:Record<string,number>={'silent-night':11,'mary-did-you-know':13,'away-in-a-manger':2,'the-first-noel':9,'o-come-all-ye-faithful':10,'joy-to-the-world':4}
const carolArt=(id:string):CSSProperties=>{const n=CAROL_ART[id]??0;return {backgroundImage:`url(${art})`,backgroundSize:'400% 400%',backgroundPosition:`${n%4*100/3}% ${Math.floor(n/4)*100/3}%`}}
const ENERGY=['Gentle','Soft','Steady','Strong','Full'].map((name,i)=>({id:String(i+1),name,description:'Energy '+(i+1)+' of 5'}))
const carolOf=(g:Groove)=>g.fullBand?carols.find(c=>g.description==='Christmas / '+c.id):undefined
function readDrafts():Draft[]{
  try{return JSON.parse(localStorage.getItem(vault)||'[]').map((d:Draft)=>({...d,groove:upgradeCarol(d.groove)}))}catch{return []}
}
let working:(Omit<Draft,'songId'|'home'>&{saved?:string;seed:number;style:number;home:string;tab:Start})|undefined
/** The AI Studio take this page last opened for, so "Split and mix" opens it once. */
let opened:File|undefined
export function BandPage(){
  const perf=usePerformance()
  return perf?<Arranger perf={perf}/>:<Loader what="Instruments" />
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

  const [first]=useState(()=>working?undefined:produce(0,'D',1))
  const [genre,setGenre]=useState<GenreId>('nigerian')
  const [base,setBase]=useState(initial)
  const [dock,setDock]=useState<HTMLDivElement|null>(null)
  const [seed,setSeed]=useState(working?.seed??1)
  const [g,setG]=useState(()=>working?.groove??first!.g)
  const [band,setBand]=useState(()=>working?.band??first!.band)
  const [level,setLevel]=useState(working?.level??3)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [drafts,setDrafts]=useState(readDrafts)
  const [tab,setTab]=useState<Start>(()=>generated&&generated!==opened?'recording':working?.tab??'band')
  useEffect(()=>{opened=generated},[])

  const [harmony,setHarmony]=useState(0)
  const [manual,setManual]=useState(false)
  const [part,setPart]=useState<'mainA'|'mainB'>(working?.part??'mainA')
  const saved:string|undefined=drafts.find(d=>d.groove===g&&d.band===band&&d.level===level&&d.part===part)?.songId??(working?.groove===g&&working.band===band&&working.level===level&&working.part===part?working.saved:undefined)

  const [style,setStyle]=useState(working?.style??0)
  /** The key in words, or '' for a recording whose key nobody has named. */
  const [home,setHome]=useState(working?.home??'D')
  const [editSection,setEditSection]=useState(1)
  const [loop,setLoop]=useState(false)
  const [pulse,setPulse]=useState(0)
  const [cursor,setCursor]=useState(0)
  const [singing,setSinging]=useState(false)
  const full=band.production===true
  useEffect(()=>{if(live||active)recording.current?.pause()},[live,active])
  const carol=full?carolOf(g):undefined
  const plan=full?(carol?christmasPlan(carol,band.vamp):sections(band.vamp)):undefined
  const loopSection=full&&loop?editSection:undefined
  const totalBars=plan?.reduce((a,b)=>a+b.bars,0)??band.vamp.split('|').length
  const displayBar=locate(plan??[{bars:totalBars}],cursor)
  const sequence=plan?.map(s=>({...s,feel:undefined,intensity:Math.max(1,Math.min(5,s.intensity!+level-3)),transition:s.transition==="none"?undefined:s.transition}))
  useEffect(()=>{if(!active)return;const timer=setInterval(()=>{const pos=preview.position();setCursor((pos?.bar??0)%totalBars);setPulse(Math.floor((pos?.step??0)/g.stepsPerBeat)+1)},70);return ()=>clearInterval(timer)},[active,full,preview,totalBars,g.stepsPerBeat])
  const invalid=wrongBars(band.vamp).length>0||(full&&band.vamp.split('|').length!==totalBars)
  const pattern=g.parts[part]!
  const width=stepsPerBar(g)
  useEffect(()=>()=>preview.stop(),[preview])
  useEffect(()=>{working={groove:g,band,part,level,saved,seed,style,home,tab}},[g,band,part,level,saved,seed,style,home,tab])
  useEffect(()=>{
    if(active){
      if(g.bpm<30||g.bpm>260){preview.stop();return}
      if(live||invalid)preview.stop()
      else preview.update({groove:g,part:full?"mainA":part,bpm:g.bpm,intensity:level,band,loopSection,sections:sequence})
    }
  },[active,g,part,band,level,preview,live,invalid,loopSection])
  function reset(next:Groove){
    recording.current?.pause()
    preview.stop();setCursor(0);setEditSection(1);setLoop(false);setBand(b=>b.production?initialBand:b);setG(next);setPart('mainA');setNotice('');if(!next.fullBand&&band.production)setHome('C')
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
      setNotice('Got it: about '+next.bpm+' BPM. Check the drum pattern, then put in your chords.')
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
      setNotice('Saved. Open Christmas • Choir rehearsal in Setlists.')
    }catch(e){setNotice(String(e))}
    finally{setBusy(false)}
  }
  function chooseCarol(id:string){
    const c=carols.find(c=>c.id===id)
    if(!c)return
    const draft=drafts.find(d=>d.groove.name===c.title&&!d.groove.score&&d.groove.description==='Christmas / '+id)??christmasArrangement(c)
    reset(draft.groove);setBand(draft.band);setLevel(3);setHome(c.key.replace(/m$/,''))
  }
  async function save(){
    preview.stop();setBusy(true)
    try{
      const copy=structuredClone(g)
      // Live Stage selects A at 1–3 and B at 4–5. Preserve the auditioned part.
      if (!full && (level>=4)!==(part==='mainB')) [copy.parts.mainA,copy.parts.mainB]=[copy.parts.mainB,copy.parts.mainA]
      if(parseChordLine(band.vamp).length>1024)throw Error('This song is too long: use up to 1,024 bars.')
      const groove=await bridge.saveGroove({...copy,id:''})
      await refreshGrooves()
      setEditGroove(groove.id)
      const song=createSong('',groove.name)
      if(home)song.key=home+(carol?.key.endsWith('m')?'m':'')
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
      const next=[{groove:g,band,level,part,home,songId:savedSong.id},...drafts]
      localStorage.setItem(vault,JSON.stringify(next))
      setDrafts(next);
      setNotice('Saved. It is in your songs and in the Groove Library.')
      return savedSong.id
    }catch(e){setNotice(String(e))}
    finally{setBusy(false)}
  }
  async function putOnStage(){
    const id=saved??await save()
    if(!id)return
    preview.stop()
    try{await update({band,stageSetlistId:'song:'+id,stageSetlistIndex:0});window.location.hash='/live-stage'}
    catch(e){setNotice(String(e))}
  }
  function makeBand(index:number){
    const take=produce(index,home||'D',seed+1)
    reset(take.g);setBand(take.band);setStyle(index);setLevel(3);setSeed(seed+1);if(!home)setHome('D')
  }
  function makeGroove(from:Groove){setBase(from);setSeed(seed+1);reset(generate(from,seed+1,level))}
  function openDraft(d:Draft){
    reset(d.groove);setBand(d.band);setLevel(d.level);setPart(d.part)
    setHome(d.home??carolOf(d.groove)?.key.replace(/m$/,'')??d.groove.name.match(/ · ([A-G]b?) · Take/)?.[1]??'')
  }
  /** Moves every chord, and the key in the name, up or down a semitone. */
  function shift(n:number){
    const next=home&&keys[(keys.indexOf(home)+n+12)%12]
    setBand({...band,vamp:transposeLine(band.vamp,n,next)})
    if(!next)return
    setHome(next);setG({...g,name:g.name.replace(` · ${home} · Take`,` · ${next} · Take`)})
  }
  const playable=!busy&&!live&&!invalid&&g.bpm>=30&&g.bpm<=260
  const toggle=()=>{setNotice('');if(active)preview.stop();else void preview.play({groove:g,part:full?'mainA':part,bpm:g.bpm,intensity:level,band,loopSection,sections:sequence}).catch(e=>{preview.stop();setNotice(String(e))})}
  const songArt=carol?carolArt(carol.id):styleArt(g.genre)
  const grooves=useMemo(()=>sources.filter(s=>s.genre===genre),[genre])
  const playingPart=full?((sequence?.[displayBar.index]?.intensity??3)>=4?'mainB':'mainA'):part
  const tabs=drafts.length?[...STARTS,{id:'saved' as const,name:'Saved',icon:'library' as const}]:STARTS
  const status=live?'The Live Stage is playing or locked. Stop and unlock it to work here.':
    invalid?'A chord needs fixing: look for the red box.':
    notice||(active?`${full?plan![displayBar.index].name+' · bar '+displayBar.bar+' of '+plan![displayBar.index].bars:'Bar '+(cursor+1)+' of '+totalBars}${loopSection===undefined?'':' · on repeat'}`:
    studio==='loading'?'Loading the instruments…':`${totalBars} bars · ${g.timeSignature} · ${g.bpm} BPM`)

  return <div className="band-work"><section aria-label="Beat and band workspace" className="bb" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){recording.current?.pause();preview.stop();perf.engine.panic()}}}>
    <div className="bb-scroll"><div className="musicians">
    <header><h1>Beat &amp; Band</h1>
      <Congregation dock={dock} frame={{title:g.name||'Levora',chart:carol?.title??g.name,labels:plan?.map(s=>s.name)??['Song'],
        lengths:plan?.map(s=>s.bars)??[totalBars],beatRate:g.bpm*(g.timeSignature.endsWith('/8')?3:1),
        bpm:g.bpm,beat:active?pulse:0,meter:width/g.stepsPerBeat,next:loop?'Repeat':plan?.[displayBar.index+1]?.name??'End',
        chord:band.vamp.split('|')[cursor]?.trim()??'',...displayBar,bars:plan?.[displayBar.index]?.bars??totalBars}}/>
    </header>

    <div className="mus-tabs" role="tablist" aria-label="Start from">{tabs.map(t=>
      <button key={t.id} role="tab" aria-selected={tab===t.id} onClick={()=>{if(t.id==='recording'){preview.stop();recording.current?.pause()}setTab(t.id)}}><Icon name={t.icon} size={18}/>{t.name}</button>)}
    </div>

    <div hidden={tab!=='recording'}>
      <SongAnalysis active={active||tab!=='recording'} live={live||busy} stop={()=>preview.stop()} onApply={(next,line,bpm)=>{
        reset({...next,bpm})
        setBand({...band,production:false,vamp:line});setHome('');setTab('groove')
        setNotice('Your recording is now a song for the band. Press play.')
      }}/>
    </div>

    <fieldset className="bb-body" disabled={busy||live} hidden={tab==='recording'}>
      {tab==='band'&&<div className="bb-pictures" role="group" aria-label="Band style">{styles.map(([name],i)=>
        <button key={name} aria-pressed={full&&!carol&&style===i} style={styleArt(STYLE_ART[i])} onClick={()=>makeBand(i)}><strong>{name}</strong>
          {full&&!carol&&style===i&&<span><BandIcon name="dice" size={18}/>New version</span>}</button>)}
      </div>}

      {tab==='groove'&&<>
        <div className="bb-pictures small" role="group" aria-label="Groove style">{GENRES.map(x=>
          <button key={x.id} aria-pressed={genre===x.id} style={styleArt(x.id)} onClick={()=>setGenre(x.id)}><strong>{x.label.replace(/ (gospel|worship)$/,'')}</strong></button>)}
        </div>
        <div className="bb-line" role="group" aria-label="Grooves">
          {grooves.map(s=>{const on=!full&&g.description==='Generated variation of '+s.name;return <button key={s.id} className="mus-toggle" aria-checked={on} role="switch" onClick={()=>makeGroove(s)}>
            {on&&<BandIcon name="dice" size={18}/>}{s.name} <small>{s.bpm}</small></button>})}
        </div>
        <More label="Copy the beat from a recording"><div className="bb-line">
          <label className="mus-toggle"><Icon name="folder" size={18}/>Choose a short drum loop
            <input className="sr-only" type="file" aria-label="Choose a short drum loop" accept="audio/*" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void analyze(f)}}/></label>
          <button className="mus-toggle" role="switch" aria-checked={manual} onClick={()=>setManual(!manual)}>It is at {g.bpm} BPM</button>
          <small>A 4/4 loop that starts on beat one, up to four bars. Switch the tempo on only if you know it.</small>
        </div></More>
      </>}

      {tab==='christmas'&&<>
        <div className="bb-pictures carols" role="group" aria-label="Carols">{carols.map(c=>
          <button key={c.id} aria-pressed={carol?.id===c.id} style={carolArt(c.id)} onClick={()=>chooseCarol(c.id)}><strong>{c.title}</strong><small>{c.key} · {c.bpm}</small></button>)}
        </div>
        <div className="bb-line">
          {carol&&<><button className="mus-toggle" aria-pressed={singing} onClick={()=>{const r=recording.current;if(!r)return;if(r.paused)void r.play().catch(()=>{});else r.pause()}}><Icon name={singing?'pause':'play'} size={16}/>{singing?'Pause the recording':'Rehearsal recording'}</button>
          <a className="mus-toggle" download={carol.id+'.mp3'} href={christmasAudio['./christmas/'+carol.id+'.mp3']}><BandIcon name="save" size={18}/>Save as MP3</a></>}
          <button className="mus-toggle" disabled={!library.loaded} onClick={()=>void saveChristmas()}><Icon name="list" size={17}/>Make a setlist of all six</button>
        </div>
      </>}

      {tab==='saved'&&<div className="bb-pictures small" role="group" aria-label="Saved songs">{drafts.map(d=>{const c=carolOf(d.groove);return <button key={d.songId} aria-pressed={saved===d.songId} style={c?carolArt(c.id):styleArt(d.groove.genre)} onClick={()=>openDraft(d)}><strong>{d.groove.name}</strong></button>})}</div>}

      <section className="mus-panel bb-song" aria-label="Your song">
        <div className="bb-title">
          <i style={songArt}/>
          <label><span className="sr-only">Song name</span><input aria-label="Song name" value={g.name} maxLength={90} onChange={e=>setG({...g,name:e.target.value})}/></label>
          <div className="mus-key" role="group" aria-label="Key"><button aria-label="Key down" disabled={invalid} onClick={()=>shift(-1)}><Icon name="minus" size={16}/></button>
            <span><small>Key</small><strong>{home?home.replace('b','♭')+(carol?.key.endsWith('m')?'m':''):'–'}</strong></span>
            <button aria-label="Key up" disabled={invalid} onClick={()=>shift(1)}><Icon name="plus" size={16}/></button></div>
          <Knob label="Tempo" size={54} value={g.bpm} min={30} max={260} step={1} format={v=>`${v} BPM`} name={null} onChange={bpm=>setG({...g,bpm})}/>
          <output className="bb-bpm"><strong>{g.bpm}</strong> BPM</output>
        </div>
        {plan&&<div className="bb-map" role="group" aria-label="Song map">{plan.map((s,i)=>{
          const from=plan.slice(0,i).reduce((n,x)=>n+x.bars,0),here=active&&cursor>=from&&cursor<from+s.bars
          return <button key={i} aria-pressed={loop&&editSection===i} aria-label={`Repeat ${s.name}, part ${i+1}`} title="Tap to repeat this part" data-now={here} style={{flexGrow:s.bars,'--rise':sequence![i].intensity,'--done':here?(cursor-from+1)/s.bars:0} as CSSProperties}
            onClick={()=>{setLoop(!(loop&&editSection===i));setEditSection(i)}}><i/><strong>{s.name}</strong><small>{loop&&editSection===i?<Icon name="repeat" size={13}/>:s.bars}</small></button>})}
        </div>}
        <div className="bb-line"><h3>Energy</h3><Choices label="Energy" items={ENERGY} value={String(level)} onPick={v=>setLevel(Number(v))}/>
          {plan&&<small>Tap a part of the song to practise it on repeat.</small>}</div>
        {!full&&<div className="bb-line"><h3>Chords</h3><ChordBars line={band.vamp} now={active?cursor:-1} onChange={vamp=>setBand({...band,vamp})}/>
          <button className="mus-toggle" onClick={()=>{
            const progressions=['C | G | Am | F','C | F | G | C','Am7 | Fmaj7 | C | G','C | Am7 | Dm7 | G7','C | G | F | C | Dm7 | G7 | C | C']
            const next=(harmony+1)%progressions.length,away=keys.indexOf(home)
            setHarmony(next);setBand({...band,vamp:away>0?transposeLine(progressions[next],away,home):progressions[next]});if(!home)setHome('C')
          }}><BandIcon name="dice" size={18}/>Suggest chords</button></div>}
      </section>

      <BandPlayers band={band} change={setBand}/>

      <div className="mus-panel bb-deep">
        {full&&<More label="Chords"><ChordBars line={band.vamp} parts={plan} now={active?cursor:-1} onChange={vamp=>setBand({...band,vamp})}/></More>}
        <More label="Drum pattern"><div>
          <div className="bb-line"><Choices label="Which beat" items={[{id:'mainA',name:'Calm beat',description:'Played at energy 1 to 3'},{id:'mainB',name:'Big beat',description:'Played at energy 4 and 5'}]} value={part} onPick={id=>setPart(id as 'mainA'|'mainB')}/><small>Tap a square to add or remove a hit.</small></div>
          <BeatGrid groove={g} part={part} change={setG} at={()=>{const p=active&&playingPart===part?preview.position():null;return p?(full?locate(plan!,p.bar).bar-1:p.bar)*width+p.step:null}}/>
        </div></More>
        {carol&&plan&&<More label="Notes for each player"><ScoreEditor key={carol.id} g={g} change={setG} sections={plan} index={editSection} select={setEditSection} loop={loop} toggle={()=>setLoop(!loop)} band={band} updateBand={setBand} cursor={cursor} playing={active}/></More>}
      </div>
    </fieldset>
    {carol&&<audio ref={recording} key={carol.id} preload="none" src={christmasAudio['./christmas/'+carol.id+'.mp3']} onPlay={e=>{if(live)e.currentTarget.pause();else{preview.stop();setSinging(true)}}} onPause={()=>setSinging(false)} onEnded={()=>setSinging(false)}/>}
    </div></div>

    {tab!=='recording'&&<footer className="bb-player">
      <button className="bb-play" aria-label={active?'Stop the band':loopSection!==undefined?'Play this part':'Play the band'} disabled={!active&&!playable} onClick={toggle}><Icon name={active?'stop':'play'} size={24}/></button>
      <i style={songArt}/>
      <div><strong>{g.name||'Name your song'}</strong><p role="status" data-bad={live||invalid}>{status}</p></div>
      <button className="mus-toggle" disabled={!playable||!g.name.trim()} onClick={()=>void save()}><BandIcon name="save" size={19}/>Save</button>
      <button className="bb-stage" title="Saves the song, then makes it the song on the Live Stage, with this band" disabled={!playable||!g.name.trim()} onClick={()=>void putOnStage()}><Icon name="stage" size={19}/>Put on stage</button>
    </footer>}
  </section><div ref={setDock} className="screen-dock"/></div>
}
