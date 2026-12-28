import {useState} from 'react'
import {VideoReference} from './VideoReference'
import {parsePraise,praiseTitles,praiseStorage,savedPraise} from './praiseList'

type Props={song:typeof praiseTitles[number];busy:boolean;onLoaded:()=>void}
export function PraisePanel({song,busy,onLoaded}:Props){
  const [bulk,paste]=useState('')
  const [status,report]=useState('')
  function save(){
    try{
      const changes=parsePraise(bulk)
      const ids=Object.keys(changes).map(Number)
      const existing=savedPraise()
      // Never hide a more recent edit made in the individual section editor.
      const edited=ids.filter(id=>localStorage.getItem('levora.words.v1.'+praiseTitles[id-1].title)!==null)
      if(edited.length)throw Error('Remove individually edited songs from this paste: '+edited.join(', '))
      const replacing=ids.filter(id=>existing[id])
      if(replacing.length&&!window.confirm('Replace lyrics for numbers '+replacing.join(', ')+'?'))return
      localStorage.setItem(praiseStorage,JSON.stringify({...existing,...changes}))
      if(ids.includes(song.id))onLoaded()
      paste('');report('Saved lyrics to '+ids.length+' individual songs.')
    }catch(e){report(String(e))}
  }
  return <article className="praise-book">
    <p>#{song.id} · {song.group} · Original rehearsal backing. No song melody. {song.url&&<a href={song.url} target="_blank" rel="noreferrer">Check lyric reference ↗</a>}</p>
    <details><summary>YouTube reference</summary><VideoReference key={song.id} song={song}/></details>
    <details><summary>Import lyrics for several African songs</summary>
      <p>Put each original number in brackets on its own line. Each text goes into that song’s Verse section.</p>
      <textarea rows={5} aria-label="Bulk praise lyrics" placeholder={'[1]\nFirst song lyrics\n[2]\nSecond song lyrics'} value={bulk} onChange={e=>paste(e.target.value)}/>
      <button disabled={busy||!bulk.trim()} onClick={save}>Save individual lyrics</button>
      <p role="status">{status}</p>
    </details>
  </article>
}
