/**
 * Starts Levora's own music maker when it is asked for, so nobody opens a
 * script. Runs in Electron's main process, or in the dev server for the browser.
 */
export const ACE_PORT=48731
export const ACE_ORIGIN=`http://127.0.0.1:${ACE_PORT}`
const GIB=1024**3

/** Why the model cannot be loaded safely now, or null. The same limits as scripts/levora_engine.py. */
export function roomNeeded(ram:number,disk:number):string|null{
 const free=Math.ceil(Math.max(5-disk,24-ram-disk))
 if(free>0)return `Making music needs about ${free} GB more free space. Clear some of your disk, then try again.`
 if(ram<6)return 'Other programs are using too much memory. Close some, then try again.'
 return null
}

let starting=false
let problem=''
/** What the last start is doing: '' when it is not running and nothing went wrong. */
export const engineState=():{starting:boolean;problem:string}=>({starting,problem})

export async function startEngine():Promise<string>{
 if(starting)return 'starting'
 const [{existsSync},{statfs},{resolve,join},{freemem},{spawn}]=await Promise.all([import('node:fs'),import('node:fs/promises'),import('node:path'),import('node:os'),import('node:child_process')])
 const script=resolve('scripts','Start-Levora-AI.ps1')
 const home=resolve('.levora-ai','ACE-Step-1.5')
 if(process.platform!=='win32'||!existsSync(script)||!existsSync(join(home,'.levora-model-ready'))||!existsSync(join(home,'.venv','Scripts','acestep-api.exe')))
  throw Error('The music maker is not installed on this computer yet.')
 const disk=await statfs(home)
 const full=roomNeeded(freemem()/GIB,disk.bavail*disk.bsize/GIB)
 if(full)throw Error(full)
 if(starting)return 'starting'
 starting=true;problem=''
 const child=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','RemoteSigned','-File',script,'-ServerOnly'],{windowsHide:true,stdio:'ignore'})
 const finish=(ok:boolean):void=>{starting=false;if(!ok)problem='The music maker could not start. Try again, or restart the computer if it keeps happening.'}
 child.once('error',()=>finish(false))
 child.once('exit',code=>finish(code===0))
 child.unref()
 return 'starting'
}
