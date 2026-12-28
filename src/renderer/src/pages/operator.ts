import {bridge} from '../bridge'
type Fields=Record<string,string>
export type Identity={email:string;name:string;role:string;church:string;token?:string;local:boolean}
export let identity:Identity|undefined
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(16)))
async function derive(value:string,salt:string){
  const bytes=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',bytes.encode(value),'PBKDF2',false,['deriveBits'])
  return hex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes.encode(salt),iterations:600000,hash:'SHA-256'},key,256)))
}
export async function localProfile(action:string,fields:Fields){
  const {password,code,church,role,name}=fields
  const email=fields.email.trim().toLowerCase()
  const key='levora.operator.'+email
  const row=JSON.parse(localStorage.getItem(key)||'null')
  if(action==='login'){
    if(!row||row.hash!==await derive(password,row.salt))throw Error('Check your email and password.')
    identity={email,name:row.name,church:row.church,role:row.role,local:true}
    return ''
  }
  if(password.length<15||password.length>128)throw Error('Use 15 to 128 characters.')
  if(action==='register'){
    if(row)throw Error('This profile exists. Sign in or reset your password.')
  }else if(action!=='reset'||!row||row.recovery!==await derive(code.trim(),row.salt))throw Error('Check your recovery code.')
  const salt=random(),backup=random()
  const next={...(row||{email,name,church,role}),salt,hash:await derive(password,salt),recovery:await derive(backup,salt)}
  if(localStorage.getItem(key)!==(row?JSON.stringify(row):null))throw Error('Profile changed. Try again.')
  localStorage.setItem(key,JSON.stringify(next))
  identity=undefined
  return backup
}
export async function cloud(action:string,fields:Fields){
  const data={action,...fields}
  const reply=bridge.account?await bridge.account(data):await fetch('/account',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)}).then(r=>r.json())
  if(reply.error)throw Error(reply.error)
  if(action==='login'){
    if(!reply.token)throw Error('Sign-in unavailable.')
    identity={...reply,local:false}
  }
}
export async function signOut(){
  const current=identity
  identity=undefined
  if(current?.token)await cloud('logout',{email:current.email,token:current.token})
}
