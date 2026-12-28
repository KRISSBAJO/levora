import {it,expect,vi} from 'vitest'
import {aceClient} from '../../src/shared/aceClient'
import {audioPath,demo,requestBody} from '../../src/shared/ace'
import {makeWav} from '../wavFixture'
import {readFileSync} from 'node:fs'
it('uses one instrumental take without an extra language model',()=>{
 const body=requestBody(demo)
 expect(body).toEqual(JSON.parse(readFileSync('scripts/praise-test.json','utf8')))
 expect(body).toMatchObject({batch_size:1,lyrics:'[Instrumental]',bpm:138,key_scale:'D Major',audio_duration:20,thinking:false})
 expect(()=>requestBody({...demo,seconds:999})).toThrow()
 expect(()=>audioPath([{file:'https://example.com'}])).toThrow()
})
it('handles a simulated local server through WAV retrieval',async()=>{
 const wav=makeWav({seed:3})
 const data=[{status:'ok',service:'ACE-Step API'},{task_id:'test'},[{status:0}],[{status:1,result:JSON.stringify([{file:'/v1/audio?path=test.wav'}])}]]
 const fetcher=vi.fn(async()=>data.length?Response.json({data:data.shift()}):new Response(wav.slice().buffer))
 vi.stubGlobal('fetch',fetcher)
 try{
 expect(await aceClient('health',null)).toBe('ready')
 expect(await aceClient('generate',demo)).toBe('test')
 expect(await aceClient('poll','test')).toBe('waiting')
 expect(await aceClient('poll','test')).toEqual(wav)
 }finally{vi.unstubAllGlobals()}
})
