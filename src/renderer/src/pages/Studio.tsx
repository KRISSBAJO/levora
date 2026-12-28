import { useEffect, useRef, useState } from 'react'
import { usePerformance, useLiveState, useGrooves, usePreviewPlaying, useEngineStatus } from '../audio/PerformanceContext'
import { MUSICIANS } from '../band/BandControls'
import { useSettings } from '../settings/SettingsContext'
import { useLibrary } from '../setlist/LibraryContext'
import { Icon } from '../components/Icon'
import { beatsPerBar, describeNext, EVENT_LABEL, type LiveState } from '../live/stageLogic'
import { builtInSource, partHits } from '../audio/grooveEngine'
import { PART_LABEL } from '@shared/groove'
import { MAX_TEMPO, MIN_TEMPO } from '@shared/types'
import type { InstrumentId } from '@shared/kit'
import type { RouteId } from '../navigation'
import './studio.css'

type Props = { onNavigate: (id: RouteId) => void }
type Session = NonNullable<ReturnType<typeof usePerformance>>
const voices: Record<string, InstrumentId> = {
  kick:'kick', snare:'snare', high:'tomHigh', mid:'tomMid', floor:'tomFloor',
  hat:'hatClosed', ride:'ride', crash:'crash', splash:'splash'
}
const pieces: Record<string,string> = {
  ...Object.fromEntries(Object.entries(voices).map(([key,id]) => [id,key])),
  hatPedal:'hat', hatOpen:'hat', crash2:'crash', rim:'snare'
}

