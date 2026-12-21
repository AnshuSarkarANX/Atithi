import test from 'node:test'
import assert from 'node:assert/strict'
import { teamHandler } from '../supabase/functions/property-team/handler.ts'
import { AccessError } from '../supabase/functions/_shared/authorization.ts'

const id = '10000000-0000-4000-8000-000000000001'
function call(body, query = '', token = 'verified') {
  const handler = teamHandler(async value => value === 'verified' ? { id: 'me' } : null,
    async (caller, action, payload) => ({ caller, action, payload }))
  return handler(new Request('https://example.invalid/property-team' + query, {
    method: body ? 'POST' : 'GET', body: JSON.stringify(body), headers: { authorization: 'Bearer ' + token },
  }))
}

test('team reads authenticate and accept only a single property filter', async () => {
  assert.equal((await call(undefined, '', 'expired')).status, 401)
  assert.deepEqual(await (await call(undefined, '?property_id=' + id)).json(),
    { caller: 'me', action: 'read', payload: { property_id: id } })
  for (const query of ['?user_id=' + id, '?property_id=bad', '?property_id=' + id + '&property_id=' + id]) {
    assert.equal((await call(undefined, query)).status, 400)
  }
})

test('dashboard windows require a hotel and validated inclusive dates', async () => {
  const prefix='?property_id='+id+'&period='
  for(const period of ['today','tomorrow','week','month'])
    assert.deepEqual((await (await call(undefined,prefix+period)).json()).payload,{property_id:id,period})
  const custom=prefix+'custom&start=2028-01-01&end='
  assert.equal((await call(undefined,custom+'2028-12-31')).status,200)
  for(const path of ['?period=week',prefix+'all',prefix+'week&role=owner',custom+'2027-11-01',custom+'2029-01-01',custom+'2028-02-30'])
    assert.equal((await call(undefined,path)).status,400)
})

test('invitations normalize email, reject owner grants and forged identity', async () => {
  const invite = { action: 'invite', property_id: id, role: 'manager', email: ' Sample@Example.invalid ' }
  assert.deepEqual(await (await call(invite)).json(), {
    caller: 'me', action: 'invite', payload: { property_id: id, role: 'manager', email: 'sample@example.invalid' },
  })
  for (const override of [{ email: 'invalid' }, { role: 'owner' }, { caller_id: id }, { property_id: null }]) {
    assert.equal((await call({ ...invite, ...override })).status, 400)
  }
})

test('membership changes reject mismatched identifiers and role overrides', async () => {
  for (const action of ['accept','decline','cancel']) {
    const body = { action, invitation_id: id, property_id: id }
    assert.equal((await call(body)).status, 200)
    assert.equal((await call({ ...body, role: 'owner' })).status, 400)
  }
  const member = { property_id: id, member_id: id }
  assert.equal((await call({ ...member, action: 'change_role', role: 'receptionist' })).status, 200)
  assert.equal((await call({ ...member, action: 'change_role', role: 'owner' })).status, 400)
  assert.equal((await call({ ...member, action: 'revoke' })).status, 200)
  assert.equal((await call({ action: 'revoke', property_id: id, invitation_id: id })).status, 400)
})


test('team transition conflicts remain recoverable and never retry with client authority', async () => {
  const calls = []
  const handler = teamHandler(async () => ({id:'verified-caller'}), async (caller, action, payload) => {
    calls.push({caller,action,payload})
    throw new AccessError(409,'Only guest accounts can accept staff invitations.')
  })
  const result = await handler(new Request('https://example.invalid/property-team', {
    method:'POST', headers:{authorization:'Bearer verified'},
    body:JSON.stringify({action:'accept',property_id:id,invitation_id:id}),
  }))
  assert.equal(result.status,409)
  assert.deepEqual(await result.json(),{error:'Only guest accounts can accept staff invitations.'})
  assert.deepEqual(calls,[{caller:'verified-caller',action:'accept',payload:{property_id:id,invitation_id:id}}])
})


test('invitation preview and acknowledgement accept only scoped validated requests', async () => {
  assert.deepEqual(await (await call(undefined,'?invitation_id='+id)).json(),{
    caller:'me',action:'preview',payload:{invitation_id:id},
  })
  assert.equal((await call(undefined,'?invitation_id='+id+'&property_id='+id)).status,400)
  const decision={action:'accept',property_id:id,invitation_id:id}
  assert.equal((await call({...decision,acknowledge_bookings:true})).status,200)
  assert.equal((await call({...decision,acknowledge_bookings:'true'})).status,400)
})

test('portfolio uses only the verified account, rejecting a forged hotel filter',async()=>{
  assert.deepEqual(await (await call(undefined,'?portfolio=1')).json(),{caller:'me',action:'portfolio',payload:{}})
  assert.equal((await call(undefined,'?portfolio=1&property_id='+id)).status,400)
})
