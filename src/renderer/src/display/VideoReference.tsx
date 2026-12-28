import {useState} from 'react'
import {praiseTitles} from './praiseList'

export function watchLink(raw:string){
  try{
    const u=new URL(raw.trim())
    if(u.protocol!=='https:'||u.username||u.password||u.port)return ''
    let id:string|null
    if(u.hostname==='youtu.be')id=u.pathname.slice(1)
    else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(u.hostname)){
      id=u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1]??null
    }else return ''
    return id&&/^[\w-]{11}$/.test(id)?'https://www.youtube.com/watch?v='+id:''
  }catch{return ''}
}

export function VideoReference({song}:{song:typeof praiseTitles[number]}){
  const key='levora.youtube.v1.'+song.id
  const [saved,setSaved]=useState(()=>watchLink(localStorage.getItem(key)??''))
  const [value,setValue]=useState(saved)
  const [message,report]=useState('')
  const link=watchLink(value)
  function update(url:string){
    try{
      if(url)localStorage.setItem(key,url)
      else localStorage.removeItem(key)
      setSaved(url);setValue(url);report(url?'Reference saved on this device.':'Reference removed.')
    }catch{report('Unable to save on this device.')}
  }
  return <div>
    <p>Reference only. Preview on YouTube. To extract music, choose your own audio file in Beat &amp; Band → Full-song analysis.</p>
    <div className="arr-band">
      <input type="url" style={{flex:'1 1 220px',minWidth:0}} aria-label={'YouTube link for '+song.title}
        placeholder="Paste a YouTube video link" value={value} onChange={e=>{setValue(e.target.value);report('')}}/>
      <button className="tool" type="button" disabled={!link||link===saved} onClick={()=>update(link)}>Save link</button>
      {saved&&<button type="button" className="tool" onClick={()=>update('')}>Remove link</button>}
      {link&&<a href={link} target="_blank" rel="noopener noreferrer">Preview on YouTube ↗</a>}
    </div>
    <small aria-live="polite">{value&&!link?'Enter an HTTPS YouTube video link.':message}</small>
  </div>
}

export function VideoLibrary(){
  const [song,setSong]=useState(praiseTitles[0])
  return <details>
    <summary>YouTube references · African songs</summary>
    <select aria-label="Reference song" value={song.id} onChange={e=>setSong(praiseTitles[+e.target.value-1])}>
      {praiseTitles.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}
    </select>
    <VideoReference key={song.id} song={song}/>
  </details>
}
