import {cinematics,isCinematic,isMotion,type Cinematic,type Motion} from './looks'

/** What the operator chose for the screen people see before the first lyric. */
export type OpeningChoice={scene:Cinematic|Motion;title:string;minutes:number}
/** What the projection window is sent. `until` is a clock time, so a reconnect never restarts the countdown. */
export type OpeningData=OpeningChoice&{church:string;logo?:string;until?:number}
export const countdowns=[0,1,3,5,10,15] as const
export const messages=['Welcome','Worship begins soon','Be still, and know','Come, let us worship','Merry Christmas']
export const moods:Record<Cinematic|Motion,string>={
  Glory:'Golden light breaking in',Heavens:'A sky full of stars','Northern Lights':'Aurora over still water',
  'Rose Window':'Cathedral glass, lit by the sun','Living Water':'Sunlight beneath the surface',
  'Holy Fire':'Flame and rising embers',Cloudbreak:'First light through the clouds','Royal Veil':'Folds of royal silk',
  Aurora:'Slow colour in the dark',Embers:'Sparks rising from a fire',Starlight:'Drifting through the stars',Rays:'Cool light from above',
  Tide:'Moonlight on the sea',Bokeh:'Soft warm lights',Silk:'Threads of light',Candlelight:'A hundred quiet flames',
  Rainfall:'Rain and city lights',Snowfall:'A silent winter night','Liquid Gold':'Molten, slow and rich',Prism:'Light through crystal'
}
export const firstOpening:OpeningChoice={scene:'Glory',title:'Welcome',minutes:0}
export const openingKey='levora.opening.v1'
export function readOpening():OpeningChoice{
  try{
    const v=JSON.parse(localStorage.getItem(openingKey)??'null')
    if(!v||typeof v!=='object')return firstOpening
    return {
      scene:isCinematic(v.scene)||isMotion(v.scene)?v.scene:cinematics[0],
      title:typeof v.title==='string'?v.title.slice(0,60):firstOpening.title,
      minutes:(countdowns as readonly number[]).includes(v.minutes)?v.minutes:0
    }
  }catch{return firstOpening}
}
/** Whole seconds left, rounded up so 5:00 shows for a full second. */
export const secondsLeft=(until:number,now:number)=>Math.max(0,Math.ceil((until-now)/1000))
export const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
