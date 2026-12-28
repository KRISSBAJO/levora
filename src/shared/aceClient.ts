import {requestBody,audioPath,type Recipe} from './ace'
import {ACE_ORIGIN as origin,engineState,startEngine} from './aceEngine'
async function call(path:string,body?:unknown){
 const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000),redirect:'error'})
 if(!r.ok)throw Error('ACE-Step returned '+r.status)
 const response=await r.json() as {error?:unknown;data?:{status?:string;service?:string;task_id?:string;[index:number]:{status:number;error?:string;result?:unknown}}}
 if(response.error)throw Error(String(response.error).slice(0,240))
 return response.data
}
export async function aceClient(action:string,v:unknown){
 if(action==='demo'){
   const {readFile,stat}=await import('node:fs/promises')
   const {resolve}=await import('node:path')
   const file=resolve('.levora-ai','Nigerian-Fast-Praise.wav')
   if((await stat(file)).size>64*1024*1024)throw Error('Take too large')
   const data=await readFile(file)
   if(data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WAVE')throw Error('Expected a WAV recording.')
   return data
 }
 if(action==='health'){
   const data=await call('/health')
   if(data?.status!=='ok'||!String(data.service).toLowerCase().includes('ace-step'))throw Error('ACE-Step is not ready.')
   return 'ready'
 }
 if(action==='start')return startEngine()
 if(action==='starting'){
   const {starting,problem}=engineState()
   if(problem)throw Error(problem)
   return starting?'starting':'off'
 }
 if(action==='generate'){
   const data=await call('/release_task',requestBody(v as Recipe))
   if(!data?.task_id)throw Error('Missing ACE-Step job ID.')
   return String(data.task_id)
 }
 if(action==='poll'&&typeof v==='string'&&/^[\w-]{1,100}$/.test(v)){
   const rows=await call('/query_result',{task_id_list:[v]})
   const row=rows?.[0]
   if(!row||Number(row.status)===2)return 'failed'
   if(Number(row.status)!==1)return 'waiting'
   const r=await fetch(origin+audioPath(row.result),{signal:AbortSignal.timeout(60000),redirect:'error'})
   if(!r.ok||Number(r.headers.get('content-length'))>64*1024*1024)throw Error('Audio download failed.')
   const wav=new Uint8Array(await r.arrayBuffer())
   if(wav.length<45||wav.length>64*1024*1024||String.fromCharCode(...wav.slice(0,4))!=='RIFF'||String.fromCharCode(...wav.slice(8,12))!=='WAVE')throw Error('Expected a WAV recording.')
   return wav
 }
 throw Error('Invalid studio request.')
}
