import assert from 'node:assert/strict'
import test from 'node:test'
import { handleProfile } from '../supabase/functions/account-profile/handler.ts'

const ownId = 'e9534993-364e-4b49-a994-9f6fd1bc5bcb'
const otherId = '7935af03-74ae-4d36-a719-844ce158cae0'
const verify = async token => token === 'valid' ? { id: ownId } : null
const request = (authorization, query = '', method = 'GET') =>
  new Request('https://example.invalid/account-profile' + query, {
    method, headers: authorization ? { authorization } : {},
  })

test('missing, malformed and Auth-rejected sessions cannot read a profile', async () => {
  let reads = 0
  for (const header of [undefined, 'Basic abc', 'Bearer one two', 'Bearer expired', 'Bearer invalid']) {
    const response = await handleProfile(request(header), verify, () => { reads++ })
    assert.equal(response.status, 401)
  }
  assert.equal(reads, 0)
})

test('profile is scoped to the verified caller and only returns identity and role', async () => {
  for (const query of ['', '?user_id=' + ownId]) {
    const response = await handleProfile(request('Bearer valid', query), verify, async id => {
      assert.equal(id, ownId)
      return { user_id: id, role: 'guest', private: 'hidden' }
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { user_id: ownId, role: 'guest' })
  }
})

test('another guest and ambiguous profile requests are denied before lookup', async () => {
  let reads = 0
  for (const [query, status] of [
    ['?user_id=' + otherId, 403], ['?user_id=a&user_id=b', 400], ['?role=owner', 400],
  ]) {
    const response = await handleProfile(request('Bearer valid', query), verify, () => { reads++ })
    assert.equal(response.status, status)
  }
  assert.equal(reads, 0)
})

test('dependency errors and mismatched lookup results fail closed', async () => {
  const failed = async () => { throw new Error('internal') }
  for (const [verifyUser, read] of [
    [failed, failed], [verify, failed], [verify, async () => ({ user_id: otherId, role: 'owner' })],
  ]) {
    const response = await handleProfile(request('Bearer valid'), verifyUser, read)
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'Account is unavailable.' })
  }
})

test('preflight and unsupported methods skip Auth and database work', async () => {
  let calls = 0
  const unused = () => { calls++ }
  for (const [method, status] of [['OPTIONS', 204], ['POST', 405]]) {
    const response = await handleProfile(request(undefined, '', method), unused, unused)
    assert.equal(response.status, status)
  }
  assert.equal(calls, 0)
})
