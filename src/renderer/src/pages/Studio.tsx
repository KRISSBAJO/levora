import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { usePerformance, useLiveState, useGrooves, usePreviewPlaying, useEngineStatus } from '../audio/PerformanceContext'
import type { GuestId } from '@shared/band/guests'
import { BandStage } from '../rehearse/BandStage'
import { PLACES, type PlayerId } from '../rehearse/bandView'
import { ChordPick } from '../rehearse/ChordPick'
import { Takes } from '../rehearse/Takes'
import { useSettings } from '../settings/SettingsContext'
import { useLibrary } from '../setlist/LibraryContext'
import { Icon, type IconName } from '../components/Icon'
import { Loader } from '../components/Loader'
import { BandIcon, type BandIconName } from '../band/BandIcon'
import { styleArt } from '../groove/styleArt'
import { SongMap } from '../live/stageControls'
import { beatsPerBar, describeNext, EVENT_LABEL, MAX_INTENSITY, type LiveState } from '../live/stageLogic'
import { builtInSource, partHits } from '../audio/grooveEngine'
import { MAX_TEMPO, MIN_TEMPO } from '@shared/types'
import { Kit3D } from '../drum/Kit3D'
import type { RouteId } from '../navigation'
import '../band/musicians.css'
import '../live/stageBand.css'
import './studio.css'

type Props = { onNavigate: (id: RouteId) => void }
type Session = NonNullable<ReturnType<typeof usePerformance>>

const LANES: [string, BandIconName][] = [['Cymbals','cymbal'],['Snare','snare'],['Kick','kick'],['Other','djembe']]

/** The bar being played, one lane a drum, lit as it goes by. */
function BeatLanes({controller, state}: {controller:Session['controller']; state:LiveState}) {
  const pattern = controller.displayedPattern()
  const beats = beatsPerBar(state.timeSignature)
  const spb = pattern?.groove.stepsPerBeat ?? 1
  const grid = LANES.map(() => Array<number>(beats * spb).fill(0))
  if (pattern) {
    const {groove,part,startBar} = pattern
    for (let beat=0;beat<beats;beat++) {
      for (const hit of partHits(groove,part,state.bar-startBar,beat,state.intensity,Math.random,true)) {
        const row = hit.sound === 'kick' ? 2 : ['snare','rim'].includes(hit.sound) ? 1 :
          /^(hat|ride|crash|splash)/.test(hit.sound) ? 0 : 3
        const index = beat*spb + Math.floor(hit.at*spb + 1e-6)
        grid[row][index] = Math.max(grid[row][index],hit.velocity)
      }
    }
  }
  return <div className="st-lanes" aria-hidden="true">
    {LANES.map(([label,icon],row) => <div key={label} title={label}>
      <BandIcon name={icon} size={16}/>
      {Array.from({length:beats},(_,b) => <span key={b} data-now={state.transport === 'playing' && state.beat === b+1}>
        {grid[row].slice(b*spb,(b+1)*spb).map((velocity,i) => <i key={i} style={velocity ? {background:'currentColor',opacity:.45+velocity*.55} : undefined}/>)}
      </span>)}
    </div>)}
  </div>
}

