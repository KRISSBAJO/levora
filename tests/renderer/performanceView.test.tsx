/** Stage mode: the countdown is right, the controls stay put, and the tools wait in a drawer. */
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {readFileSync} from 'node:fs'
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {App} from '../../src/renderer/src/App'
import {createBrowserBridge} from '../../src/renderer/src/bridge'
import {SettingsProvider} from '../../src/renderer/src/settings/SettingsContext'
import {PerformanceProvider,usePerformance} from '../../src/renderer/src/audio/PerformanceContext'
import {initialLiveState,liveReducer,nextUp,queuedChanges,type LiveState,type Section} from '../../src/renderer/src/live/stageLogic'
import {followKit} from '../../src/renderer/src/audio/kitStrikes'
import {readShow,sceneFor} from '../../src/renderer/src/live/StageShow'
import {useLibrary} from '../../src/renderer/src/setlist/LibraryContext'
import {createSetlist,createSong} from '../../src/shared/setlist'
import type {TimeSignature} from '../../src/shared/types'

const form:Section[]=[{name:'Intro',bars:2},{name:'Verse',bars:3},{name:'Tag',bars:1},{name:'Outro',bars:2}]
const song=(over:Partial<LiveState>={},timeSignature:TimeSignature='4/4'):LiveState=>
  ({...initialLiveState({bpm:90,timeSignature,sections:form}),songTitle:'Test',...over})
const tick=(s:LiveState)=>liveReducer(s,{type:'tick'})

describe('the countdown',()=>{
  for(const meter of ['4/4','3/4','6/8'] as TimeSignature[])
    it('reaches one on the last beat before every change, in '+meter,()=>{
      let s=liveReducer(song({autoEnding:true},meter),{type:'play'})
      const heard:string[]=[]
      for(let guard=0;s.transport==='playing'&&guard<200;guard++){
        const promise=nextUp(s)
        const before={section:s.sectionIndex,ending:s.activeEvent==='ending'}
        const after=tick(s)
        const changed=after.sectionIndex!==before.section||after.transport!=='playing'||(after.activeEvent==='ending')!==before.ending
        expect(promise.counting).toBe(true)
        expect(promise.beats===1,JSON.stringify([promise,s.bar,s.beat])).toBe(changed)
        if(changed)heard.push(promise.name)
        s=after
      }
      expect(heard).toEqual(['Verse','Tag','Outro','Ending','End'])
    })

  it('follows a jump, a queued ending and the count-in',()=>{
    let s=liveReducer(song(),{type:'play'})
    expect(nextUp(s)).toEqual({name:'Verse',counting:true,bars:2,beats:8})
    s=liveReducer(s,{type:'jump-section',index:3})
    expect(nextUp(s)).toEqual({name:'Outro',counting:true,bars:1,beats:4})
    s=liveReducer(s,{type:'event',event:'ending'})
    expect(nextUp(s)).toMatchObject({name:'Ending',bars:1})
    const count=liveReducer(song({countInBars:2}),{type:'count-in'})
    expect(nextUp(tick(count))).toEqual({name:'Intro',counting:true,bars:2,beats:7})
  })

  it('never counts down to a change that will not come',()=>{
    const s=liveReducer(liveReducer(song(),{type:'play'}),{type:'repeat'})
    expect(nextUp(s)).toMatchObject({name:'Intro',counting:false})
    expect(nextUp({...song({transport:'playing',director:{vamp:true}})})).toMatchObject({counting:false})
    // No automatic ending: the last section goes round until someone ends it.
    let last=song({transport:'playing',sectionIndex:3})
    expect(nextUp(last)).toMatchObject({name:'Outro',counting:false})
    for(let i=0;i<8;i++)last=tick(last)
    expect(last).toMatchObject({sectionIndex:3,barInSection:1,transport:'playing'})
  })

  it('lists what the next bar brings besides the section',()=>{
    let s=liveReducer(song(),{type:'play'})
    for(const a of [{type:'event',event:'fill'},{type:'build'},{type:'feel',feel:'praise'},{type:'jump-section',index:1}] as const)s=liveReducer(s,a)
    expect(queuedChanges(s)).toEqual(['Fill','switch to Praise','build to 3'])
  })
})

