const fs=require('fs'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process')
const rev='19671f406d603126926c1b7e2adc169acbcade22',repo='ACE-Step/Ace-Step1.5'
const dest=path.resolve(__dirname,'../.levora-ai/ACE-Step-1.5/checkpoints')
function get(url,...args){return execFileSync('curl.exe',['-fsSL','--retry','3','--connect-timeout','25','--speed-limit','1024','--speed-time','90','--proto','=https',...args,url],{encoding:'utf8'})}
async function main(){
const data=JSON.parse(get('https://huggingface.co/api/models/'+repo+'/revision/'+rev+'?blobs=true'))
const files=data.siblings.filter(f=>/^(?:(?:acestep-v15-turbo|Qwen3-Embedding-0\.6B|vae)\/[\w.-]+|config\.json)$/.test(f.rfilename))
if(data.sha!==rev||files.length!==17)throw Error('Unexpected manifest '+files.length)
for (const f of files.sort((a,b)=>a.size-b.size)){
const file=path.join(dest,f.rfilename),part=file+'.partial'
fs.mkdirSync(path.dirname(file),{recursive:true})
console.log('Checking',f.rfilename,f.size)
const src=fs.existsSync(file)?file:part
if(src===part&&(!fs.existsSync(part)||fs.statSync(part).size<f.size))get('https://huggingface.co/'+repo+'/resolve/'+rev+'/'+f.rfilename,'-C','-','-o',part)
const h=crypto.createHash(f.lfs?'sha256':'sha1')
if(!f.lfs)h.update('blob '+f.size+'\0')
for await(const chunk of fs.createReadStream(src))h.update(chunk)
if(fs.statSync(src).size!==f.size||h.digest('hex')!==(f.lfs?.sha256||f.blobId))throw Error('Checksum mismatch '+file)
if(src===part)fs.renameSync(part,file)
console.log('Verified',f.rfilename)
}
fs.writeFileSync(path.join(dest,'../.levora-model-ready'),rev)
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