/** What a drummer does in the middle of a song. */
function Moves({controller, state, guests}: {controller:Session['controller']; state:LiveState; guests:Session['guests']}) {
  const {on, here, solo} = useSyncExternalStore(guests.subscribe, guests.getState)
  const {dispatch} = controller
  const {locked, intensity, targetIntensity:target, queuedEvent, activeEvent} = state
  const stopped = state.transport === 'stopped'
  const horns = here && (on.sax || on.trumpet)
  const move = (label:string,icon:IconName,on:boolean,disabled:boolean,act:()=>void) =>
    <button className="st-move" aria-pressed={on} disabled={locked||disabled} onClick={act}><Icon name={icon} size={24}/>{label}</button>
  return <section className="mus-panel st-moves" aria-label="Play along">
    <div className="st-energy" title={`Energy ${intensity} of ${MAX_INTENSITY}`}>
      <button aria-label="Bring down" title="Bring it down" disabled={locked||target===1} onClick={()=>dispatch({type:'bring-down'})}><Icon name="down" size={20}/></button>
      <div className="ld-ramp" role="meter" aria-label="Intensity" aria-valuemin={1} aria-valuemax={MAX_INTENSITY} aria-valuenow={intensity}>
        {Array.from({length:MAX_INTENSITY},(_,i)=><i key={i} style={{'--n':i+1} as CSSProperties} data-on={i<intensity} data-to={i>=intensity&&i<target}/>)}
      </div>
      <button aria-label="Build" title="Build it up" disabled={locked||target===MAX_INTENSITY} onClick={()=>dispatch({type:'build'})}><Icon name="up" size={20}/></button>
    </div>
    {stopped ? move('Count in','metronome',false,false,()=>dispatch({type:'count-in'})) :
      move(queuedEvent==='fillLong'?'Long fill':'Fill','fill',queuedEvent==='fill'||queuedEvent==='fillLong',false,()=>dispatch({type:'event',event:'fill'}))}
    {move('Ending','flag',queuedEvent==='ending',stopped||activeEvent==='ending',()=>dispatch({type:'event',event:'ending'}))}
    <button className="st-move" title="Tap the tempo" disabled={locked} onClick={()=>dispatch({type:'tap',at:performance.now()})}><BandIcon name="tap" size={24}/>Tap tempo</button>
    <span className="st-gap" aria-hidden="true"/>
    {(['sax','trumpet'] as const).map(id => <button key={id} className="st-move st-horn" aria-pressed={solo===id} disabled={locked} title={solo===id ? 'Back to the band' : `The ${id} takes the lead`} onClick={() => guests.spotlight(solo===id ? null : id)}><BandIcon name={id} size={24}/>{id==='sax' ? 'Sax solo' : 'Trumpet solo'}</button>)}
    <button className="st-move st-horn" disabled={locked||stopped||!horns} title={horns ? 'The horns shout together' : 'Add the sax or the trumpet first'} onClick={() => guests.hit()}><BandIcon name="brass" size={24}/>Horn hit</button>
  </section>
}

export function Studio(props: Props) {
  const perf = usePerformance()
  return perf ? <Workspace {...props} perf={perf}/> : <Loader what="Rehearse" />
}