function Instrument({ engine, disabled }: { engine: Session['engine']; disabled: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const rotate = useRef<HTMLButtonElement>(null)
  const [fallback, setFallback] = useState(false)
  useEffect(() => {
    const el = canvas.current!
    let closed = false
    let dispose: (() => void) | null = null
    const pending = new Set<number>()
    const clear = () => {
      pending.forEach(id => window.clearTimeout(id))
      pending.clear()
      el.dispatchEvent(new Event('silence'))
    }
    const release = engine.onDrumHit((id, delay, strength) => {
      if (!id) return clear()
      const name = pieces[id]
      if (!name || !dispose) return
      const timer = window.setTimeout(() => {
        pending.delete(timer)
        el.dispatchEvent(new CustomEvent('strike', { detail: { name, strength } }))
      }, delay)
      pending.add(timer)
    })
    const play = (event: Event) => {
      if (el.getAttribute('aria-disabled') !== 'true') void engine.audition(voices[(event as CustomEvent).detail])
    }
    el.addEventListener('playhit', play)
    void import('../../../../website/kitScene.js').then(({ mountKit }) => {
      if (closed) return
      dispose = mountKit(el, label.current!, rotate.current!, () => setFallback(true))
      if (!dispose) setFallback(true)
    }).catch(() => { if (!closed) setFallback(true) })
    return () => {
      closed = true
      release()
      clear()
      dispose?.()
      el.removeEventListener('playhit', play)
    }
  }, [engine])
  return <div className="instrument-view">
    <canvas ref={canvas} tabIndex={0} aria-disabled={disabled} hidden={fallback}
      aria-label="Play drums with keys 1 to 9, rotate with arrow keys" />
    {fallback && <div className="grid grid-cols-3 gap-2 p-6">
      {Object.entries(voices).map(([key,id]) => <button key={id} disabled={disabled} className="tool capitalize"
        onClick={() => void engine.audition(id)}>{key}</button>)}
    </div>}
    <div hidden={fallback} className="kit-caption">
      <span ref={label}>Tap a drum to play</span>
      <button ref={rotate}>Drag to rotate ↻</button>
    </div>
  </div>
}

function PerformanceDeck({controller, state}: {controller:Session['controller']; state:LiveState}) {
  const {dispatch} = controller
  const pattern = controller.displayedPattern()
  const {transport, locked, intensity, targetIntensity, queuedEvent, activeEvent} = state
  const stopped = transport === 'stopped'
  const counting = transport === 'count-in'
  const beats = beatsPerBar(state.timeSignature)
  const spb = pattern?.groove.stepsPerBeat ?? 1
  const rows = ['Cymbals','Snare','Kick','Other']
  const grid = rows.map(() => Array<number>(beats * spb).fill(0))
  if (pattern) {
    const {groove,part,startBar} = pattern
    for (let beat=0;beat<beats;beat++) {
      for (const hit of partHits(groove,part,state.bar-startBar,beat,intensity,Math.random,true)) {
        const row = hit.sound === 'kick' ? 2 : ['snare','rim'].includes(hit.sound) ? 1 :
          /^(hat|ride|crash|splash)/.test(hit.sound) ? 0 : 3
        const index = beat*spb + Math.floor(hit.at*spb + 1e-6)
        grid[row][index] = Math.max(grid[row][index],hit.velocity)
      }
    }
  }
  return <section className="panel performance-deck" aria-label="Live drum pattern">
    <div className="deck-pattern">
      <div className="flex items-center justify-between gap-2 text-xs">
        <strong className="truncate">{pattern?.groove.name ?? state.grooveName} · {pattern && PART_LABEL[pattern.part]}</strong>
        <span className="whitespace-nowrap text-accent">{counting ? 'Count in · '+state.countInLeft : stopped ? 'Ready' : 'Bar '+state.bar+' · '+state.beat+'/'+beats}</span>
      </div>
      <div className="pattern-scroll" aria-hidden="true">
        {rows.map((label,row) => <div className="drum-lane" key={label}>
          <span>{label}</span>
          {Array.from({length:beats},(_,b) => <div key={b} className={transport === 'playing' && state.beat === b+1 ? 'sounding' : ''}>
            {grid[row].slice(b*spb,(b+1)*spb).map((velocity,i) =>
              <i key={i} style={velocity ? {background:'currentColor',opacity:.5+velocity*.5} : undefined}/>)}
          </div>)}
        </div>)}
      </div>
    </div>
    <div className="cue-bank">
      <div className="flex items-center justify-between gap-2 text-xs">
        <strong>Intensity {intensity}{targetIntensity !== intensity && ' → '+targetIntensity}</strong>
        <div className="flex flex-1 gap-1" aria-hidden="true">{[1,2,3,4,5].map(n =>
          <i className={'h-1.5 flex-1 rounded '+(n<=intensity ? 'bg-accent' : 'bg-line-strong')} key={n}/>)}</div>
        <button className="studio-link" disabled={locked} onClick={()=>dispatch({type:'tap',at:performance.now()})}>Tap tempo</button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {stopped ? <button className="tool" disabled={locked} onClick={()=>dispatch({type:'count-in'})}>Count in</button> :
          <button className="tool" disabled={locked} aria-pressed={queuedEvent === 'fill' || queuedEvent === 'fillLong'}
            onClick={()=>dispatch({type:'event',event:'fill'})}>{queuedEvent === 'fillLong' ? 'Long fill' : 'Fill'}</button>}
        <button className="tool" disabled={locked || targetIntensity===5} onClick={()=>dispatch({type:'build'})}>Build</button>
        <button className="tool" disabled={locked || targetIntensity===1} onClick={()=>dispatch({type:'bring-down'})}>Down</button>
        <button className="tool" aria-pressed={queuedEvent==='ending'} disabled={locked || stopped || activeEvent==='ending'}
          onClick={()=>dispatch({type:'event',event:'ending'})}>Ending</button>
      </div>
      <p className="text-xs text-muted">{activeEvent && EVENT_LABEL[activeEvent]+' · '}{describeNext(state)}</p>
    </div>
  </section>
}

export function Studio(props: Props) {
  const perf = usePerformance()
  return perf ? <Workspace {...props} perf={perf}/> : <p className="p-8">Opening Studio…</p>
}

function Workspace({ perf, onNavigate }: Props & { perf: Session }) {
  const { settings, update } = useSettings()
  const { grooves } = useGrooves()
  const lib = useLibrary()
  const { controller, engine } = perf
  const state = useLiveState(controller)
  const audio = useEngineStatus(engine)
  const [focus,setFocus] = useState(() => localStorage.getItem('levora.studioView') !== 'kit')
  const [favorites, setFavorites] = useState<string[]>(readFavorites)
  if (!settings) return null
  const { dispatch } = controller
  const { timeSignature: meter, locked, sections, sectionIndex, transport } = state
  const stopped = transport === 'stopped'
  const feel = state.nextFeel ?? state.feel
  const available = grooves.filter(g => g.timeSignature === meter)
  const selected = available.find(g => g.id === settings.grooveSlots[meter][feel]) ?? builtInSource(meter, feel)
  const favorite = favorites.includes(selected.id)
  const band = settings.band
  const song = !!state.songTitle
  function toggleFavorite() {
    const next = favorite ? favorites.filter(id => id !== selected.id) : [...favorites, selected.id]
    localStorage.setItem('levora.starred', JSON.stringify(next))
    setFavorites(next)
  }
  return <div className="workstation">
    <header className="flex items-center justify-between gap-4">
      <h1 className="truncate text-[28px]">Studio <span className="ml-2 text-base font-medium tracking-normal text-muted">{state.songTitle || 'Free play'}</span></h1>
      <div className="flex gap-2">
        <button className="tool" onClick={() => onNavigate('mixer')}><Icon name="sliders" size={17}/> Mixer</button>
        <button className="tool lit" onClick={() => onNavigate('live-stage')}>Live Stage <Icon name="chevron" size={15} className="rotate-180"/></button>
      </div>
    </header>
    <div className="studio-grid">
      <section className="panel relative flex min-w-0 flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <h2 className="truncate font-bold">{focus ? 'Session monitor' : audio?.kitName || 'Drum kit'}</h2>
          <div className="view-switch" role="group" aria-label="Studio view">
            {['Focus','Drum kit'].map((label,i) => <button key={label} aria-pressed={focus === (i===0)}
              onClick={() => {setFocus(i===0); localStorage.setItem('levora.studioView',i===0?'focus':'kit')}}>{label}</button>)}
          </div>
          <button className="studio-link" onClick={() => onNavigate('drum-studio')}>Edit kit ↗</button>
        </div>
        {focus ? <div className="session-monitor">
          <div className="monitor-meta">
            <span>{stopped ? 'Ready' : transport === 'count-in' ? 'Count in' : 'Playing'} · {meter}</span>
            <span>{state.bpm} BPM</span>
          </div>
          <h3>{stopped ? controller.upcoming()?.groove.name || selected.name : state.grooveName}</h3>
          <div className="monitor-time">
            <span>{sections[sectionIndex]?.name}</span>
            <strong>{transport === 'count-in' ? state.countInLeft + ' to go' : 'Bar ' + state.bar + ' · Beat ' + state.beat}</strong>
          </div>
          <div className="monitor-beats" aria-hidden="true">
            {Array.from({length:beatsPerBar(meter)},(_,i) =>
              <span key={i} className={transport==='playing' && state.beat===i+1 ? 'current' : ''}>{i+1}</span>)}
          </div>
          <div className="monitor-next">{describeNext(state)}</div>
        </div> : <Instrument engine={engine} disabled={locked}/>}
      </section>
      <aside className="panel studio-controls">
        <div className="flex items-center justify-between"><h2>Groove</h2>
          <button className="studio-link" onClick={() => onNavigate('groove-library')}>Library ↗</button></div>
        <div className="flex gap-2">
          {(['worship','praise'] as const).map(f => <button key={f} disabled={locked} className="tool flex-1 capitalize"
            aria-pressed={state.feel === f} onClick={() => dispatch({type:'feel',feel:f})}>{f}{state.nextFeel === f && ' · next'}</button>)}
        </div>
        {song ? <div className="text-sm">{controller.upcoming()?.groove.name || state.grooveName} · Song arrangement</div> :
          <div className="flex gap-2">
            <select className="tool min-w-0 flex-1" aria-label="Free play groove" disabled={locked} value={selected.id}
              onChange={e => void update({grooveSlots:{...settings.grooveSlots,[meter]:{...settings.grooveSlots[meter],[feel]:e.target.value}}})}>
              {[...available].sort((a,b) => Number(favorites.includes(b.id))-Number(favorites.includes(a.id))).map(g =>
                <option key={g.id} value={g.id}>{favorites.includes(g.id) ? '★ ' : ''}{g.name}</option>)}
            </select>
            <button className="tool" aria-label="Favorite groove" aria-pressed={favorite} onClick={toggleFavorite}>{favorite ? '★' : '☆'}</button>
          </div>}
        <div className="flex justify-between text-xs text-muted">
          {!stopped ? 'Changes on next bar' : song ? meter :
          <button className="studio-link" disabled={locked} onClick={() => dispatch({type:'set-bpm',bpm:selected.bpm})}>Use {selected.bpm} BPM</button>}
          <button className="studio-link" onClick={() => onNavigate('pattern-editor')}>Pattern Editor ↗</button>
        </div>
        <div className="flex items-center justify-between border-t border-line pt-3">
          <h2>Virtual band</h2><button className="studio-link" onClick={() => onNavigate('musicians')}>Sounds &amp; chords ↗</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {MUSICIANS.map(({id,name}) => <button className="tool" key={id} disabled={locked}
            aria-pressed={band[id].on} onClick={() => void update({band:{...band,[id]:{...band[id],on:!band[id].on}}})}>
            <span className="band-dot"/>{name}</button>)}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span className="truncate">{locked ? 'Stage locked' : song ? 'Song chords' : band.vamp || 'No chords set'}</span>
          <button className="studio-link" onClick={() => onNavigate('ai-assistant')}>AI Assistant ↗</button>
        </div>
      </aside>
    </div>
    <PerformanceDeck controller={controller} state={state}/>
    <section className="panel min-w-0 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-bold">Arrangement <span className="ml-2 text-xs font-normal text-muted">{meter} · {sections.reduce((n,s) => n+s.bars,0)} bars</span></h2>
        <select className="max-w-[33%] truncate bg-surface text-sm" aria-label="Service" disabled={locked || !stopped}
          value={lib.stageSetlist?.id ?? ''} onChange={e => lib.setStage(e.target.value)}>
          <option value="">Free play</option>{lib.setlists.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="studio-link" onClick={() => onNavigate('setlists')}>Edit setlists ↗</button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto">
        {sections.map((section,i) => <button key={i} disabled={locked} aria-pressed={i === sectionIndex}
          className="tool section-block" style={{flexGrow:section.bars}} onClick={() => dispatch({type:'jump-section',index:i})}>
          <span className="block truncate">{section.name}</span>
          <span className="text-xs font-medium opacity-75">{state.nextSection === i ? 'Next bar' : section.bars+' bars'}</span>
          {i === sectionIndex && !stopped && <span className="absolute bottom-0 left-0 h-1 bg-accent"
            style={{width:100*((state.barInSection-1)+(state.beat-1)/beatsPerBar(meter))/section.bars+'%'}}/>}
        </button>)}
      </div>
    </section>
  </div>
}

export function readFavorites(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem('levora.starred') || '[]')
    return Array.isArray(data) ? data.filter(id => typeof id === 'string') : []
  } catch { return [] }
}

