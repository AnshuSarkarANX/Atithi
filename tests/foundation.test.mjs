import assert from 'node:assert/strict'
import test from 'node:test'
import { handleStatus } from '../supabase/functions/foundation-status/handler.ts'

const request = (method) => new Request('http://localhost/foundation-status', { method })

test('GET returns only aggregate inventory, including empty inventory', async () => {
  for (const inventory of [{ rooms: 3, meals: 4 }, { rooms: 0, meals: 0 }]) {
    const response = await handleStatus(request('GET'), async () => ({ ...inventory, internal: 'private' }))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), inventory)
  }
})

test('database errors return a recoverable status without internal details', async () => {
  const response = await handleStatus(request('GET'), async () => { throw new Error('private') })
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'Inventory is unavailable.' })
})

test('preflight and unsupported methods do not read the database', async () => {
  let reads = 0
  for (const [method, status] of [['OPTIONS', 204], ['POST', 405]]) {
    const response = await handleStatus(request(method), async () => { reads++; return { rooms: 0, meals: 0 } })
    assert.equal(response.status, status)
    assert.match(response.headers.get('Access-Control-Allow-Headers'), /apikey/)
  }
  assert.equal(reads, 0)
})
