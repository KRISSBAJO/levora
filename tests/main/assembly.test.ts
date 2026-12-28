import {it,expect,vi} from 'vitest'
import {assembly} from '../../src/main/assembly'
it('routes Deepgram separately and preserves seconds',async()=>{
  const words=[{word:'test',punctuated_word:'Test.',start:1.2,end:2}]
  const fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({results:{channels:[{alternatives:[{words}]}]}})})
  vi.stubGlobal('fetch',fetch)
  try{
    expect(await assembly(new Uint8Array([1]),'dummy','Deepgram')).toEqual([{seconds:1.2,text:'Test.'}])
    expect(fetch.mock.calls[0][0]).toMatch(/^https:\/\/api\.deepgram\.com\//)
    expect(fetch).toHaveBeenCalledTimes(1)
  }finally{vi.unstubAllGlobals()}
})
it('converts cloud word timings to spaced lyric cues without network access',async()=>{
  vi.useFakeTimers()
  const fetch=vi.fn()
  for(const result of [{upload_url:'mock'},{id:'123'},{status:'completed',words:[
    {text:'One',start:500,end:700},{text:'two',start:720,end:920},{text:'three',start:2000,end:2200}
  ]}])fetch.mockResolvedValueOnce({ok:true,json:async()=>result})
  vi.stubGlobal('fetch',fetch)
  try{
    const response=assembly(new Uint8Array([1]),'dummy')
    await vi.advanceTimersByTimeAsync(3100)
    expect(await response).toEqual([{seconds:.5,text:'One two'},{seconds:2,text:'three'}])
  }finally{vi.useRealTimers();vi.unstubAllGlobals()}
})
