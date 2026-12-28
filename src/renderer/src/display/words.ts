import {praiseTitles,savedPraise} from './praiseList'
import {lyrics} from './frame'
import {fillWords,timeline} from './importSong'

/** Where a song's words are kept. */
export const wordsKey=(title:string)=>'levora.words.v1.'+title

export function readWords(key:string,chart:string):string[]{
  try{
    const raw=JSON.parse(localStorage.getItem(key)??'null')
    if(Array.isArray(raw)&&raw.every(x=>typeof x==='string'))return raw
  }catch{/* Local storage may be disabled. */}
  const praise=praiseTitles.find(s=>s.title===chart)
  if(praise)return ['',savedPraise()[praise.id]??'','','']
  return Array.isArray(lyrics[chart])?lyrics[chart]:[]
}

/** Sung sections with nothing to show, once repeats have borrowed their words. */
export function missingWords(words:string[],labels:string[]):string[]{
  const sung=fillWords(words,labels)
  return labels.filter((label,i)=>!sung[i]?.trim()&&!/^(intro|outro|interlude|instrumental|lift|solo|ending|spontaneous)$/i.test(label))
}

/** A slide timed outside its section, or before the one it follows. */
export function badTiming(value:string,bars:number,meter:number):boolean{
  const times=timeline(value,bars,meter)
  return times.some((t,j)=>t.invalid||(j>0&&t.start<=times[j-1].start))
}