let perf:NonNullable<ReturnType<typeof usePerformance>>,lib:ReturnType<typeof useLibrary>
function Probe(){lib=useLibrary();const p=usePerformance();if(p)perf=p;return null}
beforeEach(()=>{
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){} unobserve(){}})
  vi.stubGlobal('BroadcastChannel',class {postMessage(){} close(){}})
  vi.spyOn(window,'open').mockReturnValue({close:vi.fn(),closed:false} as unknown as Window)
  Object.defineProperty(document,'fonts',{configurable:true,value:new EventTarget()})
  localStorage.clear()
  location.hash='#/live-stage'
})
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()})
async function stageMode(){
  render(<SettingsProvider bridge={createBrowserBridge(localStorage)}><PerformanceProvider><Probe/><App/></PerformanceProvider></SettingsProvider>)
  fireEvent.click(await screen.findByRole('button',{name:'Stage mode'}))
}
const live=()=>perf.controller.getState()
const send=(a:Parameters<typeof perf.controller.dispatch>[0])=>act(()=>perf.controller.dispatch(a))
const desk=()=>within(screen.getByRole('region',{name:'Performance controls'}))

describe('the Performance view',()=>{
  it('shows the section, the countdown and the main controls, and no setup tools',async()=>{
    await stageMode()
    expect(within(screen.getByRole('region',{name:'Current section'})).getByText('Intro')).toBeInTheDocument()
    expect(screen.getByRole('timer',{name:'4 bars to Verse'})).toBeInTheDocument()
    for(const name of [/^Play/,/^Stop/,/^Fill/,/^Build/,/^Ending/])expect(desk().getByRole('button',{name})).toBeInTheDocument()
    expect(document.querySelector('.perf-view .perf-desk')).toBeNull()
    expect(document.querySelector('.song-shelf')).toBeNull()
    expect(screen.queryByRole('region',{name:'Live Band Director'})).toBeNull()
  })

  it('every button does its job',async()=>{
    await stageMode()
    fireEvent.click(desk().getByRole('button',{name:/^Play/}))
    expect(live().transport).toBe('playing')
    fireEvent.click(desk().getByRole('button',{name:/^Fill/}));expect(live().queuedEvent).toBe('fill')
    fireEvent.click(desk().getByRole('button',{name:/^Ending/}));expect(live().queuedEvent).toBe('ending')
    fireEvent.click(desk().getByRole('button',{name:/^Build/}));expect(live().targetIntensity).toBe(3)
    fireEvent.click(desk().getByRole('button',{name:/^Bring Down/}));expect(live().targetIntensity).toBe(2)
    fireEvent.click(desk().getByRole('button',{name:/^Praise/}));expect(live().nextFeel).toBe('praise')
    fireEvent.click(desk().getByRole('button',{name:/^Repeat/}));expect(live().repeat).toBe(true)
    fireEvent.pointerDown(desk().getByRole('button',{name:/^Stop/}),{button:0})
    expect(live().transport).toBe('stopped')
  })

  it('shows the order of service, and changes song only between songs',async()=>{
    await stageMode()
    expect(screen.queryByRole('navigation',{name:'Order of service'})).toBeNull()
    await act(async()=>{
      await lib.save('song',createSong('a','First song'))
      await lib.save('song',createSong('b','Second song'))
      await lib.save('setlist',{...createSetlist('s','Sunday'),items:[{id:'a',kind:'song',songId:'a',label:'',bpm:null,feel:'worship',timeSignature:'4/4'},{id:'b',kind:'song',songId:'b',label:'',bpm:null,feel:'worship',timeSignature:'4/4'}]})
    })
    act(()=>lib.setStage('s',0))
    const order=within(await screen.findByRole('navigation',{name:'Order of service'}))
    fireEvent.click(order.getByRole('button',{name:/Second song/}))
    await waitFor(()=>expect(live().songTitle).toBe('Second song'))
    expect(order.getByRole('button',{name:/Second song/})).toHaveAttribute('aria-current','true')
    send({type:'play'})
    expect(order.getByRole('button',{name:/First song/})).toBeDisabled()
  })

  it('counts beats in the last bar',async()=>{
    await stageMode()
    send({type:'play'});send({type:'jump-section',index:2})
    expect(screen.getByRole('timer',{name:'4 beats to Chorus'})).toBeInTheDocument()
    expect(screen.getByRole('region',{name:'Next section'})).toHaveAttribute('data-soon','true')
  })

  it('the tools open and close without stopping the band, and Panic works over them',async()=>{
    await stageMode();send({type:'play'})
    fireEvent.click(screen.getByRole('button',{name:'Tools'}))
    const drawer=within(screen.getByRole('complementary',{name:'Tools'}))
    expect(drawer.getByLabelText('Search songs')).toBeInTheDocument()
    fireEvent.click(drawer.getByRole('tab',{name:'Moments'}))
    expect(drawer.getByRole('region',{name:'Live Band Director'})).toBeInTheDocument()
    fireEvent.change(drawer.getByLabelText('Live tempo'),{target:{value:'101'}})
    expect(live()).toMatchObject({bpm:101,transport:'playing'})
    expect(screen.getByRole('timer')).toBeInTheDocument()
    fireEvent.click(drawer.getByRole('button',{name:'Close tools'}))
    expect(screen.queryByRole('complementary',{name:'Tools'})).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'Tools'}))
    fireEvent.keyDown(screen.getByLabelText('Live tempo'),{key:'Escape'})
    expect(live().transport).toBe('stopped')
  })

  it('a mute set in the tools survives closing them and leaving stage mode',async()=>{
    await stageMode()
    fireEvent.click(screen.getByRole('button',{name:'Tools'}))
    fireEvent.click(screen.getByRole('tab',{name:'Levels'}))
    const mute=()=>screen.getAllByRole('button',{name:/^Mute/,hidden:true})[0]
    fireEvent.click(mute())
    expect(mute()).toHaveAttribute('aria-pressed','true')
    fireEvent.click(screen.getByRole('button',{name:'Close tools'}))
    fireEvent.click(screen.getByRole('button',{name:'Exit stage'}))
    expect(mute()).toHaveAttribute('aria-pressed','true')
  })

  it('entering and leaving stage mode keeps the projector open',async()=>{
    await stageMode()
    fireEvent.click(screen.getByRole('button',{name:'Exit stage'}))
    fireEvent.click(screen.getByRole('button',{name:'Start display'}))
    fireEvent.click(screen.getByText('Open the display'))
    const shown=vi.mocked(window.open).mock.results[0].value as {close:ReturnType<typeof vi.fn>}
    fireEvent.click(screen.getByRole('button',{name:'Stage mode'}))
    fireEvent.click(screen.getByRole('button',{name:'Exit stage'}))
    expect(shown.close).not.toHaveBeenCalled()
  })

  it('locked, only Stop is left',async()=>{
    await stageMode();send({type:'play'});send({type:'lock',locked:true})
    const free=desk().getAllByRole('button').filter(b=>!(b as HTMLButtonElement).disabled)
    expect(free.map(b=>b.textContent)).toEqual([expect.stringMatching(/^Stop/)])
  })
})

