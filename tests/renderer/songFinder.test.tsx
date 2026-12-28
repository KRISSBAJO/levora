import {it,expect,vi,beforeEach} from 'vitest'
import {fireEvent,render,screen,waitFor} from '@testing-library/react'
import {addText,findSongs,songBook} from '../../src/renderer/src/display/songMatch'
import {Congregation} from '../../src/renderer/src/display/Congregation'
import {bridge} from '../../src/renderer/src/bridge'
import {SongFinder} from '../../src/renderer/src/display/SongFinder'

beforeEach(()=>localStorage.clear())
it('matches a line across slides, tolerates a missed word and rejects unrelated words',()=>{
  const book=[{title:'Test',pages:['First line','Joy in the morning','Light in the valley']}]
  expect(findSongs(book,'morning light in the valley')[0].index).toBe(1)
  expect(findSongs(book,'joy in our morning')[0].index).toBe(1)
  expect(findSongs(book,'no matching words')).toEqual([])
})
it('reads timed local lyrics and protects existing files',async()=>{
  localStorage.setItem('levora.words.v1.Private',JSON.stringify(['@1.1 House of joy']))
  const file={name:'Local.txt',size:15,text:async()=>'[Verse]\nHouse of peace'} as File
  await addText(file)
  await expect(addText(file)).rejects.toThrow(/unique/)
  expect(findSongs(songBook(),'house of joy')[0].pages).toEqual(['House of joy'])
  expect(findSongs(songBook(),'house of peace')[0].pages).toEqual(['House of peace'])
})
it.each(['connected','offline','blocked'])('keeps projection private until Take live and stable after search (%s)',async state=>{
  vi.stubGlobal('ResizeObserver',class{observe(){} disconnect(){}})
  Object.defineProperty(document,'fonts',{configurable:true,value:new EventTarget()})
  let pipe:any
  const send=vi.fn()
  vi.stubGlobal('BroadcastChannel',class{constructor(){pipe=this}postMessage=send;close(){}})
  const open=vi.spyOn(window,'open').mockReturnValue({close:vi.fn()} as unknown as Window)
  try{
    render(<Congregation dock={document.body} frame={{title:'Other',chart:'Other',labels:['Verse'],index:0,bar:1,bars:8,chord:'G',bpm:90,beat:1,meter:4,next:'End'}}/>)
    if(state==='connected'){
      fireEvent.click(screen.getByText('Start display'))
      fireEvent.click(screen.getByText('Start with a black screen'))
      pipe.onmessage({data:'ready'})
    }else fireEvent.click(screen.getByText('Screen'))
    fireEvent.click(screen.getByText('Find song'))
    const input=screen.getByLabelText('Song title or sung words')
    fireEvent.change(input,{target:{value:'how sweet the sound'}})
    fireEvent.click(screen.getByText('Amazing Grace'))
    if(state==='connected')expect(send.mock.calls.at(-1)?.[0].blank).toBe(true)
    else expect(open).not.toHaveBeenCalled()
    if(state==='blocked'){
      open.mockReturnValueOnce(null)
      fireEvent.click(screen.getByText('Take live'))
      expect(screen.getByText(/Allow pop-ups/)).toBeInTheDocument()
    }
    expect(screen.getByText('Take live')).toBeEnabled()
    fireEvent.click(screen.getByText('Take live'))
    if(state!=='connected'){
      expect(screen.getByText('Opening display…')).toBeDisabled()
      expect(send.mock.calls.some(([msg])=>msg?.blank===false)).toBe(false)
      pipe.onmessage({data:'ready'})
    }
    await waitFor(()=>expect(send.mock.calls.at(-1)?.[0].text).toMatch(/Amazing grace/i))
    fireEvent.change(input,{target:{value:'zzz'}})
    expect(send.mock.calls.at(-1)?.[0].text).toMatch(/Amazing grace/i)
    expect(screen.getByText('Take live')).toBeDisabled()
  }finally{open.mockRestore();vi.unstubAllGlobals()}
})
it('offers local microphone recognition on desktop',()=>{
  const old=bridge.transcribe
  try{
    bridge.transcribe=vi.fn()
    render(<SongFinder select={vi.fn()}/>)
    expect(screen.getByText('Listen · 8s')).toBeEnabled()
  }finally{bridge.transcribe=old}
})

