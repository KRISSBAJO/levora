import {act,fireEvent,render,screen,within} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {Congregation} from '../../src/renderer/src/display/Congregation'
import {LookPanel} from '../../src/renderer/src/display/LookPanel'
import {SongScreen} from '../../src/renderer/src/display/SongScreen'
import {type OpeningChoice,clock,firstOpening,moods,openingKey,readOpening,secondsLeft} from '../../src/renderer/src/display/opening'
import {base,cinematics,drawn,motions,readLook,stills,themed} from '../../src/renderer/src/display/looks'
import {shader} from '../../src/renderer/src/display/cinemaShaders'

let pipe:any
const send=vi.fn()
const latest=()=>send.mock.calls.at(-1)?.[0]
const frame=(title='Test')=>({title,chart:title,labels:['Verse'],index:0,bar:1,bars:8,chord:'',bpm:80,beat:0,meter:4,next:''})
beforeEach(()=>{
  localStorage.clear();send.mockClear()
  vi.stubGlobal('ResizeObserver',class{observe(){} disconnect(){}})
  Object.defineProperty(document,'fonts',{configurable:true,value:new EventTarget()})
  vi.stubGlobal('BroadcastChannel',class{constructor(){pipe=this}postMessage=send;close(){}})
  vi.spyOn(window,'open').mockReturnValue({close:vi.fn(),closed:false} as unknown as Window)
})
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals()})
const ready=()=>act(()=>pipe.onmessage({data:'ready'}))

