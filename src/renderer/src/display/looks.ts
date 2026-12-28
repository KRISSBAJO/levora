export const stills=['Midnight','Sapphire','Royal','Merlot','Sanctuary','Dawn','Evergreen','Vellum','Horizon','Calvary',
  'Marble','Bethlehem','Empty Tomb','Chapel Light','Golden Fields','Canvas'] as const
export const motions=['Aurora','Embers','Starlight','Rays','Tide','Bokeh','Silk','Candlelight','Rainfall','Snowfall','Liquid Gold','Prism'] as const
/** Generated live on the graphics card: see cinemaShaders.ts. */
export const cinematics=['Glory','Heavens','Northern Lights','Rose Window','Living Water','Holy Fire','Cloudbreak','Royal Veil'] as const
export type Cinematic=typeof cinematics[number]
export const isCinematic=(theme:string):theme is Cinematic=>(cinematics as readonly string[]).includes(theme)
export type Motion=typeof motions[number]
export type Still=typeof stills[number]
/** Everything the graphics engine can draw. Midnight stays plain black and needs no drawing. */
export type Scene=Cinematic|Motion|Exclude<Still,'Midnight'>
export type Theme=Still|Motion|Cinematic|'Photo'
export const isMotion=(theme:string):theme is Motion=>(motions as readonly string[]).includes(theme)
export const isStill=(theme:string):theme is Still=>(stills as readonly string[]).includes(theme)
export const drawn=(theme:Theme):theme is Scene=>theme!=='Midnight'&&theme!=='Photo'
export const fonts={Modern:'inherit',Classic:'Georgia, serif',Humanist:'"Segoe UI", sans-serif',Bold:'Arial, sans-serif'}
export type Look={
  theme:Theme; dim:number; speed:number; paused:boolean; size:number; spacing:number; margin:number
  color:string; font:keyof typeof fonts; weight:number; caps:boolean; shadow:boolean
  align:'left'|'center'|'right'; position:'start'|'center'|'end'
  church:string; logo?:string; photo?:string; fit:'cover'|'contain'; logoSize:number; corner:'left'|'right'
}
export const base:Look={
  theme:'Midnight',dim:26,speed:100,paused:false,size:100,spacing:117,margin:4,
  color:'#ffffff',font:'Modern',weight:750,caps:false,shadow:true,align:'center',position:'center',
  church:'',fit:'cover',logoSize:7,corner:'left'
}
export const presets:Record<string,Partial<Look>>={
  'Back row':{theme:'Midnight',size:118,weight:800},
  'Sunday worship':{theme:'Aurora',dim:38,speed:65},
  'Hymn book':{theme:'Vellum',font:'Classic',weight:600,color:'#261c15',shadow:false,dim:0,size:90},
  'Christmas Eve':{theme:'Starlight',color:'#fff3d1',font:'Classic',weight:700},
  'Praise night':{theme:'Embers',caps:true,weight:850,spacing:108},
  'Lower third':{theme:'Sapphire',align:'left',position:'end',size:58,margin:7},
  'Prayer':{theme:'Calvary',size:82,font:'Humanist',dim:32}
}
export function themed(look:Look,theme:Theme):Look{
  if(theme==='Vellum')return {...look,theme,color:'#261c15',dim:0,shadow:false}
  // These scenes are bright and moving, so words need a little more shade behind them.
  const dim=isCinematic(theme)?Math.max(look.theme==='Vellum'?base.dim:look.dim,36):look.theme==='Vellum'?base.dim:look.dim
  if(look.theme==='Vellum')return {...look,theme,dim,color:base.color,shadow:true}
  return {...look,theme,dim}
}
export const lookKey='levora.look.v1'
export function readLook():Look{
  try{return {...base,...JSON.parse(localStorage.getItem(lookKey) || '{}')}}catch{return base}
}
