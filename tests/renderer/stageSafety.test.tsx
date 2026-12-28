/** What must hold in a live service, whatever the operator last touched. */
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {readFileSync} from 'node:fs'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {App} from '../../src/renderer/src/App'
import {createBrowserBridge} from '../../src/renderer/src/bridge'
import {SettingsProvider} from '../../src/renderer/src/settings/SettingsContext'
import {PerformanceProvider,usePerformance} from '../../src/renderer/src/audio/PerformanceContext'
import {SongScreen} from '../../src/renderer/src/display/SongScreen'

let perf:NonNullable<ReturnType<typeof usePerformance>>
function Probe(){const p=usePerformance();if(p)perf=p;return null}
type Pipe={onmessage?:(e:{data:unknown})=>void}
let pipes:Pipe[]=[],sent:unknown[]=[]
const closed=vi.fn()

beforeEach(()=>{
  pipes=[];sent=[];closed.mockClear()
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){} unobserve(){}})
  vi.stubGlobal('BroadcastChannel',class {constructor(){pipes.push(this as Pipe)} postMessage(m:unknown){sent.push(m)} close(){}})
  vi.spyOn(window,'open').mockReturnValue({close:closed,closed:false} as unknown as Window)
  Object.defineProperty(document,'fonts',{configurable:true,value:new EventTarget()})
  localStorage.clear()
  location.hash='#/live-stage'
})
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()})

async function stage(){
  render(<SettingsProvider bridge={createBrowserBridge(localStorage)}><PerformanceProvider><Probe/><App/></PerformanceProvider></SettingsProvider>)
  await screen.findByRole('button',{name:'Start display'})
}
const play=()=>act(()=>perf.controller.dispatch({type:'play'}))
const transport=()=>perf.controller.getState().transport
const go=async(name:string)=>userEvent.click(within(screen.getByRole('navigation',{name:'Main'})).getByRole('button',{name:new RegExp('^'+name)}))

it('Esc stops the band after any display button',async()=>{
  await stage()
  for(const name of ['Look','Start display','Screen']){
    play()
    const button=[...document.querySelectorAll<HTMLElement>('.congregation button')].find(b=>b.textContent===name)!
    fireEvent.click(button);button.focus()
    fireEvent.keyDown(button,{key:'Escape'})
    expect(transport(),name).toBe('stopped')
  }
},20000)

it('Esc stops the band while typing lyrics or searching',async()=>{
  await stage()
  fireEvent.click(document.querySelector('.lyrics-open')!)
  const words=screen.getByLabelText('Song lyrics')
  play();words.focus();fireEvent.keyDown(words,{key:'Escape'})
  expect(transport()).toBe('stopped')
  const search=screen.getByLabelText('Search songs')
  play();fireEvent.keyDown(search,{key:'Escape'})
  expect(transport()).toBe('stopped')
})

it('the other stage keys work after a display button, but the button keeps Space',async()=>{
  await stage();play()
  const look=screen.getByRole('button',{name:'Look'})
  fireEvent.click(look)
  fireEvent.keyDown(look,{key:'s'})
  expect(transport()).toBe('stopped')
  fireEvent.keyDown(look,{key:' '})
  expect(transport()).toBe('stopped')
})

it.each(['Beat & Band','Account'])('%s stops the band with Esc and with a Panic button',async page=>{
  await stage();play();await go(page)
  expect(transport()).toBe('playing')
  fireEvent.keyDown(document.body,{key:'Escape'})
  expect(transport()).toBe('stopped')
  play()
  await userEvent.click(screen.getByRole('button',{name:'Panic'}))
  expect(transport()).toBe('stopped')
})

it('Esc on the projector window reaches Panic on the desk',async()=>{
  await stage()
  fireEvent.click(screen.getByRole('button',{name:'Start display'}))
  fireEvent.click(screen.getByText('Open the display'))
  play()
  act(()=>pipes[0].onmessage?.({data:'panic'}))
  expect(transport()).toBe('stopped')
  cleanup();sent=[]
  render(<SongScreen/>)
  fireEvent.keyDown(document.body,{key:'Escape'})
  expect(sent).toContain('panic')
})

