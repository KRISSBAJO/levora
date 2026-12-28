import {webcrypto} from 'node:crypto'
import {it,expect,vi} from 'vitest'
import {identity,localProfile,signOut} from '../../src/renderer/src/pages/operator'
it('uses one-time local recovery without storing the password or code',async()=>{
  vi.stubGlobal('crypto',webcrypto)
  const fields={name:'Chris',role:'Operator',church:'Test',email:'test@example.org',password:'private phrase 12345'}
  try{
    const code=await localProfile('register',fields)
    const saved=localStorage.getItem('levora.operator.'+fields.email)!
    expect(saved).not.toContain(fields.password)
    expect(saved).not.toContain(code)
    await localProfile('login',fields)
    expect(identity?.local).toBe(true)
    await signOut()
    const updated={...fields,password:'next passphrase 567',code}
    await localProfile('reset',updated)
    await expect(localProfile('reset',updated)).rejects.toThrow()
    await expect(localProfile('login',fields)).rejects.toThrow()
    await localProfile('login',updated)
    expect(identity?.email).toBe(fields.email)
  }finally{await signOut();vi.unstubAllGlobals()}
},30000)
