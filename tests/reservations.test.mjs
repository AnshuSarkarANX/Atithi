import assert from 'node:assert/strict'
import test from 'node:test'
import { reservationHandler } from '../supabase/functions/reservations/handler.ts'

const id = '12345678-1234-4123-8123-123456789abc'
const selection = { room_id:id, check_in:'2032-02-29', check_out:'2032-03-01', guests:2,
  guest_name:' Test guest ', special_requirements:'', meals:{[id]:3} }
const request = (body, suffix = '') => new Request('https://example.invalid/reservations' + suffix, {
  method: body ? 'POST' : 'GET', headers: { authorization:'Bearer test' }, body: body && JSON.stringify(body),
})
const verify = async () => ({ id:'verified-guest' })
const unused = () => assert.fail('Unexpected database call')

test('daily meals count each overnight date once and respect a cleared day', async () => {
  const plan = { daily: { [id]: 2 }, '2032-03-01': {}, '2032-03-02': { [id]: 1 } }
  const scheduled = { ...selection, check_out:'2032-03-03', meal_plan:plan }
  const handle = reservationHandler(verify, { list:unused, reserve:async (_user, value) => value })
  const send = value => handle(request({ action:'quote', selection:value }))
  assert.deepEqual((await (await send(scheduled)).json()).meal_plan, plan)
  for (const bad of [{ ...scheduled, meals:{ [id]:4 } },
    ...['2032-03-03','2032-02-28','2032-02-30','every'].map(day => ({ ...scheduled, meal_plan:{ ...plan, [day]:{} } })),
    { ...scheduled, meal_plan:{ daily:{ [id]:1.5 } } }, { ...scheduled, meal_plan:null }]) {
    assert.equal((await send(bad)).status,400)
  }
})

test('reservation requests authenticate and scope booking lookup to the verified caller', async () => {
  const repo = { list: async (user, booking) => { assert.equal(user,'verified-guest'); assert.equal(booking,id); return [] }, reserve:unused }
  assert.equal((await reservationHandler(async () => null,repo)(request())).status,401)
  assert.equal((await reservationHandler(verify,repo)(request(null,'?id='+id))).status,404)
  assert.equal((await reservationHandler(verify,repo)(request(null,'?user_id='+id))).status,400)
})

test('only guest selections and a reviewed quote version reach the reservation RPC', async () => {
  const key = id, version = 'a'.repeat(32)
  const repo = { list:unused, reserve:async (user, value, requestKey, quoteVersion) => {
    assert.equal(user,'verified-guest')
    assert.deepEqual(value,{ ...selection, guest_name:'Test guest' })
    return {requestKey,quoteVersion}
  } }
  const handle = reservationHandler(verify,repo)
  assert.deepEqual(await (await handle(request({action:'quote',selection}))).json(),{requestKey:null,quoteVersion:null})
  assert.deepEqual(await (await handle(request({action:'hold',selection,request_id:key,version}))).json(),{requestKey:key,quoteVersion:version})
  for (const bad of [{...selection,guest_email:'other@example.invalid'}, {...selection,advance_inr:0},
    {...selection,guest_name:' '}, {...selection,check_in:'2032-02-30'}, {...selection,guests:1.5},
    {...selection,meals:{[id]:0}}, {...selection,meals:{[id]:2.5}}, {...selection,meals:[]}]) {
    assert.equal((await handle(request({action:'quote',selection:bad}))).status,400)
  }
  assert.equal((await handle(request({action:'hold',selection}))).status,400)
})

const room={type:id,adults:2,children:[5],plan:{daily:{[id]:2},'2032-03-02':{}}}
const stay={search:'q=Hill&listing=pine&check_in=2032-03-01&check_out=2032-03-03&rooms=1&adults=2&ages=5',
  name:' Guest ',phone:'9999999999',requests:'',choices:[room]}

test('marketplace checkout derives servings, property and guest totals before forwarding a hold',async()=>{
  const handle=reservationHandler(verify,{checkout:async(...args)=>args})
  const version='a'.repeat(64)
  const [caller,payload,key,signature]=await (await handle(request({action:'stay_hold',selection:stay,request_id:id,version}))).json()
  assert.equal(caller,'verified-guest')
  assert.equal(payload.name,'Guest')
  assert.equal(payload.guests,3)
  assert.equal(payload.slug,'pine')
  assert.deepEqual(payload.choices[0].servings,{[id]:2})
  assert.equal(key,id)
  assert.equal(signature,version)
})

test('marketplace checkout rejects identity, price, occupancy and meal tampering',async()=>{
  const handle=reservationHandler(verify,{checkout:unused})
  const send=value=>handle(request({action:'stay_quote',selection:value}))
  for(const bad of [{email:'forged@example.invalid'},{total:0},{phone:'123'},{search:stay.search+'&listing=other'},
    {choices:[]},...[{adults:1},{children:[6]},{plan:{'2032-03-03':{}}},{plan:{daily:{[id]:0}}},{price:1}]
      .map(change=>({choices:[{...room,...change}]}))]) assert.equal((await send({...stay,...bad})).status,400)
  const denied=reservationHandler(async()=>null,{checkout:unused})
  assert.equal((await denied(request({action:'stay_quote',selection:stay}))).status,401)
})


test('staff active stays use verified identity without accepting booking or caller filters', async () => {
  const handle = reservationHandler(verify, {list:unused,staffActive:async caller=>{
    assert.equal(caller,'verified-guest')
    return [{id,status:'confirmed'}]
  }})
  assert.deepEqual(await (await handle(request(null,'?view=staff-active'))).json(),[{id,status:'confirmed'}])
  assert.equal((await handle(request(null,'?view=staff-active&id='+id))).status,400)
})
