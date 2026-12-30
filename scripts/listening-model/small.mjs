// A quarter of the size: big tables of numbers go from 32 bits to 8, one scale per column (or per word).  node small.mjs in.onnx out.onnx
import fs from 'fs';const [,,inp,outp]=process.argv;const B=fs.readFileSync(inp)
const vi=(b,p)=>{let r=0,m=1,x;do{x=b[p++];r+=(x&127)*m;m*=128}while(x&128);return[r,p]}
const ev=n=>{const o=[];do{const x=n%128;n=Math.floor(n/128);o.push(n?x|128:x)}while(n);return Buffer.from(o)}
function parse(b){const f=[];let p=0;while(p<b.length){const s=p;let k,v;[k,p]=vi(b,p);const w=k%8;if(w===0)[v,p]=vi(b,p);else{let l=w===5?4:8;if(w===2)[l,p]=vi(b,p);v=b.subarray(p,p+l);p+=l}f.push({n:Math.floor(k/8),w,v,raw:b.subarray(s,p)})}return f}
const num=(n,v)=>Buffer.concat([ev(n*8),ev(v)]),buf=(n,v)=>{v=Buffer.from(v);return Buffer.concat([ev(n*8+2),ev(v.length),v])}
const one=(f,n)=>f.find(x=>x.n===n)?.v,str=(f,n)=>f.filter(x=>x.n===n).map(x=>x.v.toString())
const node=(op,ins,outs,attr=[])=>buf(1,Buffer.concat([...ins.map(i=>buf(1,i)),...outs.map(o=>buf(2,o)),buf(3,outs[0]+'_'+op),buf(4,op),...attr]))
const ints=(name,v)=>buf(5,Buffer.concat([buf(1,name),num(3,v),num(20,2)]))
const tensor=(name,dims,type,raw)=>buf(5,Buffer.concat([...dims.map(d=>num(1,d)),num(2,type),buf(8,name),buf(9,raw)]))
const M=parse(B),g=M.find(f=>f.n===7),G=parse(g.v),init=new Map()
for(const f of G)if(f.n===5){const T=parse(f.v),dims=[];for(const x of T)if(x.n===1){if(x.w===0)dims.push(x.v);else{let p=0,v;while(p<x.v.length){[v,p]=vi(x.v,p);dims.push(v)}}}init.set(str(T,8)[0],{f,dims,type:one(T,2),raw:one(T,9)})}
const big=n=>{const t=init.get(n);return t&&t.type===1&&t.dims.length===2&&t.dims[0]*t.dims[1]>60000?t:null}
const extra=new Map(),used=new Set();let mm=0,ga=0
function squeeze(n,byRow){const k=n+(byRow?'_r8':'_c8');if(extra.has(k))return k;const {dims:[r,c],raw}=big(n),w=new Float32Array(Uint8Array.from(raw).buffer),m=byRow?r:c,s=new Float32Array(m)
 for(let i=0;i<r;i++)for(let j=0;j<c;j++){const q=byRow?i:j;s[q]=Math.max(s[q],Math.abs(w[i*c+j]))}
 // 64, not 127: without the newest processor instructions a full-range sum can overflow
 const top=byRow?127:64;for(let i=0;i<m;i++)s[i]=(s[i]||1)/top;const q=new Int8Array(r*c);for(let i=0;i<r;i++)for(let j=0;j<c;j++)q[i*c+j]=Math.round(w[i*c+j]/s[byRow?i:j])
 extra.set(k,[tensor(k,[r,c],3,Buffer.from(q.buffer)),tensor(k+'s',byRow?[r,1]:[c],1,Buffer.from(s.buffer))]);return k}
const nodes=[]
for(const f of G)if(f.n===1){const N=parse(f.v),op=str(N,4)[0],i=str(N,1),o=str(N,2)[0]
 if(op==='MatMul'&&big(i[1])){const k=squeeze(i[1],false);used.add(i[1]);mm++
  nodes.push(node('DynamicQuantizeLinear',[i[0]],[o+'q',o+'qs',o+'qz']),node('MatMulInteger',[o+'q',k,o+'qz'],[o+'i']),node('Cast',[o+'i'],[o+'f'],[ints('to',1)]),node('Mul',[o+'qs',k+'s'],[o+'s']),node('Mul',[o+'f',o+'s'],[o]))
 }else if(op==='Gather'&&big(i[0])){const k=squeeze(i[0],true);used.add(i[0]);ga++
  nodes.push(node('Gather',[k,i[1]],[o+'q']),node('Cast',[o+'q'],[o+'f'],[ints('to',1)]),node('Gather',[k+'s',i[1]],[o+'s']),node('Mul',[o+'f',o+'s'],[o]))
 }else{for(const x of i)if(used.has(x))console.log('still used by',op,x);nodes.push(f.raw)}}
g.raw=buf(7,Buffer.concat([...nodes,...G.filter(f=>f.n!==1&&!(f.n===5&&[...used].some(u=>init.get(u).f===f))).map(f=>f.raw),...[...extra.values()].flat()]))
fs.writeFileSync(outp,Buffer.concat(M.map(f=>f.raw)));console.log('multiplies',mm,'lookups',ga,(fs.statSync(outp).size/1e6).toFixed(1)+' MB')
