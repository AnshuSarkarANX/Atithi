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

const guest = { user_id: ownId, role: 'guest', assigned_hotel_id: null, designation: null, legacy_owner: false }
const owner = { ...guest, role: 'owner', legacy_owner: true }
const staff = { ...guest, role: 'staff', assigned_hotel_id: otherId, designation: 'manager' }

test('profile is scoped to the caller and projects only approved account fields', async () => {
  for (const query of ['', '?user_id=' + ownId]) {
    const response = await handleProfile(request('Bearer valid', query), verify, async id => {
      assert.equal(id, ownId)
      return { ...guest, private: 'hidden' }
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), guest)
  }
})

test('canonical owner and staff responses carry only compatible access details', async () => {
  for (const profile of [owner, { ...owner, legacy_owner: false }, staff, { ...staff, designation: 'receptionist' }]) {
    const response = await handleProfile(request('Bearer valid'), verify, async () => ({ ...profile, memberships: ['private'] }))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), profile)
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
    [failed, failed], [verify, failed], [verify, async () => ({ ...owner, user_id: otherId })],
  ]) {
    const response = await handleProfile(request('Bearer valid'), verifyUser, read)
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'Account is unavailable.' })
  }
})

test('inconsistent role, assignment, and authorization fields fail closed', async () => {
  for (const profile of [null, { ...guest, role: 'admin' }, { ...guest, legacy_owner: true },
    { ...owner, assigned_hotel_id: otherId }, { ...staff, assigned_hotel_id: null },
    { ...staff, assigned_hotel_id: 'bad' }, { ...staff, designation: 'owner' },
    { ...staff, legacy_owner: true }, { user_id: ownId, role: 'guest' }]) {
    const response = await handleProfile(request('Bearer valid'), verify, async () => profile)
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
