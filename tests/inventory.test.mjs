import assert from 'node:assert/strict'
import test from 'node:test'
import { availabilityHandler } from '../supabase/functions/availability/handler.ts'
import { ownerInventoryHandler } from '../supabase/functions/owner-inventory/handler.ts'

const endpoint = 'https://example.invalid/'
const unused = () => assert.fail('Unexpected dependency call')
const dates = '?check_in=2032-02-29&check_out=2032-03-01&guests=2'
const room = { kind: 'room', code: ' TEST ', name: ' Room ', capacity: 2, nightly_rate_inr: 1500.50, active: true }
const meal = { kind: 'meal', id: '12345678-0000-4000-8000-123456789abc', name: 'Lunch', price_per_serving_inr: 0, active: false }
const verify = async () => ({ id: 'verified-user' })
const post = body => new Request(endpoint, { method: 'POST', headers: { authorization: 'Bearer test' }, body })

test('public search forwards an exact calendar stay and returns empty results', async () => {
  const handle = availabilityHandler(async stay => {
    assert.deepEqual(stay, { arrival: '2032-02-29', departure: '2032-03-01', guests: 2 })
    return { rooms: [], meals: [] }
  })
  const response = await handle(new Request(endpoint + dates))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { rooms: [], meals: [] })
})

test('invalid calendar dates, capacity and ambiguous searches skip lookup', async () => {
  for (const query of ['', dates + '&guests=1', dates + '&room=1', dates.replace('2032-02', '2031-02'),
    dates.replace('02-29', '03-01'), dates.replace('02-29', '03-02'), dates.replace('02-29', '2-9'),
    ...['0', '-1', '1.5', '32768', ''].map(n => dates.replace('guests=2', 'guests=' + n))]) {
    assert.equal((await availabilityHandler(unused)(new Request(endpoint + query))).status, 400, query)
  }
})

test('owner reads and edits use the verified identity and normalized writable fields', async () => {
  const handle = ownerInventoryHandler(verify, async (id, change) => {
    assert.equal(id, 'verified-user')
    return { change }
  })
  const read = await handle(new Request(endpoint, { headers: { authorization: 'Bearer test' } }))
  assert.deepEqual(await read.json(), { change: null })
  for (const change of [room, meal, { ...meal, price_per_serving_inr: 0.29 }, { ...meal, price_per_serving_inr: 99999999.99 }, { kind: 'settings', max_stay_nights: null }, { kind: 'settings', max_stay_nights: 7 }]) {
    const response = await handle(post(JSON.stringify(change)))
    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).change, change === room ? { ...room, code: 'TEST', name: 'Room' } : change)
  }
})

test('owner endpoint rejects missing credentials, malformed changes and identity overrides', async () => {
  assert.equal((await ownerInventoryHandler(unused, unused)(new Request(endpoint))).status, 401)
  assert.equal((await ownerInventoryHandler(async () => null, unused)(post('{}'))).status, 401)
  const handle = ownerInventoryHandler(verify, unused)
  for (const change of [null, [], { ...room, caller_id: 'other' }, { ...room, name: ' ' },
    { ...room, capacity: 0 }, { ...room, capacity: 32768 }, { ...room, active: 'true' },
    { ...room, nightly_rate_inr: 0.999 }, { ...meal, price_per_serving_inr: 100000000 }, { ...room, nightly_rate_paise: 250 },
    { ...meal, id: null }, { ...meal, price_per_serving_inr: -5 },
    { kind: 'settings' }, { kind: 'settings', max_stay_nights: 0 }]) {
    assert.equal((await handle(post(JSON.stringify(change)))).status, 400)
  }
  assert.equal((await handle(post('{'))).status, 400)
})

test('category edits validate percentages and room assignments', async () => {
  const category = { kind: 'category', name: 'Twin', advance_booking_enabled: true, advance_percent: 12.75 }
  const handle = ownerInventoryHandler(verify, async (_user, change) => change)
  for (const change of [category, { ...category, id:meal.id, advance_percent:100 },
    { ...category, advance_booking_enabled:false, advance_percent:null }, { ...room, category_id:meal.id }]) {
    assert.equal((await handle(post(JSON.stringify(change)))).status, 200)
  }
  for (const change of [{ ...category, advance_percent:null }, { ...category, advance_percent:100.1 },
    { ...category, advance_percent:-1 }, { ...category, advance_percent:0.001 }, { ...category, name:' ' },
    { ...room, category_id:'invalid' }]) {
    assert.equal((await handle(post(JSON.stringify(change)))).status, 400)
  }
})

test('new dishes require a recognized meal category', async () => {
  const handle = ownerInventoryHandler(verify, async (_user, change) => change)
  const create = { kind:'meal', code:'SPECIAL', name:'Special', price_per_serving_inr:10, active:true }
  for (const category of ['Breakfast','Lunch','Dinner']) {
    assert.deepEqual(await (await handle(post(JSON.stringify({...create,category})))).json(), {...create,category})
  }
  for (const category of [undefined,'Snack',null]) {
    assert.equal((await handle(post(JSON.stringify({...create,category})))).status,400)
  }
})

test('inventory endpoints support preflight, reject unsupported methods and hide dependency failures', async () => {
  for (const handle of [availabilityHandler(unused), ownerInventoryHandler(unused, unused)]) {
    assert.equal((await handle(new Request(endpoint, { method: 'OPTIONS' }))).status, 204)
    assert.equal((await handle(new Request(endpoint, { method: 'DELETE' }))).status, 405)
  }
  const handle = availabilityHandler(async () => { throw new Error('private database details') })
  const response = await handle(new Request(endpoint + dates))
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'Inventory is unavailable.' })
})
