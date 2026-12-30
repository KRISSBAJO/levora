import {lyrics} from './frame'
import {lyricSlides} from './importSong'
import {praiseTitles,savedPraise} from './praiseList'

export type SongPages={title:string;pages:string[]}
export type Match=SongPages & {index:number;score:number}
const clean=(s:string)=>s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const prefix='levora.words.v1.'
const files='levora.find.text.'
export function songBook(){
  const book=new Map<string,string[]>()
  const add=(title:string,sections:string[])=>{
    const pages=sections.flatMap(lyricSlides).filter(s=>s.trim())
    if(pages.length)book.set(title,pages)
    else book.delete(title)
  }
  for(const [title,sections] of Object.entries(lyrics))if(Array.isArray(sections))add(title,sections)
  const praise=savedPraise()
  for(const song of praiseTitles)if(praise[song.id])add(song.title,[praise[song.id]])
  // A song typed or imported on its own comes last, so it wins over the stage's words for the same title.
  for(const key of Object.keys(localStorage).sort((a,b)=>+a.startsWith(files)-+b.startsWith(files))){
    if(!key.startsWith(prefix)&&!key.startsWith(files))continue
    try{
      const data=JSON.parse(localStorage.getItem(key)??'null')
      if(Array.isArray(data)&&data.every(s=>typeof s==='string'))add(key.slice(key.startsWith(prefix)?prefix.length:files.length),data)
    }catch{/* Skip damaged entries independently. */}
  }
  return Array.from(book,([title,pages])=>({title,pages}))
}
export async function addText(file:File){
  if(!/\.txt$/i.test(file.name)||file.size>100000)throw Error('Use a UTF-8 .txt file under 100 KB.')
  const title=file.name.slice(0,-4).trim()
  if(!title||songBook().some(s=>clean(s.title)===clean(title)))throw Error('Choose a unique file name. Existing lyrics were preserved.')
  const lines=(await file.text()).replace(/^\s*\[[^\]\n]+\]\s*$/gm,'\n').split(/\r?\n\s*\r?\n/).filter(s=>s.trim())
  if(!lines.length)throw Error('No lyrics found.')
  localStorage.setItem(files+title,JSON.stringify(lines))
}
function score(query:string,words:string[],s:string){
  if(!s)return 0
  if((' '+s+' ').includes(' '+query+' '))return 1
  if(words.length===1)return s.split(' ').some(w=>w.startsWith(query))?.7:0
  const tokens=s.split(' ')
  const row=new Array(words.length+1).fill(0)
  for(const token of tokens)for(let j=words.length;j>0;j--)
    row[j]=token===words[j-1]?row[j-1]+1:Math.max(row[j],row[j-1])
  return row[words.length]/words.length
}
export function findSongs(book:SongPages[],phrase:string):Match[]{
  const q=clean(phrase)
  if(q.length<2)return []
  const words=q.split(' ').slice(-18),query=words.join(' ')
  return book.flatMap(song=>{
    const pages=song.pages.map(clean)
    const title=clean(song.title)
    let best=title===query?1.1:score(query,words,title)*.96,index=0
    for(let i=0;i<pages.length;i++){
      const direct=score(query,words,pages[i])
      const pair=i+1<pages.length?score(query,words,pages[i]+' '+pages[i+1])*.93:0
      if(Math.max(direct,pair)>best){best=Math.max(direct,pair);index=i}
    }
    return best>=.61?[{...song,index,score:best}]:[]
  }).sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title)).slice(0,6)
}