it('offers cinematic, motion and still displays, each with its own scene',()=>{
  expect(cinematics).toHaveLength(8)
  const all=[...stills,...motions,...cinematics]
  expect(new Set(all).size).toBe(36)
  const scenes=all.filter(drawn)
  expect(new Set(scenes.map(shader)).size).toBe(35)
  // A missing scene would reach the graphics card as the word "undefined".
  for(const scene of scenes)expect(shader(scene)).toMatch(/vec3 scene\(vec2 p\)/)
  expect(Object.keys(moods).sort()).toEqual([...cinematics,...motions].sort())
})
it('shows every set of backgrounds in the Look panel and applies the one picked',()=>{
  const change=vi.fn()
  render(<LookPanel look={base} change={change}/>)
  const tiles=()=>document.querySelectorAll('.swatches button').length
  expect(tiles()).toBe(8)
  fireEvent.click(screen.getByRole('button',{name:/^Motion/}));expect(tiles()).toBe(12)
  fireEvent.click(screen.getByText('Candlelight'))
  expect(change).toHaveBeenLastCalledWith(expect.objectContaining({theme:'Candlelight'}))
  fireEvent.click(screen.getByRole('button',{name:/^Still/}));expect(tiles()).toBe(16)
  fireEvent.click(screen.getByText('Bethlehem'))
  expect(change).toHaveBeenLastCalledWith(expect.objectContaining({theme:'Bethlehem'}))
})
it('keeps words readable when moving between paper and a cinematic display',()=>{
  const paper=themed(base,'Vellum')
  expect(paper).toMatchObject({color:'#261c15',dim:0})
  expect(themed(paper,'Glory')).toMatchObject({color:'#ffffff',dim:36,shadow:true})
  expect(themed(paper,'Aurora').dim).toBe(base.dim)
})
it('survives damaged saved choices',()=>{
  localStorage.setItem(openingKey,'{broken')
  expect(readOpening()).toEqual(firstOpening)
  localStorage.setItem(openingKey,JSON.stringify({scene:'Nope',title:5,minutes:999} as unknown as OpeningChoice))
  expect(readOpening()).toEqual(firstOpening)
})
it('counts down by the clock',()=>{
  expect(clock(secondsLeft(300000,1))).toBe('5:00')
  expect(clock(secondsLeft(61000,0))).toBe('1:01')
  expect(secondsLeft(1000,9000)).toBe(0)
})
it('opens the chooser first, then sends the chosen display to the room',()=>{
  render(<Congregation dock={document.body} frame={frame()}/>)
  fireEvent.click(screen.getByText('Start display'))
  expect(window.open).not.toHaveBeenCalled()
  const gallery=within(screen.getByRole('dialog',{name:'Choose a display'}))
  fireEvent.click(gallery.getByRole('button',{name:/Rose Window/}))
  fireEvent.click(gallery.getByRole('button',{name:'5 min'}))
  fireEvent.change(gallery.getByLabelText('Church name'),{target:{value:'Grace Chapel'}})
  fireEvent.click(gallery.getByText('Open the display'))
  expect(window.open).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).toBeNull()
  ready()
  expect(latest()).toMatchObject({blank:false,opening:{scene:'Rose Window',title:'Welcome',minutes:5,church:'Grace Chapel'}})
  expect(latest().opening.until).toBeGreaterThan(Date.now()+290000)
  expect(screen.getByText('Welcome live')).toBeInTheDocument()
  expect(readOpening()).toEqual({scene:'Rose Window',title:'Welcome',minutes:5})
  expect(readLook().theme).toBe('Rose Window')
})
it('keeps the welcome through a song change, and ends it on Take live',()=>{
  const ui=render(<Congregation dock={document.body} frame={frame()}/>)
  fireEvent.click(screen.getByText('Start display'))
  fireEvent.click(screen.getByText('Open the display'))
  ready()
  ui.rerender(<Congregation dock={document.body} frame={frame('Second song')}/>)
  expect(latest().opening.scene).toBe('Glory')
  fireEvent.click(screen.getByText('Take live'))
  expect(latest()).toMatchObject({blank:false,text:'Second song'})
  expect(latest().opening).toBeUndefined()
  expect(latest().look.theme).toBe('Glory')
})
it('leaves a background the operator picked alone',()=>{
  localStorage.setItem('levora.look.v1',JSON.stringify({theme:'Dawn'}))
  render(<Congregation dock={document.body} frame={frame()}/>)
  fireEvent.click(screen.getByText('Start display'))
  expect(screen.getByLabelText('Keep it behind the lyrics')).not.toBeChecked()
  fireEvent.click(screen.getByText('Open the display'))
  ready()
  expect(readLook().theme).toBe('Dawn')
})
it('blacks out the welcome at once, and can still start on black',()=>{
  render(<Congregation dock={document.body} frame={frame()}/>)
  fireEvent.click(screen.getByText('Start display'))
  fireEvent.click(screen.getByText('Open the display'))
  ready()
  fireEvent.click(screen.getAllByText('Blackout')[0])
  expect(latest().blank).toBe(true)
  expect(latest().opening).toBeUndefined()
  fireEvent.click(screen.getByText(/Stop display/))
  fireEvent.click(screen.getByText('Start display'))
  fireEvent.click(screen.getByText('Start with a black screen'))
  ready()
  expect(latest().blank).toBe(true)
})
it('lets Escape reach Panic from inside the chooser, but keeps Space for the buttons',()=>{
  const keys:string[]=[]
  const listen=(e:KeyboardEvent)=>keys.push(e.key)
  window.addEventListener('keydown',listen)
  render(<Congregation dock={document.body} frame={frame()}/>)
  fireEvent.click(screen.getByText('Start display'))
  const tile=screen.getByRole('button',{name:/Holy Fire/})
  fireEvent.keyDown(tile,{key:' '});fireEvent.keyDown(tile,{key:'Escape'})
  window.removeEventListener('keydown',listen)
  expect(keys).toEqual(['Escape'])
})
it('fades the welcome into the first lyric on the projector, but never delays blackout',()=>{
  vi.useFakeTimers()
  const say=(data:unknown)=>act(()=>pipe.onmessage({data}))
  const opening={scene:'Glory',title:'Welcome',minutes:0,church:''}
  render(<SongScreen/>)
  say({text:'',blank:false,opening})
  expect(screen.getByTestId('opening')).not.toHaveClass('leaving')
  say({text:'Amazing grace',blank:false})
  expect(screen.getByText('Amazing grace')).toBeInTheDocument()
  expect(screen.getByTestId('opening')).toHaveClass('leaving')
  // The operator's heartbeat repeats the slide; that must not cut the fade short or restart it.
  act(()=>vi.advanceTimersByTime(1000));say({text:'Amazing grace',blank:false})
  expect(screen.getByTestId('opening')).toHaveClass('leaving')
  act(()=>vi.advanceTimersByTime(700))
  expect(screen.queryByTestId('opening')).toBeNull()
  say({text:'',blank:false,opening});say({text:'Amazing grace',blank:false});say({text:'',blank:true})
  expect(screen.queryByTestId('opening')).toBeNull()
  expect(screen.queryByText('Amazing grace')).toBeNull()
})
