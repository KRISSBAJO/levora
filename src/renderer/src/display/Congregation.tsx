import {praiseTitles} from './praiseList'
import {badTiming as mistimed,missingWords,readWords as read,wordsKey} from './words'
import {PraisePanel} from './PraisePanel'
import {LookPanel} from './LookPanel'
import {DisplayGallery} from './DisplayGallery'
import {Opening} from './OpeningScreen'
import {openingKey,readOpening,type OpeningChoice,type OpeningData} from './opening'
import {base,readLook,lookKey,themed,type Look} from './looks'
import {Credits,getCredit,creditLine,type Credit} from './Credits'
import {SongFinder} from './SongFinder'
import type {Match} from './songMatch'
import {Slide} from './Slide'
import {fillWords,lyricSlides,parseSong,beatSlide,timeline,alignRecording} from './importSong'
import {createPortal} from 'react-dom'
import {audience,choir,renderSlide,type Layout} from './frame'
import {useEffect,useRef,useState} from 'react'
import {bridge} from '../bridge'
import {claimProjector,releaseProjector} from './projector'
import {around} from '../live/moment'
import {usePerformance} from '../audio/PerformanceContext'
import type {Frame,ScreenData} from './frame'
import './screen.css'

type Monitor={availLeft:number;availTop:number;availWidth:number;availHeight:number}
type Screens={getScreenDetails?:()=>Promise<{screens:Monitor[];currentScreen:Monitor}>}
export function Congregation({frame,dock,onLive,ask,onAsked}:{frame:Frame;dock:HTMLElement|null;onLive?:(on:boolean)=>void
  ask?:{what:'lyrics'|'words'|'open';title:string}|null;onAsked?:()=>void}){
  const praise=praiseTitles.find(s=>s.title===frame.title)
  const key=wordsKey(frame.title)
  const [words,setWords]=useState(()=>read(key,frame.chart))
  const [panel,show]=useState(false)
  const [prepare,preparing]=useState(false)
  const editor=useRef<HTMLDetailsElement>(null)
  const [working,workingOn]=useState(false)
  const generation=useRef(0)
  const [layout,setLayout]=useState(audience)
  const [look,setLook]=useState(readLook)
  const [credit,setCredit]=useState(()=>getCredit(frame.title))
  const [match,pick]=useState<Match>()
  const [tools,tool]=useState('Output')
  const [warning,warn]=useState('')
  const [provider,setProvider]=useState<'Whisper'|'AssemblyAI'|'Deepgram'>('Whisper')
  const cloud=provider!=='Whisper'
  const [token,setToken]=useState('')
  const [gallery,browse]=useState(false)
  const [choice,setChoice]=useState(readOpening)
  // On by default, but never over a background the operator picked themselves.
  const [behind,setBehind]=useState(()=>look.theme===base.theme)
  // The welcome on the room's screen. It outlives song changes: only Take live, Blackout or Stop ends it.
  const [welcome,greet]=useState<OpeningData>()
  function saveSetting(key:string,value:Look|Credit|OpeningChoice){
    try{localStorage.setItem(key,JSON.stringify(value));warn('')}
    catch{warn('Local storage full. Changes are temporary.')}
  }
  const [live,take]=useState<{layout:Layout;key:string;text:string;found?:string;auto?:string[];look:Look;credit:string}>()
  const [monitors,setMonitors]=useState<{id:number;name:string;operator:boolean}[]>([])
  const [target,aim]=useState<number>()
  const [blank,blackout]=useState(true)
  useEffect(()=>{
    if((panel||gallery)&&bridge.displayList)void bridge.displayList().then(list=>{
      setMonitors(list)
      aim(t=>list.some(d=>d.id===t)?t:list.find(d=>!d.operator)?.id??list[0]?.id)
    }).catch(()=>report('Cannot read monitors.'))
  },[panel,gallery])
  const [mode,choose]=useState<'title'|'auto'|number>('title')
  const [section,select]=useState(0)
  const [draft,edit]=useState(words[0]??'')
  const [source,pasteSong]=useState('')
  const [targets,assign]=useState<Record<number,number>>({})
  const [review,reviewSong]=useState(false)
  const [error,setError]=useState('')
  const [status,report]=useState('')
  const [connected,connect]=useState(false)
  const [opening,setOpening]=useState(false)
  const bus=useRef<BroadcastChannel|null>(null)
  const perform=useRef(usePerformance())
  perform.current=usePerformance()
  const followed=useRef('')
  const controller=perform.current?.controller
  useEffect(()=>controller?.onFollow(when=>{if(when==='heard')followed.current=controller.getState().songTitle}),[controller])
  const watchdog=useRef<number|undefined>(undefined)
  const pending=useRef<(()=>void)|undefined>(undefined)
  const popup=useRef<Window|null>(null)
  const last=useRef<ScreenData>({blank:true,text:''})
  const sung=fillWords(words,frame.labels)
  // This render is the change of song itself: the screen keeps what it has until the new words are ready.
  const handing=!!live?.auto&&!blank&&live.key!==key&&followed.current===frame.title
  const slides=sung.flatMap(lyricSlides)
  const missing=missingWords(words,frame.labels)
  const badTiming=(value:string,i:number)=>mistimed(value,frame.lengths?.[i]??frame.bars,frame.meter)
  const blocks=source?parseSong(source,frame.labels):[]
  const proposed=blocks.map((b,i)=>targets[i]??b.target)
  const invalid=proposed.some(i=>i<0||i>=frame.labels.length)||new Set(proposed).size!==blocks.length
  const tooLong=blocks.some(b=>b.text.length>5000)
  const bad=!invalid&&blocks.some((b,i)=>badTiming(b.text,proposed[i]))
  async function listen(file:File){
    if(!bridge.transcribe||working)return
    const id=++generation.current
    workingOn(true);setError('')
    try{
      if(file.size>100*1024*1024)throw Error('Choose a recording under 100 MB.')
      const ctx=new OfflineAudioContext(1,1,16000)
      const bytes=await file.arrayBuffer()
      const audio=await ctx.decodeAudioData(cloud?bytes.slice(0):bytes)
      if(audio.duration>600)throw Error('Choose up to ten minutes.')
      const mono=new Float32Array(audio.length)
      for(let c=0;c<audio.numberOfChannels;c++){
        const data=audio.getChannelData(c)
        for(let j=0;j<mono.length;j++)mono[j]+=data[j]/audio.numberOfChannels
      }
      if(id!==generation.current)return
      if(cloud&&!window.confirm('Send '+file.name+' to '+provider+' for cloud transcription? Your account may be charged.'))return
      const parts=cloud?await bridge.assembly!(new Uint8Array(bytes),token,provider):await bridge.transcribe(mono)
      if(id!==generation.current)return
      if(!parts.length)throw Error('No words detected. Try an isolated vocal track.')
      pasteSong(alignRecording(parts,frame.labels,frame.lengths??[frame.bars],frame.meter,frame.beatRate??frame.bpm))
      assign({});reviewSong(false)
    }catch(e){if(id===generation.current)setError(e instanceof Error?e.message:'Unable to transcribe.')}
    finally{if(id===generation.current)workingOn(false)}
  }
  function clearImport(){
    pasteSong('');assign({});reviewSong(false);setError('')
  }
  const follow=(lines:string[])=>beatSlide(lines[frame.index]??'',frame.bars,frame.meter,frame.bar,frame.beat)||
    (/^intro$/i.test(frame.labels[frame.index])?frame.title:'')
  const text=typeof mode==='number'?slides[mode]??'':mode==='auto'?follow(sung):frame.title
  const current=typeof mode==='number'?mode:mode==='auto'&&text&&text!==frame.title?
    sung.slice(0,frame.index).reduce((n,w)=>n+lyricSlides(w).length,0)+lyricSlides(sung[frame.index]??'').indexOf(text):-1
  useEffect(()=>{
    pick(undefined);generation.current++;workingOn(false);setCredit(getCredit(frame.title))
    choose(read(key,frame.chart).some(w=>w.trim())?'auto':'title');select(0)
    clearImport()
    const loaded=read(key,frame.chart)
    setWords(loaded);edit(loaded[0]??'')
    if(bus.current){
      pending.current=undefined
      // The band went straight on: words already following the beat go on with it. Anything else waits for the operator.
      if(handing)take({...live,key,auto:fillWords(loaded,frame.labels),credit:creditLine(getCredit(frame.title))})
      else{blackout(true);take(undefined)}
    }
    followed.current=''
  },[key])
  const finding=tools==='Find song'&&!prepare
  const found=finding?match:undefined
  const previewText=finding?found?.pages[found.index]??'':text
  const byline=found?creditLine(getCredit(found.title)):creditLine(credit)
  function screen(view:Layout,body:string,title?:string):ScreenData{
    if(!title)return renderSlide(frame,view,body)
    // A spontaneous song has no relationship to the active band's chart.
    return {text:body,blank:false,top:view.choir?title:undefined}
  }
  const preview={...screen(layout,previewText,found?.title),look,credit:byline}
  const liveText=live?.auto?frame.waiting?'':follow(live.auto):live?.text??''
  const output:ScreenData=welcome?{text:'',blank:false,opening:welcome}:blank||!live||live.key!==key?{text:'',blank:true}:{...screen(live.layout,liveText,live.found),look:live.look,credit:live.credit}
  const serialized=JSON.stringify({...output,look:undefined})
  useEffect(()=>{
    if(handing)return
    last.current=output
    bus.current?.postMessage(last.current)
  },[serialized,output.look])
  function switchView(next:Layout){
    pending.current=undefined
    blackout(true);take(undefined);setLayout(next)
  }
  function project(){
    if(finding&&!found)return
    if(!connected){void open(publish);return}
    publish()
  }
  function publish(){
    take({layout,key,text:previewText,found:found?.title,look:look.theme==='Photo'?look:{...look,photo:undefined},credit:byline,auto:!found&&mode==='auto'?sung:undefined})
    blackout(false);greet(undefined)
  }
  function dark(){blackout(true);greet(undefined)}
  function showWelcome(){
    greet({...choice,church:look.church,logo:look.logo,until:choice.minutes?Date.now()+choice.minutes*60000:undefined})
  }
  function startWelcome(){
    if(behind){const next=themed(look,choice.scene);setLook(next);saveSetting(lookKey,next)}
    browse(false)
    if(connected)showWelcome()
    else void open(showWelcome)
  }
  function close(){
    window.clearTimeout(watchdog.current)
    pending.current=undefined
    last.current={blank:true,text:''}
    if(bus.current&&bridge.songDisplay)void bridge.songDisplay('close').catch(()=>{})
    bus.current?.postMessage('close')
    bus.current?.close();bus.current=null
    if(popup.current&&!popup.current.closed)popup.current.close()
    popup.current=null
  }
  useEffect(()=>()=>{close();release()},[])
  useEffect(()=>onLive?.(connected||opening),[connected,opening])
  // What to bring back if Levora dies: see ResumeCard.
  useEffect(()=>{around.screen=connected?(live?.auto&&!blank?'words':'open'):''},[connected,live,blank])
  useEffect(()=>()=>{around.screen=''},[])
  useEffect(()=>{
    if(!ask||(ask.title&&ask.title!==frame.title)||(ask.what==='words'&&mode!=='auto'))return
    onAsked?.()
    if(ask.what==='lyrics'){show(true);preparing(true)}
    else void open(ask.what==='words'?publish:undefined).then(()=>show(false))
  },[ask,frame.title,mode])
  // One projector: whoever opens it next closes the last one cleanly first.
  const mine=useRef<(()=>void)|undefined>(undefined)
  function release(){releaseProjector(mine.current)}
  function stopDisplay(){
    close();connect(false);setOpening(false);take(undefined);dark();show(false);report('');aim(undefined)
  }
  async function open(first?:()=>void){
    preparing(false);show(true)
    if(bus.current)return
    // Its own earlier opening is already closed here, so letting go of that is not a change of hands.
    releaseProjector(mine.current)
    claimProjector(mine.current=stopDisplay)
    pending.current=first
    setOpening(true)
    const attempt=crypto.randomUUID()
    try{
      const token=attempt
      const pipe=new BroadcastChannel('levora-screen-'+token)
      bus.current=pipe
      const arm=(ms:number)=>{
        window.clearTimeout(watchdog.current)
        watchdog.current=window.setTimeout(()=>{
          if(bus.current!==pipe)return
          close();setOpening(false);connect(false);take(undefined);dark()
          report('Display did not respond. Check your screen and press Take live to retry.')
        },ms)
      }
      arm(15000)
      pipe.onmessage=e=>{
        if(bus.current!==pipe)return
        if(e.data==='ready'){
          arm(9000);setOpening(false);connect(true);pipe.postMessage(last.current)
          const send=pending.current
          pending.current=undefined
          send?.()
        }
        if(e.data==='panic')perform.current?.controller.dispatch({type:'panic'})
        if(e.data==='closed'){pipe.close();bus.current=null;popup.current=null;stopDisplay()}
      }
      report('Opening display…')
      if(bridge.songDisplay){
        const other=await bridge.songDisplay(token,target)
        if(bus.current!==pipe)return
        report(other?'External monitor ready.':'One screen detected. Move the window and double-click for fullscreen.')
      }else{
        const win=window.open('#/display/'+token,'levora-'+token,'popup,width=960,height=540')
        if(!win)throw Error('Allow pop-ups for Levora, then try again.')
        popup.current=win
        report('Move the window to the projector and double-click for fullscreen.')
        try{
          const info=await (window as Window & Screens).getScreenDetails?.()
          const other=info?.screens.find(s=>s!==info.currentScreen)
          if(other&&popup.current===win){
            win.moveTo(other.availLeft,other.availTop)
            win.resizeTo(other.availWidth,other.availHeight)
            report('Check the projector window. Double-click it for fullscreen.')
          }
        }catch{/* Browser may require manual placement. */}
      }
    }catch(e){if(bus.current?.name && bus.current.name!=='levora-screen-'+attempt)return;close();setOpening(false);connect(false);report(e instanceof Error?e.message:'Cannot open display.')}
  }
  function cue(m:typeof mode){choose(m)}
  const work=dock?.closest('.stage-work,.band-work')??dock
  return <><div className="congregation" data-own-keys>
    <button aria-pressed={panel&&!prepare&&tools==='Look'} onClick={()=>{tool('Look');show(true);preparing(false)}}>Look</button>
    <button className="lyrics-open" aria-pressed={panel&&prepare} title={missing.length?'Missing lyrics · '+missing.join(', '):'Prepare lyrics'} onClick={()=>{show(!panel||!prepare);preparing(true)}}>Lyrics{missing.length?' · '+missing.length+' missing':''}</button>
    <button type="button" className="project" aria-expanded={panel&&!prepare} title="Screen controls" onClick={()=>{show(!panel||prepare||tools!=='Output');tool('Output');preparing(false)}}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4m-5 0h10"/></svg>
      {connected?(output.blank?'Screen blank':welcome?'Welcome live':live?.layout.choir?'Choir live':'Congregation live'):opening?'Opening…':'Screen'}
    </button>
    {connected||opening?<button className="stop-display" onClick={stopDisplay}><span aria-hidden="true">■ </span>Stop display</button>
      :<button className="start-display" aria-haspopup="dialog" onClick={()=>browse(true)}>Start display</button>}
    {connected&&!output.blank&&<button className="shade" onClick={dark}>Blackout</button>}
    {panel&&dock&&createPortal(<section className="projection-panel" data-own-keys aria-label="Screen controls">
      <div><strong>{prepare?'Lyrics':'Screen output'}</strong><button onClick={()=>show(false)}>Hide controls</button></div>
      {!prepare&&<nav className="look-tabs">{['Output','Find song','Look','Credits & usage'].map(t=><button key={t} aria-pressed={tools===t} onClick={()=>{pick(undefined);tool(t)}}>{t}</button>)}</nav>}
      {warning&&<aside role="alert">{warning}</aside>}
      {(prepare||tools==='Output')&&missing.length>0&&<aside className="lyrics-warning">Missing lyrics · {missing.join(', ')}. These sections stay blank in beat mode.</aside>}
      {prepare?<><h3>{frame.title}</h3><p>Private preparation · {frame.bpm} BPM · {frame.meter} beats per bar</p>
        {praise&&<PraisePanel song={praise} onLoaded={()=>{
            const loaded=read(key,frame.chart);setWords(loaded);edit(loaded[section]??'');choose('auto')
          }} busy={!!source||draft!==(words[section]??'')}/>}
        <div className="lyric-map">{frame.labels.map((s,i)=><button key={i} aria-pressed={section===i} onClick={()=>{
          if(draft!==(words[section]??'')&&!window.confirm('Discard unsaved section changes?'))return
          select(i);edit(words[i]??'')
          if(editor.current){editor.current.open=true;editor.current.scrollIntoView({block:'start'})}
        }}>{s} · {lyricSlides(words[i]??'').length}</button>)}</div>
        <p>Start each slide with @bar.beat to set its cue, for example @3.2 for bar 3, beat 2. Untimed slides are spaced across the section.</p>
        {status&&<p role="status">{status}</p>}
      </>:<>
      {tools==='Output'&&<>
      <div>
        {monitors.length>0&&<select aria-label="Output monitor" disabled={connected||opening} value={target} onChange={e=>aim(+e.target.value)}>
          {monitors.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
        </select>}
      </div>
      <div className="screen-modes">
        <button aria-pressed={!layout.choir} onClick={()=>switchView(audience)}>Congregation</button>
        <button aria-pressed={layout.choir} onClick={()=>switchView(choir)}>Choir</button>
      </div>
      {layout.choir&&<div className="screen-fields">
        {(['lyrics','chord','section','bars','tempo','next'] as const).map((field,i)=><label key={field}>
          <input type="checkbox" checked={layout[field]} onChange={()=>setLayout({...layout,[field]:!layout[field]})}/>
          {['Lyrics','Chord','Section','Bar & beat','Tempo','Up next'][i]}
        </label>)}
      </div>}
      </>}<section className="look-monitor"><div className="screen-pair">
        <div><small>Private preview</small><div className="screen-mini"><Slide data={preview}/></div></div>
        <div><small>{!connected?'Offline':output.blank?'Blackout':'Live'}</small><div className="screen-mini">{welcome?<Opening data={welcome} fps={20}/>:<Slide data={output}/>}</div></div>
      </div>
      <div className="screen-actions">
        <button className="screen-take" disabled={opening||(finding&&!found)} onClick={project}>{opening?'Opening display…':'Take live'}</button>
        <button disabled={!connected} onClick={dark}>Blackout</button>
        <button disabled={opening} onClick={()=>browse(true)}>Welcome screen</button>
      </div>
      </section>
      <p role="status">{status} {finding&&!found?'Select a matching slide to enable Take live.':!connected&&!opening?'Take live opens the display and shows your preview.':''}</p>
      {finding?<section className="finder-dock">
        {found&&<header><strong>{found.title}</strong>
          <div><button disabled={!found.index} onClick={()=>pick({...found,index:found.index-1})}>Previous</button>
          <span>{found.index+1} / {found.pages.length}</span>
          <button disabled={found.index+1>=found.pages.length} onClick={()=>pick({...found,index:found.index+1})}>Next</button></div>
        </header>}
        <SongFinder select={pick}/>
      </section>:tools==='Look'?<LookPanel look={look} change={v=>{setLook(v);saveSetting(lookKey,v)}}/>:
        tools==='Credits & usage'?<Credits key={key} title={frame.title} value={credit} change={v=>{setCredit(v);saveSetting('levora.credit.'+frame.title,v)}}/>:<>
      <div>
        <button aria-pressed={mode==='title'} onClick={()=>cue('title')}>Title</button>
        <button disabled={current<=0} onClick={()=>cue(current-1)}>Previous</button>
        <button disabled={current+1>=slides.length} onClick={()=>cue(current+1)}>{current<0?'Show lyrics':'Next'}</button>
        <button aria-pressed={mode==='auto'} disabled={!slides.length} onClick={()=>cue('auto')}>Follow beat</button>
      </div>
      <p>{slides.length?'Follow beat uses saved cues. Take live to apply changes.':'Open Lyrics to prepare words before projecting.'}</p>
      {slides.length>0&&<select aria-label="Cue a lyric slide" value={current} onChange={e=>cue(+e.target.value)}>
        <option disabled value={-1}>Choose a slide</option>
        {slides.map((s,i)=><option key={i} value={i}>{i+1}. {s.split('\n')[0]}</option>)}
      </select>}
      </>}</>}
      <details hidden={finding} className="song-import" open={prepare}><summary>Paste full song</summary>
        {bridge.transcribe&&<div className="voice-import"><strong>Transcribe vocals</strong>
          <select aria-label="Transcription provider" disabled={working} value={provider} onChange={e=>{setProvider(e.target.value as typeof provider);setToken('')}}>
            <option value="Whisper">Whisper - offline</option>
            {bridge.assembly&&<><option value="AssemblyAI">AssemblyAI - cloud</option><option value="Deepgram">Deepgram - cloud</option></>}
          </select>
          {cloud?<><p>Uploads the recording to {provider} after confirmation. Charges may apply.</p>
            <input type="password" autoComplete="off" placeholder="Optional key override" aria-label={provider+' API key'} value={token} onChange={e=>setToken(e.target.value)}/></>:<p>Audio stays on this computer.</p>}
          <p>Match the arrangement from bar one. Review words and timing before saving.</p>
          <input aria-label="Transcribe vocal recording" type="file" accept="audio/*" disabled={working||!!source} onChange={e=>{const file=e.target.files?.[0];if(file)void listen(file);e.target.value=''}}/>
          {working&&<p role="status">{cloud?'Processing recording...':'Transcribing locally.'}</p>}</div>}
        {error&&<p role="alert">{error}</p>}
        <p>Use headings such as [Verse 1], [Chorus] and [Bridge]. Each slide holds up to two lines.</p>
        <textarea disabled={working} rows={7} aria-label="Full song lyrics" placeholder={'[Verse 1]\nPaste your lines here…\n\n[Chorus]'} value={source}
          onChange={e=>{clearImport();pasteSong(e.target.value)}}/>
        {source&&<button onClick={clearImport}>Clear paste</button>}
        {source&&!blocks.length&&<p>Add lyrics beneath the headings.</p>}
        {!!blocks.length&&<>
          <strong>{blocks.length} sections · {blocks.reduce((n,b)=>n+lyricSlides(b.text).length,0)} slides</strong>
          {blocks.map((b,i)=><div className="import-match" key={i}>
            <label>{b.name}
              <select aria-label={'Destination for '+b.name+' ('+(i+1)+')'} value={proposed[i]}
                onChange={e=>{assign({...targets,[i]:+e.target.value});reviewSong(false)}}>
                <option value={-1}>Choose section…</option>
                {frame.labels.map((label,j)=><option key={j} value={j}>{j+1}. {label}</option>)}
              </select>
            </label>
            {words[proposed[i]]&&<p>Replaces existing lyrics here.</p>}
            <details><summary>Preview {lyricSlides(b.text).length} slides</summary>
              {lyricSlides(b.text).map((slide,j)=><div className="import-slide" key={j}>{slide}</div>)}
            </details>
          </div>)}
          <p>{invalid?'Choose a different destination for each section.':tooLong?'Limit each section to 5,000 characters.':'Unselected sections stay unchanged. Slides follow the arrangement order.'}</p>
          {bad&&<p role="alert">Keep cues in order and inside each section.</p>}
          <button disabled={invalid||tooLong||bad} onClick={()=>{
            if(!review&&proposed.some(i=>words[i]?.trim()||(i===section&&draft.trim()))){reviewSong(true);return}
            const copy=Array.from({length:Math.max(frame.labels.length,words.length)},(_,i)=>words[i]??'')
            blocks.forEach((b,i)=>{copy[proposed[i]]=b.text})
            try{localStorage.setItem(key,JSON.stringify(copy))}
            catch{setError('Could not save. Keep the pasted text and check available storage.');return}
            setWords(copy)
            if(proposed.includes(section))edit(copy[section])
            choose('auto');clearImport();report('Full song saved locally.')
            if(dock)dock.scrollTop=0
          }}>{review?'Confirm replacement':'Save full song'}</button>
        </>}
      </details>
      <details hidden={finding} ref={editor} open={prepare}><summary>Edit lyrics</summary>
        <select aria-label="Lyric section" value={section} onChange={e=>{select(+e.target.value);edit(words[+e.target.value]??'')}}>
          {frame.labels.map((s,i)=><option key={i} value={i}>{i+1}. {s}</option>)}
        </select>
        <textarea aria-label="Song lyrics" rows={5} maxLength={5000} placeholder="Two lines per slide" value={draft} onChange={e=>edit(e.target.value)}/>
        {prepare&&timeline(draft,frame.lengths?.[section]??frame.bars,frame.meter).map((slide,i,list)=>
          <button className="cue-mark" key={i} disabled={frame.index!==section||!frame.beat}
            title="During rehearsal, click to set this slide to the current beat" onClick={()=>{
              const now=(frame.bar-1)*frame.meter+frame.beat-1
              edit(list.map((c,j)=>{
                const t=j===i?now:c.start
                return '@'+(Math.floor(t/frame.meter)+1)+'.'+(t%frame.meter+1)+' '+c.text
              }).join('\n'))
            }}>Bar {Math.floor(slide.start/frame.meter)+1} · Beat {slide.start%frame.meter+1} — {slide.text.split('\n')[0]}</button>)}
        {prepare&&draft&&<p>During playback, tap a slide on its entrance beat. Save the section when finished.</p>}
        {badTiming(draft,section)&&<p>Check cue order and section length.</p>}
        <button disabled={badTiming(draft,section)} onClick={()=>{
          const copy=Array.from({length:frame.labels.length},(_,i)=>i===section?draft:words[i]??'')
          try{localStorage.setItem(key,JSON.stringify(copy));setWords(copy);choose('auto');report('Lyrics saved locally.')}
          catch{report('Unable to save lyrics. Check available storage.')}
        }}>Save section</button>
      </details>
    </section>,dock)}
  </div>
  {gallery&&work&&createPortal(<DisplayGallery choice={choice} change={v=>{setChoice(v);saveSetting(openingKey,v)}}
    church={look.church} logo={look.logo} setChurch={church=>{const next={...look,church};setLook(next);saveSetting(lookKey,next)}}
    behind={behind} setBehind={setBehind} monitors={monitors} target={target} aim={aim} connected={connected}
    start={startWelcome} skip={()=>{browse(false);void open()}} close={()=>browse(false)}/>,work)}
  </>
}
