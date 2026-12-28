import {createServer} from 'node:http'
import pg from 'pg'
import {setup,accounts} from './service.mjs'
const {DATABASE_URL,RELYKIT_API_KEY,RELYKIT_FROM,PORT=8080}=process.env
if(!DATABASE_URL||!RELYKIT_API_KEY||!RELYKIT_FROM)throw Error('Set DATABASE_URL, RELYKIT_API_KEY and RELYKIT_FROM on the account server.')
const db=new pg.Pool({connectionString:DATABASE_URL,max:8,connectionTimeoutMillis:7500})
await setup(db)
const handle=accounts(db,async(to,purpose,code)=>{
  const task=purpose==='signup'?'verify your email':'reset your password'
  const res=await fetch('https://api.relykit.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{Authorization:'Bearer '+RELYKIT_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({from:RELYKIT_FROM,to,subject:'Levora · '+task,
      text:'Your code to '+task+' is '+code+'. Enter it in Levora within 15 minutes. If you did not request this, ignore this email.'})})
  if(!res.ok)throw Error('Email delivery unavailable')
})
createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json')
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='POST'||req.url!=='/account'||!req.headers['content-type']?.startsWith('application/json'))return res.writeHead(404).end('{}')
  try{
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){body+=chunk;if(body.length>4096)return res.writeHead(413).end('{}')}
    const result=await handle(JSON.parse(body),req.socket.remoteAddress)
    res.writeHead(result.error?400:200).end(JSON.stringify(result))
  }catch{res.writeHead(503).end(JSON.stringify({error:'Account service unavailable. Try again later.'}))}
}).listen(Number(PORT))
