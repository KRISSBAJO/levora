import {findSongs,type SongPages} from './songMatch'

export function suggest(book:SongPages[],text:string){
  const words=text.trim().split(/\s+/)
  if(words.length<3)return
  // Give the most recent line priority when the singer crosses a slide boundary.
  const [first,second]=findSongs(book,words.slice(-8).join(' '))
  if(!first||first.score<.78||second&&first.score-second.score<.09)return
  return first
}

export function continuous(
  transcribe:(pcm:Float32Array)=>Promise<{text:string}[]>,
  heard:(text:string)=>void,
  report:(status:string)=>void,
  failed:(reason:string)=>void
){
  let closed=false,processing=false
  let stream:MediaStream|undefined,recorder:MediaRecorder|undefined
  let timer:ReturnType<typeof setTimeout>|undefined
  let latest:Float32Array|undefined,tail=new Float32Array(0)
  const stop=()=>{
    closed=true
    clearTimeout(timer)
    if(recorder?.state==='recording')recorder.stop()
    stream?.getTracks().forEach(t=>t.stop())
    latest=undefined
  }
  function fail(e:unknown){
    if(closed)return
    stop()
    failed(e instanceof Error?e.message:'Microphone unavailable.')
  }
  async function process(){
    if(processing||closed)return
    processing=true
    try{
      while(latest&&!closed){
        const pcm=latest
        latest=undefined
        report('Listening · Matching words locally…')
        const parts=await transcribe(pcm)
        if(!closed)heard(parts.map(p=>p.text).join(' ').trim())
      }
    }catch(e){fail(e)}
    finally{processing=false}
  }
  async function decode(blob:Blob){
    const audio=await new OfflineAudioContext(1,1,16000).decodeAudioData(await blob.arrayBuffer())
    if(closed)return
    const data=audio.getChannelData(0)
    let power=0
    for(const x of data)power+=x*x
    if(power/data.length<.000006){
      tail=new Float32Array(0)
      if(!processing)report('Listening · Waiting for vocals')
      return
    }
    latest=new Float32Array(tail.length+data.length)
    latest.set(tail);latest.set(data,tail.length)
    tail=new Float32Array(data.slice(-16000))
    void process()
  }
  function record(input:MediaStream){
    try{
      const r=recorder=new MediaRecorder(input)
      const chunks:Blob[]=[]
      r.ondataavailable=e=>chunks.push(e.data)
      r.onerror=()=>fail(Error('Could not record microphone audio.'))
      r.onstop=()=>{
        if(closed)return
        if(!input.active){fail(Error('Microphone disconnected.'));return}
        record(input)
        if(chunks.length)void decode(new Blob(chunks,{type:r.mimeType})).catch(fail)
      }
      r.start()
      timer=setTimeout(()=>{if(r.state==='recording')r.stop()},4000)
    }catch(e){fail(e)}
  }
  report('Requesting microphone access…')
  if(!navigator.mediaDevices?.getUserMedia){fail(Error('Microphone unavailable.'));return stop}
  void navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}}).then(input=>{
    stream=input
    if(closed){stop();return}
    report('Listening · Sing a line into the microphone')
    record(input)
  }).catch(fail)
  return stop
}
