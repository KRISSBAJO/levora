import {continuous,suggest} from './continuous'
import {useEffect,useMemo,useRef,useState} from 'react'
import {bridge} from '../bridge'
import {addText,findSongs,songBook,type Match} from './songMatch'

export function SongFinder({select}:{select:(song?:Match)=>void}){
  const [book,refresh]=useState(songBook)
  const [phrase,search]=useState('')
  const [status,report]=useState('')
  const [running,run]=useState(false)
  const [suggestion,setSuggestion]=useState<Match>()
  const [next,setNext]=useState<Match>()
  const end=useRef<()=>void>(()=>{})
  function toggle(){
    if(running){end.current();run(false);report('Microphone off');return}
    if(!bridge.transcribe||busy)return
    search('');setSuggestion(undefined);setNext(undefined);run(true)
    end.current=continuous(bridge.transcribe,text=>{
      if(!text){report('Listening · No clear words yet');return}
      search(text)
      const match=suggest(book,text)
      setNext(match)
      if(match){
        setSuggestion(match)
        report('Listening · Suggested slide ready for review')
      }else report('Listening · No clear match. Check the results below.')
    },report,reason=>{run(false);report(reason)})
  }
  const [busy,setBusy]=useState(false)
  const [recording,setRecording]=useState(false)
  const mic=useRef<MediaRecorder|null>(null)
  const mounted=useRef(false)
  const results=useMemo(()=>findSongs(book,phrase),[book,phrase])
  useEffect(()=>{
    mounted.current=true
    return ()=>{
      mounted.current=false
      end.current()
      const recorder=mic.current
      if(recorder?.state==='recording')recorder.stop()
      recorder?.stream.getTracks().forEach(t=>t.stop())
    }
  },[])
  async function listen(){
    if(!bridge.transcribe||busy)return
    setSuggestion(undefined);select();setBusy(true);search('');report('Waiting for microphone permission…')
    let stream:MediaStream|undefined
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
      if(!mounted.current)return
      const recorder=new MediaRecorder(stream)
      mic.current=recorder
      const clip=await new Promise<Blob>((resolve,reject)=>{
        const chunks:Blob[]=[]
        recorder.ondataavailable=e=>chunks.push(e.data)
        recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType}))
        recorder.onerror=()=>reject(Error('Recording failed. Check your microphone.'))
        recorder.start()
        const timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},8000)
        recorder.addEventListener('stop',()=>clearTimeout(timer))
        setRecording(true);report('Listening for up to 8 seconds…')
      })
      stream.getTracks().forEach(t=>t.stop())
      if(!mounted.current)return
      setRecording(false);report('Finding words with local Whisper…')
      const audio=await new OfflineAudioContext(1,1,16000).decodeAudioData(await clip.arrayBuffer())
      if(audio.duration<1)throw Error('Sing a longer phrase and try again.')
      const parts=await bridge.transcribe(audio.getChannelData(0).slice())
      if(!mounted.current)return
      const text=parts.map(p=>p.text).join(' ').trim()
      search(text);report(text?'Check the words and select a match.':'No words heard. Try a clearer vocal line.')
    }catch(e){if(mounted.current)report(e instanceof Error?e.message:'Microphone unavailable. Type a line instead.')}
    finally{stream?.getTracks().forEach(t=>t.stop());mic.current=null;if(mounted.current){setBusy(false);setRecording(false)}}
  }
  return <section className="song-finder">
    <p>{book.length} songs with lyrics · Private until you press Take live</p>
    <div>
      {bridge.transcribe&&<button type="button" aria-pressed={running} disabled={busy} onClick={toggle}>{running?'Stop listening':'Listen continuously'}</button>}
      {bridge.transcribe?<button disabled={running||busy&&!recording} onClick={()=>recording?mic.current?.stop():void listen()}>{recording?'Finish listening':'Listen · 8s'}</button>:<p>Open Levora Desktop for microphone recognition.</p>}
      <label>Import lyrics (.txt)<input type="file" disabled={running||busy} multiple accept=".txt" onChange={async e=>{
        const files=Array.from(e.currentTarget.files??[])
        e.currentTarget.value=''
        const errors:string[]=[]
        for(const f of files)try{await addText(f)}catch(err){errors.push(f.name+' — '+(err instanceof Error?err.message:'Import failed'))}
        refresh(songBook());report('Imported '+(files.length-errors.length)+' of '+files.length+'. '+errors.join(' '))
      }}/></label>
    </div>
    <input type="search" aria-label="Song title or sung words" disabled={busy||running} value={phrase} placeholder="Type a song title or a line you heard" onChange={e=>{setSuggestion(undefined);select();search(e.target.value);report('')}}/>
    <p role="status">{status}</p>
    {suggestion&&<button className="auto-suggestion" onClick={()=>select(suggestion)}>
      <small>{next?'Suggested slide':'Last match'} · {suggestion.index+1} / {suggestion.pages.length}</small>
      <strong>{suggestion.title}</strong><span>{suggestion.pages[suggestion.index]}</span>
      <b>Preview privately →</b>
    </button>}
    {running&&<p>Local microphone · Checks every 4 seconds. Select a slide, then Take live. New suggestions leave your preview in place.</p>}
    {phrase.trim().length>1&&!results.length&&<p>No close match. Try another line or import the lyrics.</p>}
    {results.filter(song=>song.title!==suggestion?.title||song.index!==suggestion.index).map(song=><button key={song.title} onClick={()=>select(song)}>
      <strong>{song.title}</strong><small>Slide {song.index+1} / {song.pages.length}</small>
      <span>{song.pages[song.index]}</span>
    </button>)}
  </section>
}