export function Transport(props: Props) {
  const perf = usePerformance()
  return perf && <Player {...props} perf={perf}/>
}

function Player({perf,onNavigate}: Props & {perf:Session}) {
  const {controller,preview} = perf
  const s = useLiveState(controller)
  const previewing = usePreviewPlaying()
  const { dispatch } = controller
  const stopped = s.transport === 'stopped'
  const stop = () => {preview.stop();dispatch({type:'stop'})}
  const panic = () => {preview.stop();dispatch({type:'panic'})}
  function start() {
    dispatch({type:'play'})
  }
  return <section aria-label="Playback" className="player">
    <button className="min-w-0 flex-1 text-left" onClick={() => onNavigate('studio')}>
      <span className="block truncate text-sm font-bold">{previewing ? 'Pattern preview' : (!stopped && s.grooveName) || controller.upcoming()?.groove.name || 'Session'}</span>
      <span className="block truncate text-xs text-muted">{previewing ? 'Auditioning' : (s.songTitle || 'Free play')+' · '+s.timeSignature}</span>
    </button>
    {!previewing && <>
      <button className="tool" aria-label="Repeat section" aria-pressed={s.repeat} disabled={s.locked} onClick={() => dispatch({type:'repeat'})}>↻</button>
      <button className="tool lit" aria-label="Play session" disabled={!stopped || s.locked} onClick={start}><Icon name="play" className="fill-current"/></button>
    </>}
    <button className="tool" aria-label="Stop playback" onClick={stop}><Icon name="stop" className="fill-current"/> Stop</button>
    {!previewing && <>
      <span className="hidden text-xs tabular-nums text-muted md:block">Bar {s.bar} · Beat {s.beat}</span>
      <div className="flex flex-1 items-center justify-end gap-2">
        <button className="tool" aria-label="Slower" disabled={s.locked || s.bpm <= MIN_TEMPO} onClick={() => dispatch({type:'set-bpm',bpm:s.bpm-1})}>−</button>
        <strong className="whitespace-nowrap text-sm tabular-nums">{s.bpm} BPM</strong>
        <button className="tool" aria-label="Faster" disabled={s.locked || s.bpm >= MAX_TEMPO} onClick={() => dispatch({type:'set-bpm',bpm:s.bpm+1})}>+</button>
      </div>
    </>}
    <button className="tool text-danger" onClick={panic}>Panic</button>
  </section>
}