function Workspace({ perf, onNavigate }: Props & { perf: Session }) {
  const { settings, update } = useSettings()
  const { grooves } = useGrooves()
  const lib = useLibrary()
  const { controller, engine } = perf
  const state = useLiveState(controller)
  const audio = useEngineStatus(engine)
  const guests = useSyncExternalStore(perf.guests.subscribe, perf.guests.getState)
  const [favorites, setFavorites] = useState<string[]>(readFavorites)
  // Open the list at the groove in use.
  const grooveList = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const ul = grooveList.current, on = ul?.querySelector<HTMLElement>('[data-on=true]')
    if (ul && on) ul.scrollLeft = on.offsetLeft - (ul.clientWidth - on.offsetWidth) / 2
  }, [state.timeSignature, state.feel, !!state.songTitle])
  if (!settings) return null
  const { dispatch } = controller
  const { timeSignature: meter, locked, sections, sectionIndex, transport } = state
  const stopped = transport === 'stopped'
  const feel = state.nextFeel ?? state.feel
  const available = grooves.filter(g => g.timeSignature === meter)
  const selected = available.find(g => g.id === settings.grooveSlots[meter][feel]) ?? builtInSource(meter, feel)
  const band = settings.band
  const song = !!state.songTitle
  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites, id]
    localStorage.setItem('levora.starred', JSON.stringify(next))
    setFavorites(next)
  }
  const playing = song ? controller.displayedPattern()?.groove ?? controller.upcoming()?.groove ?? selected : selected
  const list = [...available].sort((a,b) => Number(favorites.includes(b.id))-Number(favorites.includes(a.id)))
  const section = sections[sectionIndex]
  const event = state.activeEvent && EVENT_LABEL[state.activeEvent]
  const ownChords = sections.some(s => s.chords)
  const sounding = ownChords ? [] : controller.band.chordsFor(state).flat().map(c => c.symbol)
  const chord = stopped ? null : controller.band.chordNow(state)?.symbol ?? null
  const isGuest = (id: PlayerId): id is GuestId => id in guests.on
  const on = (id: PlayerId): boolean => isGuest(id) ? guests.here && guests.on[id] : band[id].on
  const who = Object.fromEntries(PLACES.map(p => [p.id, on(p.id)])) as Record<PlayerId,boolean>
  const tap = (id: PlayerId) => isGuest(id) ? perf.guests.invite(id) : void update({band:{...band,[id]:{...band[id],on:!band[id].on}}})
  const about = (id: PlayerId) => {
    const name = PLACES.find(p => p.id === id)!.name.toLowerCase()
    if (isGuest(id) && guests.on[id] && guests.missing[id]) return `The recordings of the ${name} could not be opened`
    return on(id) ? `Rest the ${name}` : `Add the ${name}` + (isGuest(id) ? ` (${guests.sounds[id]})` : '')
  }
  return <div className="studio">
    <header>
      <h1>Rehearse</h1>
      <label className="st-service" title="What to rehearse"><Icon name="list" size={17}/>
        <select aria-label="Service" disabled={locked || !stopped} value={lib.stageSetlist?.id ?? ''} onChange={e => lib.setStage(e.target.value)}>
          <option value="">Free play</option>
          {lib.stageSetlist && !lib.setlists.some(s => s.id === lib.stageSetlist!.id) && <option value={lib.stageSetlist.id}>{lib.stageSetlist.name}</option>}
          {lib.setlists.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <button className="mus-toggle" title={song ? 'This song brings its own chords' : band.vamp || 'No chords set'} onClick={() => onNavigate('musicians')}><BandIcon name="chords" size={18}/>Sounds and chords</button>
      <button className="mus-toggle" onClick={() => onNavigate('mixer')}><Icon name="sliders" size={17}/>Mixer</button>
      <button className="mus-toggle st-go" onClick={() => onNavigate('live-stage')}><Icon name="stage" size={18}/>Live Stage</button>
    </header>

    <section className="st-stage" aria-label="Now playing">
        <i className="st-art" style={styleArt(playing.genre)} aria-hidden="true"/>
        <BandStage engine={engine} on={who} lead={guests.solo} about={about} disabled={locked} onTap={tap} playing={!stopped} praise={state.feel === 'praise'} energy={state.intensity}>
          <Kit3D engine={engine} disabled={locked}/>
        </BandStage>
        <div className="st-title">
          <small>{locked ? 'Locked' : transport === 'count-in' ? 'Count in' : stopped ? 'Ready' : 'Playing'} · {meter}</small>
          <h2>{state.songTitle || (stopped ? controller.upcoming()?.groove.name || selected.name : state.grooveName)}</h2>
          <p>{section?.name}{!stopped && transport !== 'count-in' && <> · bar {state.barInSection} of {section?.bars}</>}</p>
          <div className="st-beats" aria-hidden="true">{Array.from({length:beatsPerBar(meter)},(_,i) => <i key={i} data-on={transport==='playing' && state.beat===i+1}/>)}</div>
          <p className="st-next" aria-live="polite">{transport === 'count-in' ? state.countInLeft+' to go' : <>{event && event+' · '}{describeNext(state)}</>}</p>
          {!ownChords && <ChordPick sounding={sounding} now={chord} shift={band.transpose} disabled={locked} onPick={vamp => void update({band:{...band,vamp}})} onWrite={() => onNavigate(song ? 'setlists' : 'musicians')}/>}
        </div>
        {chord && <strong className="st-chord" aria-hidden="true">{chord}</strong>}
        <Takes tape={perf.tape} engine={engine} name={state.songTitle || playing.name} playing={!stopped}/>
        <button className="st-gear" aria-label="Edit kit" title={`Change the drums (${audio?.kitName || 'Drum kit'})`} onClick={() => onNavigate('drum-studio')}><Icon name="gear" size={19}/></button>
        <BeatLanes controller={controller} state={state}/>
      </section>

      <section className="mus-panel st-grooves" aria-label="Groove">
        <div className="mus-segments" role="group" aria-label="Feel">
          {(['worship','praise'] as const).map(f => <button key={f} disabled={locked} aria-pressed={state.feel === f} data-next={state.nextFeel === f}
            title={state.nextFeel === f ? 'From the next bar' : undefined} onClick={() => dispatch({type:'feel',feel:f})}><Icon name={f === 'worship' ? 'wave' : 'hands'} size={18}/>{f === 'worship' ? 'Worship' : 'Praise'}</button>)}
        </div>
        {song ? <div className="st-song">
          <i style={styleArt(playing.genre)} aria-hidden="true"/>
          <strong>{state.songTitle}</strong>
          <p>This song chooses its own grooves</p>
          <button className="mus-toggle" disabled={locked || !stopped} title={stopped ? undefined : 'Stop first'} onClick={() => lib.setStage('')}><BandIcon name="kick" size={18}/>Play freely</button>
        </div> : <>
          <ul ref={grooveList} aria-label="Free play groove">
            {list.map(g => { const on = g.id === selected.id, star = favorites.includes(g.id); return <li key={g.id} data-on={on}>
              <button disabled={locked} aria-pressed={on} title={g.description} onClick={() => void update({grooveSlots:{...settings.grooveSlots,[meter]:{...settings.grooveSlots[meter],[feel]:g.id}}})}>
                <i style={styleArt(g.genre)} aria-hidden="true"/><span>{g.name}<small>{g.bpm} BPM</small></span></button>
              <button aria-label={(star ? 'Remove ' : 'Add ')+g.name+(star ? ' from favourites' : ' to favourites')} aria-pressed={star} title={star ? 'A favourite' : 'Keep at the top'} onClick={() => toggleFavorite(g.id)}>{star ? '★' : '☆'}</button>
            </li>})}
          </ul>
          {stopped && state.bpm !== selected.bpm && <button className="mus-toggle st-bpm" disabled={locked} onClick={() => dispatch({type:'set-bpm',bpm:selected.bpm})}><Icon name="metronome" size={17}/>Use {selected.bpm} BPM</button>}
        </>}
        <div className="st-links">
          <button onClick={() => onNavigate('groove-library')}><Icon name="library" size={17}/>All grooves</button>
          <button onClick={() => onNavigate('pattern-editor')}><Icon name="grid" size={17}/>Edit the beat</button>
        </div>
      </section>

    <SongMap state={state} dispatch={dispatch}/>

    <Moves controller={controller} state={state} guests={perf.guests}/>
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
  const {recording} = useSyncExternalStore(perf.tape.subscribe, perf.tape.getState)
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
  const art = previewing ? null : controller.displayedPattern()?.groove ?? controller.upcoming()?.groove
  return <section aria-label="Playback" className="player" data-playing={!stopped || previewing}>
    <button className="player-what" title="Rehearse" onClick={() => onNavigate('studio')}>
      <i style={styleArt(art?.genre ?? 'all')} aria-hidden="true"/>
      <span><strong>{previewing ? 'Pattern preview' : (!stopped && s.grooveName) || controller.upcoming()?.groove.name || 'Session'}</strong>
      <small>{previewing ? 'Auditioning' : (s.songTitle || 'Free play')+' · '+(stopped ? s.timeSignature : 'bar '+s.bar+', beat '+s.beat)}</small></span>
    </button>
    <div className="player-keys">
      {!previewing && <button className="player-round" aria-label="Repeat section" title="Repeat this section" aria-pressed={s.repeat} disabled={s.locked} onClick={() => dispatch({type:'repeat'})}><Icon name="repeat" size={19}/></button>}
      {!previewing && <button className="player-play" aria-label="Play session" title="Play" aria-pressed={!stopped} disabled={!stopped || s.locked} onClick={start}><Icon name="play" size={24} className="fill-current"/></button>}
      <button className="player-round player-stop" aria-label="Stop playback" title="Stop" onClick={stop}><Icon name="stop" size={19} className="fill-current"/></button>
    </div>
    <div className="player-end">
      {recording && <button className="player-rec" title="Stop recording and keep it" onClick={() => perf.tape.stop()}><i aria-hidden="true"/>Recording</button>}
      {!previewing && <div className="mus-key" role="group" aria-label="Tempo">
        <button aria-label="Slower" title="Slower" disabled={s.locked || s.bpm <= MIN_TEMPO} onClick={() => dispatch({type:'set-bpm',bpm:s.bpm-1})}><Icon name="minus" size={18}/></button>
        <span><strong>{s.bpm}</strong><small>BPM</small></span>
        <button aria-label="Faster" title="Faster" disabled={s.locked || s.bpm >= MAX_TEMPO} onClick={() => dispatch({type:'set-bpm',bpm:s.bpm+1})}><Icon name="plus" size={18}/></button>
      </div>}
      <button className="player-panic" title="Cut all sound now (Esc)" onClick={panic}><Icon name="octagon" size={18}/>Panic</button>
    </div>
  </section>
}
