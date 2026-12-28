import type {Hymn} from '../live/readHymn'

// YIN normalized difference on a 40 ms vocal window at 8 kHz.
function pitch(x:Float32Array,start:number,d:Float32Array){
  let energy=0
  for(let i=0;i<200;i++)energy+=x[start+i]**2
  if(energy<.0008)return 0
  let sum=0
  for(let lag=1;lag<=116;lag++){
    let diff=0
    for(let i=0;i<200;i++)diff+=(x[start+i]-x[start+i+lag])**2
    sum+=diff
    d[lag]=sum?diff*lag/sum:1
    const t=lag-1
    if(t>=8&&d[t]<.19&&d[t]<d[t-1]&&d[t]<=d[lag]){
      const period=t+.5*(d[t-1]-d[lag])/(d[t-1]+d[lag]-2*d[t])
      return Math.round(69+12*Math.log2(8000/period/440))
    }
  }
  return 0
}

export async function vocalBars(x:Float32Array,bpm:number,offset:number,count:number,signal?:AbortSignal){
  const bars:Hymn['bars']=Array.from({length:count},()=>[])
  const d=new Float32Array(117)
  // Vote over each sixteenth to suppress breaths, vibrato and short pitch errors.
  for(let step=0;step<count*16;step++){
    if(step%128===0){
      await new Promise(resolve=>setTimeout(resolve,0))
      signal?.throwIfAborted()
    }
    const from=Math.round(8000*(offset+step*15/bpm))
    const votes=new Map<number,number>()
    let frames=0
    for(let i=from;i<from+120000/bpm&&i+316<=x.length;i+=160){
      const note=pitch(x,i,d)
      if(note)votes.set(note,(votes.get(note)??0)+1)
      frames++
    }
    const top=[...votes].sort((a,b)=>b[1]-a[1])[0]
    if(!top||top[1]<Math.max(2,frames*.4))continue
    const bar=bars[Math.floor(step/16)],at=step%16/4,last=bar.at(-1)
    if(last&&last.midi===top[0]&&last.at+last.beats===at)last.beats+=.25
    else bar.push({midi:top[0],at,beats:.25})
  }
  return bars
}

export function vocalWords(parts:{seconds:number;text:string}[],bpm:number,offset:number,count:number){
  const words:string[]=Array(count).fill('')
  for(const p of parts){
    const i=Math.floor((p.seconds-offset)*bpm/240)
    if(i>=0&&i<count)words[i]=(words[i]+' '+p.text.trim()).trim()
  }
  return words
}
