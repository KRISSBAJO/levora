import {useState} from 'react'
import {base,cinematics,fonts,isMotion,isStill,motions,presets,stills,themed,type Look,type Theme} from './looks'
import {Backdrop} from './Backdrop'

async function picture(file:File,logo:boolean){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12000000)throw Error()
  const bitmap=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,(logo?300:1600)/Math.max(bitmap.width,bitmap.height))
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio))
  canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
  canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/webp',.82)
}
export function LookPanel({look,change}:{look:Look;change:(v:Look)=>void}){
  const [tab,select]=useState('Backgrounds')
  const [set,showSet]=useState<'Cinematic'|'Motion'|'Still'|'Photo'>(()=>look.theme==='Photo'?'Photo':isMotion(look.theme)?'Motion':isStill(look.theme)&&look.theme!==base.theme?'Still':'Cinematic')
  const [message,say]=useState('')
  const patch=(values:Partial<Look>)=>change({...look,...values})
  function slider(label:string,key:'size'|'margin'|'speed'|'dim'|'spacing'|'weight'|'logoSize',min:number,max:number,step=1){
    return <label>{label}<input type="range" min={min} max={max} step={step} value={look[key]} onChange={e=>patch({[key]:+e.target.value})}/><output>{look[key]}{key==='weight'?'':'%'}</output></label>
  }
  function grid(items:readonly Theme[]){
    return <div className="swatches">{items.map(theme=><button key={theme} aria-pressed={theme===look.theme} onClick={()=>change(themed(look,theme))}>
      <Backdrop thumbnail look={{...look,theme}}/><span>{theme}</span>
    </button>)}</div>
  }
  function upload(logo:boolean){
    return <label>{logo?'Logo':'Photo'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
      const file=e.target.files?.[0];e.target.value=''
      if(!file)return
      try{const image=await picture(file,logo);patch(logo?{logo:image}:{...themed(look,'Photo'),photo:image});say('')}
      catch{say('Choose JPG, PNG or WebP under 12 MB.')}
    }}/></label>
  }
  return <section className="look-editor">
    <nav>{['Backgrounds','Text','Brand','Templates'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>select(t)}>{t}</button>)}</nav>
    {tab==='Backgrounds'&&<>
      <div className="look-sets" role="group" aria-label="Kinds of background">
        {([['Cinematic',cinematics],['Motion',motions],['Still',stills]] as const).map(([name,items])=>
          <button key={name} aria-pressed={set===name} onClick={()=>showSet(name)}>{name}<small>{items.length}</small></button>)}
        <button aria-pressed={set==='Photo'} onClick={()=>showSet('Photo')}>Photo</button>
      </div>
      {set!=='Photo'&&grid(set==='Cinematic'?cinematics:set==='Motion'?motions:stills)}
      {slider('Dim', 'dim',0,95)}
      {look.theme!=='Photo'&&!isStill(look.theme)&&<>
        {slider('Speed','speed',25,200,5)}
        <button aria-pressed={look.paused} onClick={()=>patch({paused:!look.paused})}>{look.paused?'Resume motion':'Pause motion'}</button>
      </>}
      {set==='Photo'&&<>
      {upload(false)}
      {look.photo&&<><nav><button onClick={()=>change(themed(look,'Photo'))}>Use photo</button>
        {(['contain','cover'] as const).map(f=><button key={f} aria-pressed={look.fit===f} onClick={()=>patch({fit:f})}>{f==='cover'?'Fill':'Fit'}</button>)}</nav></>}
      </>}
    </>}
    {tab==='Text'&&<>
      <label>Typeface<select value={look.font} onChange={e=>patch({font:e.target.value as Look['font']})}>{Object.keys(fonts).map(f=><option key={f}>{f}</option>)}</select><input aria-label="Text color" type="color" value={look.color} onChange={e=>patch({color:e.target.value})}/></label>
      {slider('Size','size',45,145)}{slider('Weight','weight',400,900,50)}{slider('Line height','spacing',105,155)}{slider('Margins','margin',2,16)}
      <nav>{(['left','center','right'] as const).map(a=><button key={a} aria-pressed={look.align===a} onClick={()=>patch({align:a})}>{a}</button>)}</nav>
      <nav>{(['start','center','end'] as const).map((p,i)=><button key={p} aria-pressed={look.position===p} onClick={()=>patch({position:p})}>{['Top','Middle','Bottom'][i]}</button>)}</nav>
      <nav><button aria-pressed={look.caps} onClick={()=>patch({caps:!look.caps})}>All caps</button><button aria-pressed={look.shadow} onClick={()=>patch({shadow:!look.shadow})}>Shadow</button></nav>
      <p>Size is capped to keep the whole slide visible.</p>
    </>}
    {tab==='Brand'&&<>
      <input aria-label="Church name" placeholder="Church name" maxLength={60} value={look.church} onChange={e=>patch({church:e.target.value})}/>
      {upload(true)}
      {look.logo&&<>{slider('Logo size','logoSize',3,12)}<nav>{(['left','right'] as const).map(c=><button key={c} aria-pressed={look.corner===c} onClick={()=>patch({corner:c})}>{c}</button>)}<button onClick={()=>patch({logo:undefined})}>Remove</button></nav></>}
    </>}
    {tab==='Templates'&&<>
      {Object.entries(presets).map(([name,p])=><button key={name} onClick={()=>change({...base,...p,church:look.church,logo:look.logo,photo:look.photo})}>{name} · {p.theme}</button>)}
      {['A','B','C'].map(slot=>{
        const key='levora.template.'+slot
        return <nav key={key}><button onClick={()=>{try{localStorage.setItem(key,JSON.stringify(look));say('Saved '+slot)}catch{say('Storage full. Template not saved.')}}}>Save as {slot}</button>
        <button onClick={()=>{try{const v=localStorage.getItem(key);if(v)change(JSON.parse(v));say(v?'Loaded '+slot:'Slot '+slot+' is empty')}catch{say('Cannot read template.')}}}>Load {slot}</button></nav>
      })}
    </>}
    {message&&<p role="status">{message}</p>}
    <button onClick={()=>change(base)}>Reset appearance</button>
  </section>
}
