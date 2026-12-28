import {lyrics} from '../display/frame'
import {ScoreImport} from './ScoreImport'
import {stageBands,stageScores,writtenMeters} from './repertoire'
import {themes} from '../audio/carolThemes'
import { memo, useEffect, useRef, useState } from 'react'
import { PART_LABEL, type PartId } from '@shared/groove'
import { useEngineStatus } from '../audio/PerformanceContext'
import { Icon } from '../components/Icon'
import { useLibrary } from '../setlist/LibraryContext'
import { beatsPerBar, type LiveState } from './stageLogic'
import {africanSongs,repertoire} from './repertoire'

const lanes = ['Kick', 'Snare', 'Hats', 'Toms', 'Cymbals', 'Percussion']
const ticks = Array.from({length:120},(_,i)=>i)
export function VariationDial({state,engine,start}:{state:LiveState;engine:Parameters<typeof useEngineStatus>[0];start?:PartId}) {
  const scope = useRef<HTMLDivElement>(null)
  const beats = beatsPerBar(state.timeSignature)
  const counting = state.transport==='count-in'
  const ready = state.transport==='stopped'
  const beat = counting ? (state.countInBars*beats-state.countInLeft)%beats+1 : state.beat
  const part = ready ? start : state.part
  const section = state.sections[state.sectionIndex]
  const fraction = ready ? 0 : counting ? beat/beats : ((state.barInSection-1)+beat/beats)/section.bars
  useEffect(()=>{
    if (!engine) return
    const root=scope.current!
    const pending=new Set<number>()
    const bars=root.querySelectorAll<HTMLElement>('.voice-strip i')
    const spokes=root.querySelectorAll<SVGLineElement>('.hit-spokes line')
    const clear=()=>{
      pending.forEach(t=>window.clearTimeout(t))
      pending.clear()
      root.getAnimations?.({subtree:true}).forEach(a=>a.cancel())
    }
    const release=engine.onDrumHit((id,delay,velocity)=>{
      if(!id) return clear()
      const lane=/kick/i.test(id)?0:/snare|rim/i.test(id)?1:/hat/i.test(id)?2:/tom/i.test(id)?3:/crash|ride|splash/i.test(id)?4:5
      const timer=window.setTimeout(()=>{
        pending.delete(timer)
        const strength=Math.min(1,velocity)
        bars[lane]?.animate?.([{transform:'scaleX('+strength+')'},{transform:'scaleX(0)'}],340)
        if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        for(let i=0;i<10;i++){
          const el=spokes[lane*10+i]
          el?.animate?.([{transform:'scale('+(1+strength*(.045+.07*Math.sin(i*Math.PI/10)))+')',opacity:1},{transform:'scale(1)',opacity:.35}],270)
        }
      },delay)
      pending.add(timer)
    })
    return ()=>{release();clear()}
  },[engine])
  return <div className="variation" ref={scope}>
    <div className="dial">
      <svg viewBox="-160 -160 320 320" aria-hidden="true">
        <defs><linearGradient id="copper" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ffe1a6"/><stop offset=".5" stopColor="#ffad59"/><stop offset="1" stopColor="#d36e45"/>
        </linearGradient></defs>
        <circle r="111" fill="none" stroke="url(#copper)" opacity={ready ? .55 : .2} strokeWidth="11"/>
        <circle r="111" fill="none" stroke="url(#copper)" strokeWidth="11" strokeLinecap="round" transform="rotate(-90)" pathLength="1" strokeDasharray={fraction+' 1'} opacity={fraction?1:0}/>
        <circle r="99" fill="none" stroke="var(--line)"/>
        {ticks.map(i=><line key={i} y1="-121" y2={i%5?'-125':'-130'} transform={'rotate('+i*3+')'} stroke={i%5?'var(--line-strong)':'var(--muted)'} strokeWidth="1.8"/>)}
        <g className="hit-spokes">{ticks.slice(0,60).map(i=><g key={i} transform={'rotate('+(i*6+3)+')'}>
          <line y1="-133" y2="-139" stroke="var(--accent)" strokeWidth="3" opacity=".35"/>
        </g>)}</g>
        {Array.from({length:beats},(_,i)=><circle key={i} r={i===beat-1&&!ready?5:3} cy="-90" transform={'rotate('+i*360/beats+')'} fill={i===beat-1&&!ready?'var(--accent)':'var(--line-strong)'}/>)}
      </svg>
      <div className="dial-label"><small>{counting?'Count in':ready?'Starting part':'Variation'}</small>
        <strong>{counting?state.countInLeft:part?PART_LABEL[part]:'Ready'}</strong>
        <span>Beat {ready?'–':beat} / {beats}</span>
      </div>
    </div>
    <div className="voice-strip" aria-label="Drum hit velocity">{lanes.map(name=><div key={name}><b><i/></b>{name}</div>)}</div>
  </div>
}

