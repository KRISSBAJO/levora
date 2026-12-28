type Word={start:number;end:number;text:string}
export function phrases(words:Word[]){
  const result:{seconds:number;text:string}[]=[]
  for(const [i,w] of words.entries()){
    const prev=result.at(-1)
    if(!prev||w.start-words[i-1].end>700||/[.!?]$/.test(prev.text)||prev.text.length+w.text.length>66||w.start/1000-prev.seconds>=5)
      result.push({seconds:w.start/1000,text:w.text})
    else prev.text+=' '+w.text
  }
  return result
}

let running=false
export async function assembly(audio:Uint8Array,token:string,provider:'AssemblyAI'|'Deepgram'='AssemblyAI'){
  const key=token.trim()||providerKey(provider==='Deepgram'?'DEEPGRAM_API_KEY':'ASSEMBLYAI_API_KEY')
  if(!key)throw Error('Enter a key for '+provider+'.')
  if(!(audio instanceof Uint8Array)||!audio.length||audio.length>100*1024*1024)throw Error('Choose a recording under 100 MB.')
  if(running)throw Error('Cloud transcription already running.')
  const signal=AbortSignal.timeout(600000)
  async function request(path:string,body?:string|Blob,json=false){
    const res=await fetch('https://api.assemblyai.com/v2/'+path,{method:body?'POST':'GET',signal,
      redirect:'error',headers:{authorization:key!,'Content-Type':json?'application/json':'application/octet-stream'},body})
    if(!res.ok)throw Error('AssemblyAI request failed ('+res.status+'). Check key, balance and file.')
    return await res.json() as {upload_url?:string;id?:string;status?:string;words?:Word[]}
  }
  running=true
  try{
    if(provider==='Deepgram'){
      const response=await fetch('https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&detect_language=true',{
        method:'POST',signal,redirect:'error',headers:{authorization:'Token '+key,'Content-Type':'application/octet-stream'},
        body:new Blob([new Uint8Array(audio)])
      })
      if(!response.ok)throw Error('Deepgram request failed ('+response.status+'). Check key, balance and file.')
      type DeepWord={word:string;punctuated_word?:string;start:number;end:number}
      const data=await response.json() as {results:{channels:{alternatives:{words:DeepWord[]}[]}[]}}
      const words=data.results.channels[0]?.alternatives[0]?.words??[]
      return phrases(words.map(w=>({start:w.start*1000,end:w.end*1000,text:w.punctuated_word||w.word})))
    }
    const upload=await request('upload',new Blob([new Uint8Array(audio)]))
    if(!upload.upload_url)throw Error('AssemblyAI upload failed.')
    const job=await request('transcript',JSON.stringify({audio_url:upload.upload_url,speech_models:['assemblyai-stt-3-7'],language_detection:true}),true)
    if(!job.id)throw Error('Missing AssemblyAI job ID.')
    while(!signal.aborted){
      await new Promise(resolve=>setTimeout(resolve,3000))
      const result=await request('transcript/'+encodeURIComponent(job.id))
      if(result.status==='completed')return phrases(result.words??[])
      if(result.status==='error')throw Error('AssemblyAI could not transcribe this recording.')
    }
    throw Error('AssemblyAI timed out. Check the job before resubmitting.')
  }finally{running=false}
}
import {parseEnv} from 'node:util'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'

export function providerKey(name:'DEEPGRAM_API_KEY'|'ASSEMBLYAI_API_KEY'){
  if(process.env[name]?.trim())return process.env[name]!.trim()
  try{return parseEnv(readFileSync(join(homedir(),'levora','.env'),'utf8'))[name]?.trim()}catch{return undefined}
}