describe('the stage show',()=>{
  it('strikes the kit when a drum is heard, and Panic cancels what has not sounded',()=>{
    vi.useFakeTimers()
    try{
      let hit!:(id:string|null,delay:number,strength:number)=>void
      const strike=vi.fn(),silence=vi.fn(),off=vi.fn()
      const ahead=vi.fn()
      const stop=followKit({onDrumHit:((l:typeof hit)=>{hit=l;return off}) as never},strike,silence,ahead)
      hit('kick',100,.8);hit('hatOpen',100,.5);hit('clickHigh',0,1)
      expect(strike).not.toHaveBeenCalled()
      expect(ahead.mock.calls).toEqual([['kick',100],['hat',100]])
      vi.advanceTimersByTime(100)
      expect(strike.mock.calls).toEqual([['kick',.8,false],['hat',.5,true]])
      hit('snare',100,1);hit(null,0,0)
      vi.advanceTimersByTime(500)
      expect(strike).toHaveBeenCalledTimes(2);expect(silence).toHaveBeenCalledOnce()
      stop();expect(off).toHaveBeenCalledOnce()
    }finally{vi.useRealTimers()}
  })

  it('never builds the kit on the main thread, where it would cost the band beats',()=>{
    expect(readFileSync('src/renderer/src/live/StageShow.tsx','utf8')).not.toMatch(/kitScene|prismStage/)
    expect(readFileSync('src/renderer/src/live/kit.worker.ts','utf8')).toMatch(/prismStage/)
  })

  it('follows the feel, and can be changed or switched off for good without stopping the band',async()=>{
    expect(sceneFor('Auto','worship')).toBe('Heavens');expect(sceneFor('Auto','praise')).toBe('Holy Fire')
    expect(sceneFor('Glory','praise')).toBe('Glory')
    await stageMode();send({type:'play'})
    expect(document.querySelector('.show .scene-Heavens')).not.toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'Tools'}))
    fireEvent.change(screen.getByLabelText('Stage show'),{target:{value:'Glory'}})
    expect(document.querySelector('.show .scene-Glory')).not.toBeNull()
    fireEvent.change(screen.getByLabelText('Stage show'),{target:{value:'Off'}})
    expect(document.querySelector('.show')).toBeNull()
    expect(readShow()).toBe('Off');expect(live().transport).toBe('playing')
    expect(screen.getByRole('timer')).toBeInTheDocument()
  })
})
