import assert from 'node:assert/strict'
import test from 'node:test'
import { communicationHandler } from '../supabase/functions/communications/handler.ts'

const key = 'abcd1234-0000-4000-8000-000000000001'
const create = { action: 'create', request_id: key, message: ' When is check-in? ', contact_email: null }
const request = (body, query = '') => new Request('https://example.invalid/communications' + query, {
  method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer test' }, body: body && JSON.stringify(body),
})
const verify = async () => ({ id: 'verified-user' })
const unexpected = () => assert.fail('Unexpected database access')

test('marketplace verifies caller and rejects forged recipients and ambiguous targets',async()=>{
  const ask={action:'market',op:'ask',slug:'pine',request:key,message:' Breakfast? ',alternate:null}
  const handle=communicationHandler(verify,async(caller,action,args)=>({caller,action,args}))
  assert.deepEqual(await (await handle(request(ask))).json(),{caller:'verified-user',action:'market',
    args:{op:'ask',slug:'pine',request:key,message:'Breakfast?',alternate:null}})
  for(const change of [{recipient:key},{hotel:key},{booking:key},{message:' '},{alternate:'invalid'},{slug:'../other'}])
    assert.equal((await handle(request({...ask,...change}))).status,400)
  const answer={action:'market',op:'answer',id:key,message:'At eight'}
  assert.equal((await handle(request(answer))).status,400)
  assert.equal((await handle(request({...answer,hotel:key}))).status,200)
  for(const page of [-1,0.5,1000000])
    assert.equal((await handle(request({action:'market',op:'history',page}))).status,400)
  assert.equal((await handle(request({action:'market',op:'all',page:0}))).status,200)
  assert.equal((await handle(request({action:'market',op:'all',page:0,recipient:key}))).status,400)
})

test('notification pages validate read status and scope both lists to the signed-in account', async () => {
  for (const status of ['unread','read']) {
    const handle = communicationHandler(verify, async (caller, operation, payload) => {
      assert.equal(caller, 'verified-user')
      assert.equal(operation, 'notifications')
      assert.deepEqual(payload, { id:null, page:1, status })
      return []
    })
    assert.equal((await handle(request(null, '?view=notifications&page=1&status='+status))).status, 200)
  }
  const handle = communicationHandler(verify, unexpected)
  for (const query of ['?view=notifications&status=all','?view=mine&status=read','?view=notifications&status=read&page=-1']) {
    assert.equal((await handle(request(null, query))).status, 400)
  }
})

test('unread count uses the verified recipient and accepts no filters', async () => {
  const query = '?view=unread_count'
  const handle = communicationHandler(verify, async (caller, op, payload) => {
    assert.equal(caller, 'verified-user')
    assert.equal(op, 'unread_count')
    assert.deepEqual(payload, {})
    return { unread_count: 25 }
  })
  assert.deepEqual(await (await handle(request(null, query))).json(), { unread_count: 25 })
  for (const extra of ['&page=0', '&id=' + key, '&recipient_id=' + key]) {
    assert.equal((await handle(request(null, query + extra))).status, 400)
  }
  assert.equal((await communicationHandler(async () => null, unexpected)(request(null, query))).status, 401)
})

test('inquiry identity comes from the session and the contact email is optional', async () => {
  const handle = communicationHandler(verify, async (caller, op, payload) => {
    assert.equal(caller, 'verified-user')
    assert.equal(op, 'create')
    assert.equal(payload.message, 'When is check-in?')
    return payload.contact_email
  })
  for (const contact_email of [null, 'contact@example.invalid']) {
    assert.equal(await (await handle(request({ ...create, contact_email }))).json(), contact_email)
  }
  assert.equal((await communicationHandler(async () => null, unexpected)(request(create))).status, 401)
})

test('communications reject forged identity, malformed input and unrelated query parameters', async () => {
  const handle = communicationHandler(verify, unexpected)
  for (const body of [{ ...create, sender_id: key }, { ...create, contact_email: 'invalid' },
    { ...create, message: '   ' }, { ...create, message: 'x'.repeat(2001) },
    { ...create, request_id: 'bad' }, { action: 'reply', id: key, reply: '' },
    { action: 'read', id: key, recipient_id: key }, { action: 'confirm', id: key }]) {
    assert.equal((await handle(request(body))).status, 400)
  }
  for (const query of ['?view=mine&sender_id=x', '?view=mine&id=x', '?view=mine&page=-1',
    '?view=mine&view=mine', '?view=notifications&id=' + key]) assert.equal((await handle(request(null, query))).status, 400)
})
