import {familyOf} from '../live/calls'
export function cues(text:string){
  const result:{lines:string[];bar?:number;beat?:number}[]=[]
  for(const raw of text.split('\n')){
    const line=raw.trim()
    if(!line)continue
    const match=line.match(/^@(\d+)\.(\d+)\s+(.+)$/)
    const prev=result[result.length-1]
    if(match)result.push({bar:+match[1],beat:+match[2],lines:[match[3]]})
    else if(!prev||prev.lines.length===2)result.push({lines:[line]})
    else prev.lines.push(line)
  }
  return result
}
export function lyricSlides(text:string){return cues(text).map(c=>c.lines.join('\n'))}
export function timeline(text:string,bars:number,meter:number){
  return cues(text).map((c,i,all)=>({
    start:c.bar===undefined?Math.floor(i*bars*meter/all.length):(c.bar-1)*meter+(c.beat??1)-1,
    invalid:c.bar!==undefined&&(c.bar<1||c.bar>bars||!c.beat||c.beat>meter),
    text:c.lines.join('\n')
  }))
}
export function beatSlide(text:string,bars:number,meter:number,bar:number,beat:number){
  const pos=(bar-1)*meter+Math.max(0,beat-1)
  return timeline(text,bars,meter).reverse().find(c=>!c.invalid&&c.start<=pos)?.text??''
}
export function alignRecording(parts:{seconds:number;text:string}[],labels:string[],lengths:number[],meter:number,bpm:number){
  const grouped=labels.map(()=>new Map<number,string>())
  for(const part of parts){
    let tick=Math.max(0,Math.round(part.seconds*bpm/60)),i=0
    while(i<labels.length&&tick>=lengths[i]*meter){tick-=lengths[i]*meter;i++}
    if(i===labels.length)throw Error('Recording extends beyond this arrangement. Check its tempo and length.')
    const line=part.text.replace(/\s+/g,' ').trim()
    grouped[i].set(tick,((grouped[i].get(tick)??'')+' '+line).trim())
  }
  return grouped.map((g,i)=>g.size?'['+labels[i]+']\n'+[...g].map(([t,line])=>'@'+(1+Math.floor(t/meter))+'.'+(1+t%meter)+' '+line).join('\n'):'').filter(Boolean).join('\n\n')
}

const normalize=(s:string)=>s.trim().toLowerCase().replace(/[-_ ]+/g,' ').replace(/^(verse|chorus|bridge)(\d)/,'$1 $2')
const family=(s:string)=>normalize(s).replace(/^final /,'').replace(/ \d+$/,'')

/**
 * The words each section shows. A chorus, bridge or refrain written once is
 * sung the same every time, so its later turns borrow it; verses differ, so
 * an empty one stays empty. A tag repeats the last line before it.
 */
export function fillWords(words:string[],labels:string[]){
  const has=(i:number)=>!!words[i]?.trim()
  return labels.map((label,i)=>{
    if(has(i))return words[i]
    const kind=familyOf(label)
    if(kind==='tag'){
      for(let j=i-1;j>=0;j--)if(has(j))return lyricSlides(words[j]).at(-1)??''
      return ''
    }
    if(!/^(pre )?(chorus|refrain|hook)$|^bridge$/.test(kind))return words[i]??''
    // The nearest turn before this one, then the first after it.
    for(let j=i-1;j>=0;j--)if(has(j)&&familyOf(labels[j])===kind)return words[j]
    return words.find((_,j)=>j>i&&has(j)&&familyOf(labels[j]??'')===kind)??''
  })
}

/** "[Chorus]", "## Verse 2" or a line that is only "Bridge:" names a part of the song; anything else is sung. */
export function headingOf(line:string){
  const heading=line.replace(/^#{1,6}\s*/,'').replace(/[:：]$/,'').trim()
  if(/^\[.+\]$/.test(heading)||/^(?:final |pre[- ]?)?(?:verse|chorus|bridge|refrain|intro|outro|tag|vamp|interlude|ending)(?:\s*\d+)?$/i.test(heading))return heading.replace(/^\[|\]$/g,'')
}

export function parseSong(raw:string,labels:string[]){
  const blocks:{name:string;lines:string[]}[]=[]
  let name='',lines:string[]=[]
  function flush(){
    if(lines.length)blocks.push({name,lines})
    lines=[]
  }
  const clean=raw.replace(/\r\n?/g,'\n').replace(/\[([^\]\n]+)\]\(https?:\/\/[^)\n]+\)/gi,'$1')
    .replace(/\\[ \t]*(?=\n|$)/g,'').replace(/\[([^\]\n]{1,64})\]/g,'\n[$1]\n')
  for(const row of clean.split('\n')){
    const line=row.trim()
    if(!line)continue
    const heading=headingOf(line)
    if(heading){
      flush()
      name=heading
    }else lines.push(line)
  }
  flush()
  const used=new Set<number>()
  return blocks.map(block=>{
    const key=normalize(block.name)
    const candidates=labels.map((label,i)=>({label:normalize(label),i})).filter(x=>family(x.label)===family(key))
    let target=candidates.find(x=>x.label===key&&!used.has(x.i))?.i
    if(target===undefined && key===family(key))target=candidates.find(x=>!used.has(x.i))?.i
    const number=Number(key.match(/ (\d+)$/)?.[1])
    if(target===undefined && number && candidates[number-1]){
      const slot=candidates[number-1]
      if(!used.has(slot.i)&&(slot.label===family(key)||slot.label==='final '+family(key)))target=slot.i
    }
    if(!key && blocks.length===1)target=labels.length===1?0:labels.findIndex(l=>family(l)==='verse')
    if(target!==undefined)used.add(target)
    return {name:block.name||'Unlabeled lyrics',text:block.lines.join('\n'),target:target??-1}
  })
}
