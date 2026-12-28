import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto'
const digest=s=>createHash('sha256').update(s).digest('hex')
const secret=()=>randomBytes(32).toString('base64url')
const derive=(s,salt)=>new Promise((ok,fail)=>scrypt(s,salt,64,{N:131072,r:8,p:1,maxmem:180*1024*1024},(e,b)=>e?fail(e):ok(b)))
export async function setup(db){
  await db.query(`
    CREATE TABLE IF NOT EXISTS levora_accounts(
      email text PRIMARY KEY, salt text NOT NULL, hash text NOT NULL,
      name text NOT NULL, church text NOT NULL, role text NOT NULL);
    CREATE TABLE IF NOT EXISTS levora_codes(
      email text, purpose text, hash text NOT NULL, expires timestamptz NOT NULL,
      PRIMARY KEY(email,purpose));
    CREATE TABLE IF NOT EXISTS levora_sessions(
      hash text PRIMARY KEY, email text REFERENCES levora_accounts(email) ON DELETE CASCADE,
      expires timestamptz NOT NULL);
  `)
}
const denied={error:'Check your email, password or code and try again.'}
export function accounts(db,send){
  const attempts=new Map()
  function limited(key,max){
    const now=Date.now()
    if(attempts.size>5000){
      for(const [k,v] of attempts)if(v.until<now)attempts.delete(k)
      if(attempts.size>5000&&!attempts.has(key))return true
    }
    let row=attempts.get(key)
    if(!row||row.until<now){row={until:now+600000,n:0};attempts.set(key,row)}
    return ++row.n>max
  }
  let active=0
  return async function handle(body,ip){
    const {action,email:raw,password='',code='',name='',church='',role='',token=''}=body
    if(![raw,password,code,name,church,role,token].every(x=>typeof x==='string'&&x.length<=254))return denied
    const email=raw.trim().toLowerCase()
    if(!/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email))return denied
    if(action==='logout'||action==='session'){
      const q=action==='logout'?'DELETE FROM levora_sessions WHERE hash=$1 AND email=$2':
        'SELECT a.name,a.church,a.role,a.email FROM levora_accounts a JOIN levora_sessions s USING(email) WHERE s.hash=$1 AND a.email=$2 AND s.expires>now()'
      const result=await db.query(q,[digest(token),email])
      return action==='logout'?{}:result.rows[0]??denied
    }
    if(limited('ip:'+ip,80)||limited('user:'+email,20)||active>=3)return {error:'Try again in ten minutes.'}
    active++
    try{
      const user=(await db.query('SELECT * FROM levora_accounts WHERE email=$1',[email])).rows[0]
      if(action==='signup'||action==='forgot'){
        if(limited('send:'+email,4))return {error:'Please wait before requesting another code.'}
        const pin=randomBytes(8).toString('hex')
        const eligible=action==='signup'?!user:!!user
        if(eligible){
          await db.query(`INSERT INTO levora_codes VALUES($1,$2,$3,now()+interval '15 minutes')
            ON CONFLICT(email,purpose) DO UPDATE SET hash=excluded.hash,expires=excluded.expires`,[email,action,digest(pin)])
          await send(email,action,pin)
        }
        return {sent:true}
      }
      if(action==='login'){
        const hash=await derive(password,user?.salt||secret())
        if(!user||!timingSafeEqual(Buffer.from(user.hash,'hex'),hash))return denied
        const token=secret()
        const result=await db.query(`INSERT INTO levora_sessions SELECT $1,email,now()+interval '12 hours'
          FROM levora_accounts WHERE email=$2 AND salt=$3`,[digest(token),email,user.salt])
        return result.rowCount?{token,email,name:user.name,church:user.church,role:user.role}:denied
      }
      if(!['register','reset'].includes(action)||password.length<15||password.length>128)return denied
      const signup=action==='register'
      if(signup&&![name,church,role].every(x=>x.trim()&&x.length<=100))return denied
      const salt=secret(),hash=(await derive(password,salt)).toString('hex')
      const client=await db.connect()
      try{
        await client.query('BEGIN')
        const used=await client.query('DELETE FROM levora_codes WHERE email=$1 AND purpose=$2 AND hash=$3 AND expires>now()',[email,signup?'signup':'forgot',digest(code.trim())])
        if(!used.rowCount){await client.query('ROLLBACK');return denied}
        if(signup)await client.query('INSERT INTO levora_accounts VALUES($1,$2,$3,$4,$5,$6)',[email,salt,hash,name,church,role])
        else{
          await client.query('UPDATE levora_accounts SET salt=$1,hash=$2 WHERE email=$3',[salt,hash,email])
          await client.query('DELETE FROM levora_sessions WHERE email=$1',[email])
        }
        await client.query('COMMIT')
        return {ok:true}
      }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
    }finally{active--}
  }
}
