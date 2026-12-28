import {expect,it} from 'vitest'
import {parsePraise,praiseTitles} from '../../src/renderer/src/display/praiseList'
it('keeps all individual praise entries, and references',()=>{
  expect(new Set(praiseTitles.map(t=>t.title)).size).toBe(40)
  expect(praiseTitles.filter(t=>t.url)).toHaveLength(18)
})
it('imports all 40 numbered texts and rejects ambiguous input',()=>{
  const result=parsePraise(praiseTitles.map(t=>'['+t.id+']\nText '+t.id).join('\n'))
  for(const t of praiseTitles)expect(result[t.id]).toEqual('Text '+t.id)
  for(const x of ['[0]\na','[41]\na','[1]\na\n[1]\nb','[4]\n','text'])expect(()=>parsePraise(x)).toThrow()
})
