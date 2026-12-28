import {useState,type FormEvent} from 'react'
import {LevoraMark} from '../components/Icon'
import {cloud,localProfile,signOut,identity} from './operator'
import './account.css'

export function Account(){
  const [local,setLocal]=useState(false)
  const [mode,setMode]=useState<'login'|'register'|'reset'>('login')
  const [step,setStep]=useState(0)
  const [busy,setBusy]=useState(false)
  const [message,say]=useState('')
  const [backup,setBackup]=useState('')
  const [user,setUser]=useState(identity)
  const [visible,show]=useState(false)
  const [email,address]=useState('')
  const [details,save]=useState<Record<string,string>>({})
  const signup=mode==='register',login=mode==='login'
  const fields=login?['email','password']:signup?['email',...(local?[]:['code']),'name','church','role','password']:['email','code','password']
  const field=fields[step]
  const final=step===fields.length-1
  const labels:Record<string,string>={email:'Work email',code:local?'Recovery code':'Email code',name:'Full name',church:'Church or organization',role:'Your role',password:login?'Password':'New password'}
  const titles:Record<string,string>={email:login?'Sign in to Levora':signup?'What’s your work email?':'Reset your password',code:local?'Recover your profile':'Check your inbox',name:'What’s your name?',church:'Where do you serve?',role:'What do you do?',password:login?'Welcome back':signup?'Create your password':'Choose a new password'}
  const hints:Record<string,string>={email:local?'This profile belongs to this device. No email is sent.':login?'Enter the email you use for your workspace.':'We’ll send a code to confirm your email address.',code:local?'Use the private code saved when you created your profile.':'Enter the code sent to '+email+'. It expires after 15 minutes.',password:login?email:'Use a passphrase of 15 to 128 characters.',role:'This describes your work and grants no extra permissions.'}
  function start(next:typeof mode){
    setMode(next);setStep(0);save({});say('');show(false);setBackup('')
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
    const form=new FormData(e.currentTarget)
    const raw=String(form.get('value')||'')
    const value=field==='password'?raw:raw.trim()
    if(!value)return say('Enter '+labels[field].toLowerCase()+'.')
    if(final&&!login&&value!==form.get('confirm'))return say('The passwords do not match.')
    const input={...details,email,[field]:value}
    setBusy(true);say('')
    try{
      if(!final){
        if(!local&&!login&&field==='email')await cloud(signup?'signup':'forgot',{email:value})
        save(input);setStep(step+1)
      }else{
        if(local)setBackup(await localProfile(mode,input))
        else await cloud(mode,input)
        save({});show(false);setStep(0);setMode('login');setUser(identity)
        if(!login&&!local)say(signup?'Account created. Sign in to continue.':'Password updated. Sign in again.')
      }
    }catch(err){
      say(err instanceof Error&&!(err instanceof TypeError||err instanceof SyntaxError)?err.message:'Account service unavailable. You can continue offline.')
    }finally{setBusy(false)}
  }
  return <div className="account-page">
    <header><LevoraMark size={36}/>Levora</header>
    <section>
      {user?<><h1>{user.name}</h1><p>{user.email} · {user.local?'Local profile':'Cloud account'}</p>
        <p>{user.church} · {user.role}</p><a className="auth-main" href="#/studio">Open Studio</a>
        <button onClick={async()=>{setUser(undefined);start('login');try{await signOut()}catch{say('Signed out locally. Could not revoke the cloud session.')}}}>Sign out</button></>:
      backup?<><h1>Save your recovery code</h1><p>Store this privately. You’ll need it to reset this local password. Previous codes no longer work.</p>
        <code>{backup}</code><button className="auth-main" onClick={()=>start('login')}>I saved my code</button></>:
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
        {!login&&<><div className="steps">{fields.map((f,i)=><i key={f} data-on={i<=step}/>)}</div><small>Step {step+1} of {fields.length}</small></>}
        <h1>{local&&login&&!step?'Sign in on this device':titles[field]}</h1>
        <p>{hints[field]}</p>
        <label>{labels[field]}
          <input key={mode+field+local} name="value" autoFocus required type={field==='email'?'email':field==='password'&&!visible?'password':'text'}
            minLength={field==='password'&&!login?15:1} maxLength={field==='email'?254:field==='password'?128:100}
            autoComplete={field==='password'?login?'current-password':'new-password':field==='email'?'email':field==='code'?'one-time-code':'off'}
            placeholder={field==='email'?'you@church.org':''} defaultValue={field==='email'?email:details[field]||''}
            onChange={e=>{if(field==='email')address(e.target.value)}}/>
        </label>
        {final&&!login&&<label>Confirm password<input name="confirm" type={visible?'text':'password'} autoComplete="new-password" required/></label>}
        {final&&<button type="button" onClick={()=>show(!visible)}>{visible?'Hide':'Show'} password</button>}
        <button className="auth-main" type="submit">{busy?'Please wait…':!final?'Continue':login?'Sign in':signup?'Create account':'Reset password'}</button>
        {step>0&&<button type="button" onClick={()=>{setStep(step-1);say('');show(false)}}>Back</button>}
        {login&&<button type="button" onClick={()=>start('reset')}>Forgot password?</button>}
        {!step&&<button type="button" onClick={()=>{setLocal(!local);start(mode)}}>{local?'Use a cloud account':'Use a local profile'}</button>}
        </fieldset>
      </form>}
      {message&&<p role="status">{message}</p>}
    </section>
    <footer>{!user&&!backup&&<div>{login?'New here? ':'Already have an account? '}<button disabled={busy} onClick={()=>start(login?'register':'login')}>{login?local?'Create a local profile':'Create a workspace':'Sign in'}</button></div>}
    <a href="#/studio">Return to Studio</a></footer>
  </div>
}