it('a muted channel stays muted on every page and after coming back',async()=>{
  await stage()
  const mute=()=>document.querySelector<HTMLElement>('[aria-label="Mute Drums"]')!
  const heard=()=>(perf.engine.sessionMix as unknown as {mix:Record<string,{mute:boolean}>}).mix.kit?.mute??false
  fireEvent.click(screen.getByRole('tab',{name:'Levels'}))
  fireEvent.click(mute());play()
  expect(heard()).toBe(true)
  await go('Setlists');expect(heard()).toBe(true)
  await go('Beat & Band');expect(heard()).toBe(true)
  // The workspace has its own desk once the stage is silent, and hands back to the stage when it plays.
  act(()=>perf.controller.dispatch({type:'stop'}));expect(heard()).toBe(false)
  play();expect(heard()).toBe(true)
  await go('Live Stage')
  expect(heard()).toBe(true)
  expect(mute()).toHaveAttribute('aria-pressed','true')
})

it('the projector stays up, and the stage keys stay quiet, while another page is open',async()=>{
  await stage()
  fireEvent.click(screen.getByRole('button',{name:'Start display'}))
  fireEvent.click(screen.getByText('Open the display'))
  act(()=>pipes[0].onmessage?.({data:'ready'}))
  await go('Setlists')
  expect(closed).not.toHaveBeenCalled()
  play()
  fireEvent.keyDown(document.body,{key:'f'})
  expect(perf.controller.getState().queuedEvent).toBeNull()
  await go('Live Stage')
  fireEvent.click(screen.getByRole('button',{name:/Stop display/}))
  expect(closed).toHaveBeenCalledOnce()
})

it('opening a display from Beat & Band closes the stage\'s first, so only one is ever live',async()=>{
  await stage()
  fireEvent.click(screen.getByRole('button',{name:'Start display'}))
  fireEvent.click(screen.getByText('Open the display'))
  act(()=>pipes[0].onmessage?.({data:'ready'}))
  await go('Beat & Band')
  fireEvent.click(screen.getByRole('button',{name:'Start display'}))
  fireEvent.click(screen.getByRole('button',{name:'Open the display'}))
  expect(closed).toHaveBeenCalledOnce()
  expect(pipes).toHaveLength(2)
  await waitFor(()=>expect(document.querySelector('main[hidden]')).toBeNull())
})

it('a key held down acts once',async()=>{
  await stage();play()
  const hold=(key:string)=>{for(let i=0;i<6;i++)fireEvent.keyDown(document.body,{key,repeat:i>0})}
  const bpm=perf.controller.getState().bpm
  hold('t');expect(perf.controller.getState().bpm).toBe(bpm)
  hold('f');expect(perf.controller.getState().queuedEvent).toBe('fill')
  hold('r');expect(perf.controller.getState().repeat).toBe(true)
  const level=perf.controller.getState().targetIntensity
  hold('ArrowUp');expect(perf.controller.getState().targetIntensity).toBe(level+1)
})

it('the performance controls sit outside the scrolling area, and hovering never opens the library',async()=>{
  await stage()
  for(const name of [/^Play/,/^Stop/,/^Fill/,/^Repeat/,/^Break/,/^Ending/,/^Build/])
    expect(within(document.querySelector<HTMLElement>('.live-desk')!).getByRole('button',{name})).toBeTruthy()
  expect(document.querySelector('.live-body .live-desk')).toBeNull()
  expect(readFileSync('src/renderer/src/live/console.css','utf8')).not.toMatch(/\.song-shelf[^{,]*:hover/)
  const shelf=document.querySelector('.song-shelf')!
  fireEvent.click(screen.getByRole('button',{name:'Browse'}))
  expect(shelf).toHaveAttribute('data-open','true')
  fireEvent.pointerDown(document.body)
  expect(shelf).toHaveAttribute('data-open','false')
})

it('pressing Play does not blank the projector in free play',async()=>{
  await stage()
  fireEvent.click(screen.getByRole('button',{name:'Start display'}))
  fireEvent.click(screen.getByText('Open the display'))
  act(()=>pipes[0].onmessage?.({data:'ready'}))
  fireEvent.click(screen.getByText('Take live'))
  const latest=()=>sent.filter((m):m is {blank:boolean}=>typeof m==='object').at(-1)
  expect(latest()?.blank).toBe(false)
  play()
  expect(latest()?.blank).toBe(false)
})
