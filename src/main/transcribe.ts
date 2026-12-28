import {spawn,type ChildProcessWithoutNullStreams} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'

// Only PCM passes through stdin. Never send files or transcripts to a service.
export const whisperScript = `
import sys,json,numpy as np,torch
from transformers import pipeline
torch.set_num_threads(3)
import struct
model=pipeline('automatic-speech-recognition',model=sys.argv[1],device=-1)
while True:
    header=sys.stdin.buffer.read(4)
    if len(header)!=4: break
    audio=np.frombuffer(sys.stdin.buffer.read(struct.unpack('<I',header)[0]),dtype='<f4').copy()
    if np.max(np.abs(audio))<0.002:
        print("[]",flush=True)
        continue
    if len(audio)<=160000:
        out=model(audio,return_timestamps=False,generate_kwargs={'task':'transcribe','max_new_tokens':48,'num_beams':1})
        text=out['text'].strip()
        print(json.dumps([{'seconds':0,'text':text}] if text else []),flush=True)
        continue
    out=model(audio,return_timestamps=True,chunk_length_s=25,generate_kwargs={'task':'transcribe','condition_on_prev_tokens':False})
    print(json.dumps([{'seconds':x['timestamp'][0],'text':x['text'].strip()} for x in out['chunks'] if x['text'].strip() and x['timestamp'][0] is not None]),flush=True)
`
type Parts={seconds:number;text:string}[]
let worker:ChildProcessWithoutNullStreams|undefined
let pending:((error?:Error,parts?:Parts)=>void)|undefined
let idle:ReturnType<typeof setTimeout>|undefined
export function stopWhisper(){
  clearTimeout(idle)
  const child=worker
  worker=undefined
  child?.kill()
  pending?.(Error('Local transcription stopped.'))
}
function startWorker(python:string,model:string,root:string){
  const child=spawn(python,['-I','-u','-c',whisperScript,model],{windowsHide:true,
    env:{...process.env,HF_HOME:join(root,'HF_HOME'),HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}})
  let buffer=''
  const failed=()=>{
    if(worker!==child)return
    worker=undefined
    child.kill()
    pending?.(Error('Local transcription failed. Check Whisper and available memory.'))
  }
  child.on('error',failed).on('exit',failed)
  child.stdin.on('error',failed)
  child.stderr.resume()
  child.stdout.setEncoding('utf8').on('data',chunk=>{
    if(worker!==child)return
    buffer+=chunk
    let end
    while((end=buffer.indexOf('\n'))>=0){
      const line=buffer.slice(0,end).trim()
      buffer=buffer.slice(end+1)
      if(!line.startsWith('['))continue
      try{const parts=JSON.parse(line);if(Array.isArray(parts))pending?.(undefined,parts)}
      catch{failed()}
    }
  })
  return child
}
export async function transcribe(audio:Float32Array):Promise<{seconds:number;text:string}[]>{
  if(!(audio instanceof Float32Array)||!audio.length||audio.length>16000*600)throw Error('Choose up to 10 minutes of audio.')
  if(pending)throw Error('Another transcription is running.')
  const root=join(homedir(),'levora','.levora-ai')
  const python=join(root,'ACE-Step-1.5','.venv','Scripts','python.exe')
  const model=join(root,'whisper-base')
  if(!existsSync(python)||!existsSync(join(model,'model.safetensors')))throw Error('Local Whisper installation missing.')
  clearTimeout(idle)
  const child=worker??=startWorker(python,model,root)
  return new Promise<Parts>((resolve,reject)=>{
    const timer=setTimeout(stopWhisper,audio.length<=16000*10?90000:1200000)
    pending=(error,parts)=>{
      clearTimeout(timer)
      pending=undefined
      if(worker===child)idle=setTimeout(stopWhisper,45000)
      if(error)reject(error)
      else resolve(parts??[])
    }
    const header=Buffer.alloc(4)
    header.writeUInt32LE(audio.byteLength)
    child.stdin.write(header)
    child.stdin.write(Buffer.from(audio.buffer,audio.byteOffset,audio.byteLength))
  })
}
