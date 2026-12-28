import {it,expect,vi} from 'vitest'
import {continuous,suggest} from '../../src/renderer/src/display/continuous'
const book=[{title:'Opening',pages:['We are here today','This is the second line']}]
it('suggests the matching slide and withholds ambiguous or short phrases',()=>{
  expect(suggest(book,'the second line')?.index).toBe(1)
  expect(suggest(book,'we are')).toBeUndefined()
  expect(suggest([...book,{...book[0],title:'Other'}],'we are here today')).toBeUndefined()
})
it('repeats capture, overlaps windows, drops stale results and stops the microphone',async()=>{
  vi.useFakeTimers()
  const stop=vi.fn(),heard=vi.fn()
  const media={active:true,getTracks:()=>[{stop}]}
  const old=Object.getOwnPropertyDescriptor(navigator,'mediaDevices')
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>media}})
  vi.stubGlobal('MediaRecorder',class{
    state='inactive'
    ondataavailable:any
    onstop:any
    start(){this.state='recording'}
    stop(){this.state='inactive';this.ondataavailable({data:{}});this.onstop()}
  })
  vi.stubGlobal('Blob',class{async arrayBuffer(){return new ArrayBuffer(0)}})
  vi.stubGlobal('OfflineAudioContext',class{async decodeAudioData(){return {getChannelData:()=>new Float32Array(64000).fill(.1)}}})
  let release!:()=>void
  const transcribe=vi.fn(async(pcm:Float32Array)=>{
    if(pcm.length>64000)await new Promise<void>(resolve=>{release=resolve})
    return [{text:'the second line'}]
  })
  try{
    const done=continuous(transcribe,heard,vi.fn(),vi.fn())
    await vi.advanceTimersByTimeAsync(16500)
    expect(transcribe.mock.calls.map(([a])=>a.length)).toEqual([64000,80000])
    done();release()
    await vi.advanceTimersByTimeAsync(5000)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(stop).toHaveBeenCalledOnce()
  }finally{
    vi.useRealTimers();vi.unstubAllGlobals()
    if(old)Object.defineProperty(navigator,'mediaDevices',old)
    else Reflect.deleteProperty(navigator,'mediaDevices')
  }
})
