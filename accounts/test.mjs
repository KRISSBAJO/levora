import {newDb} from 'pg-mem'
import {accounts,setup} from './service.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
test('email confirmation, login, password reset, code reuse and revocation',async()=>{
  const {Pool}=newDb().adapters.createPg()
  const db=new Pool()
  await setup(db)
  let pin
  const api=accounts(db,async(_,action,code)=>{pin=code})
  const call=(action,data={})=>api({email:'test@example.org',name:'Name',church:'Church',role:'Operator',password:'initial password 123',action,...data},'local')
  await call('signup')
  assert.ok((await call('register',{code:'bad'})).error)
  assert.ok((await call('register',{code:pin})).ok)
  const {token}=await call('login')
  assert.ok(token)
  assert.equal((await call('session',{token})).church,'Church')
  await call('forgot')
  const reset={password:'new password 12345',code:pin}
  assert.ok((await call('reset',reset)).ok)
  assert.ok((await call('reset',reset)).error)
  assert.ok((await call('session',{token})).error)
  assert.ok((await call('login')).error)
  const fresh=await call('login',reset)
  assert.ok(fresh.token)
  await call('logout',fresh)
  assert.ok((await call('session',fresh)).error)
  await db.end()
})