const categories=['All','Signature','Christmas','Hymns','African','Grooves','My songs']
export const SongShelf = memo(function SongShelf({state}:{state:LiveState}){
  const lib=useLibrary()
  const [query,setQuery]=useState('')
  const [category,setCategory]=useState('All')
  // On a narrow stage the list drops down over the page, only when asked for: it never opens by itself or moves the controls.
  const [open,setOpen]=useState(false)
  const shelf=useRef<HTMLElement>(null)
  useEffect(()=>{
    if(!open)return
    const away=(e:Event)=>{if(!shelf.current?.contains(e.target as Node))setOpen(false)}
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}
    window.addEventListener('pointerdown',away,true)
    window.addEventListener('keydown',key,true)
    return ()=>{window.removeEventListener('pointerdown',away,true);window.removeEventListener('keydown',key,true)}
  },[open])
  const locked=state.locked || state.transport!=='stopped'
  const items=[...lib.songs.map(song=>({category:'My songs',song})),...africanSongs,...repertoire]
  const matches=items.filter(({category:c,song})=>{
    const text=[song.title,c,song.timeSignature,song.bpm,song.artist,c==='Hymns'&&query.trim()?lyrics[song.title]?.join(' '):''].join(' ').toLowerCase()
    return (category==='All'||(category==='African'?/africa|nigeria|yoruba|igbo|ghana|south african/i.test(c):c.startsWith(category))) && query.trim().toLowerCase().split(/\s+/).every(term=>text.includes(term))
  })
  if(category==='Hymns')matches.sort((a,b)=>a.song.title.localeCompare(b.song.title))
  const list=useRef<HTMLDivElement>(null)
  return <aside className="song-shelf" ref={shelf} data-open={open} aria-label="Song & groove library">
    <header><Icon name="library" size={19}/>Song library <small>{matches.length}</small>
      <button className="browse" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Close':'Browse'}</button>
      <button disabled={locked} onClick={()=>lib.setStage('')}>Free play</button>
      <ScoreImport locked={locked} onLoad={(id,title)=>{setCategory(repertoire.find(r=>'starter:'+r.song.id===id)?.category.startsWith('African')?'African':'Hymns');setQuery(title);lib.setStage(id)}}/>
    </header>
    <label><Icon name="search" size={17}/><input type="search" aria-label="Search songs" placeholder={state.transport!=='stopped'?'Stop to load another song':'Search songs, grooves, BPM'} value={query} onFocus={()=>setOpen(true)}
      onChange={e=>{setQuery(e.target.value);list.current!.scrollTop=0}} onKeyDown={e=>{if(e.key==="Enter" && matches.length){const {song,category:c}=matches[0];lib.setStage((c==="My songs"?"song:":"starter:")+song.id);setOpen(false);e.currentTarget.blur()}}} disabled={locked}/></label>
    <div className="shelf-list"><div className="filters">{categories.map(cat=><button key={cat} aria-pressed={category===cat} onClick={()=>{setCategory(cat);list.current!.scrollTop=0}}>{cat}</button>)}</div>
    <div className="song-list" ref={list}>
      {matches.map(({category:c,song})=>{
        const id=(c==='My songs'?'song:':'starter:')+song.id
        const active=lib.stageSetlist?.id===id
        const score=stageScores.get(song.grooves[song.feel])
        const kind=song.id.startsWith('winners-praise-')?'Band demo':stageBands.has(id)?'Full band':score?(themes.has(score.description)?'Melody + drums':'Drum chart'):c==='African praise'?'Praise groove':c.replace(/^Grooves . /,'')
        return <button key={id} aria-pressed={active} disabled={locked} onClick={()=>{lib.setStage(id);setOpen(false)}}>
          <span className="cover" data-kind={c.split(' ')[0]}><Icon name={active?'check':c==='Christmas'?'spark':c==='Hymns'?'library':c.startsWith('African')?'drum':'wave'} size={18}/></span>
          <span><strong title={song.title}>{song.title}</strong><small>{kind}{c==='Hymns'&&lyrics[song.title]?.some(Boolean)?' + lyrics':''} · {writtenMeters.get(song.title)??song.timeSignature}</small></span>
          <span>{song.bpm}<small>BPM</small></span>
        </button>
      })}
      {!matches.length && <p>{category==='My songs'&&!lib.songs.length?'Create a song in Setlists to see it here.':'No matches. Try another title or category.'}</p>}
    </div>
    </div>
    {locked&&<p>{state.locked?'Stage locked':'Stop to load another song'}</p>}
  </aside>
},(a,b)=>a.state.locked===b.state.locked && a.state.transport===b.state.transport)
