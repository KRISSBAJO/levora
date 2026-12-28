import {useState} from 'react'
export const emptyCredit={writer:'',owner:'',songId:'',license:'',visible:true}
export type Credit=typeof emptyCredit
export function creditLine(c:Credit){
  return c.visible?[c.writer,c.owner?'© '+c.owner:'',c.songId?'Song #'+c.songId:'',c.license?'License #'+c.license:''].filter(Boolean).join('  •  '):''
}
export function getCredit(title:string):Credit{
  try{return {...emptyCredit,...JSON.parse(localStorage.getItem('levora.credit.'+title)||'{}')}}catch{return emptyCredit}
}
export type Usage={date:string;title:string;kind:string;credit:Credit}
const register='levora.usage.v1'
function rows():Usage[]{return JSON.parse(localStorage.getItem(register)||'[]')}
export function registerUse(title:string,kind:string,credit:Credit){
  localStorage.setItem(register,JSON.stringify([{date:new Date().toISOString(),title,kind,credit},...rows()]))
}
export function csv(records:Usage[]){
  const cell=(value:string)=>'"'+(/^\s*[=+@-]/.test(value)?"'":'')+value.replace(/"/g,'""')+'"'
  return ['UTC,Song,Use,Writer,Rights holder,Song ID,License',...records.map(({date,title,kind,credit:c})=>
    [date,title,kind,c.writer,c.owner,c.songId,c.license].map(cell).join(','))].join('\r\n')
}
function download(){
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv(rows())],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url;link.download='Levora-song-usage.csv';link.click()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}
export function Credits({title,value,change}:{title:string;value:Credit;change:(v:Credit)=>void}){
  const [msg,say]=useState('')
  const [kind,choose]=useState('Live performance')
  let history:Usage[]=[]
  try{history=rows()}catch{/* Register writes will also report the failure. */}
  return <section className="look-editor">
    <strong>{title}</strong>
    {(['writer','owner','songId','license'] as const).map((key,i)=><label key={key}>{['Songwriters','Rights holder','Song ID','License no.'][i]}
      <input maxLength={90} value={value[key]} onChange={e=>change({...value,[key]:e.target.value})}/></label>)}
    <label><input type="checkbox" checked={value.visible} onChange={e=>change({...value,visible:e.target.checked})}/>Show credits on screen</label>
    <p>Enter verified credits. Saved locally by song title. Take live to update the screen.</p>
    <strong>Usage register · {history.length}</strong>
    <p>Only Log use adds an entry. Your organization handles reporting. Nothing is submitted automatically.</p>
    <select aria-label="Usage type" value={kind} onChange={e=>choose(e.target.value)}>{['Live performance','Projection','Rehearsal','Livestream','Print'].map(k=><option key={k}>{k}</option>)}</select>
    <nav><button onClick={()=>{try{registerUse(title,kind,value);say(kind+' recorded at '+new Date().toLocaleTimeString())}catch{say('Could not record usage.')}}}>Log use</button>
    <button onClick={()=>{try{download()}catch{say('Export failed.')}}}>Export CSV</button></nav>
    {msg&&<p role="status">{msg}</p>}
    {history.slice(0,8).map((row,i)=><p key={i}>{new Date(row.date).toLocaleString()} · {row.title} · {row.kind}</p>)}
  </section>
}
