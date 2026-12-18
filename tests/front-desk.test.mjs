import assert from 'node:assert/strict'
import test from 'node:test'
import { deskHandler } from '../supabase/functions/front-desk/handler.ts'

const hotel='11111111-1111-4111-8111-111111111111'
const unit='22222222-2222-4222-8222-222222222222'
const request='33333333-3333-4333-8333-333333333333'
const room={unit,price:'1500.25',adults:1,children:1}
const payload={request,arrival:'2030-01-01',departure:'2030-01-02',source:'phone',name:'Fixture',phone:'9999999999',rooms:[room]}
const handle=deskHandler(async()=>({id:'verified'}),async(...args)=>args)
const send=(action,args,extra={},headers={authorization:'Bearer fixture'})=>handle(new Request('https://example.invalid/front-desk',{
  method:'POST',headers,body:JSON.stringify({hotel,action,args,...extra}),
}))

test('desk scopes reads and writes to authenticated identity and selected hotel',async()=>{
  assert.equal((await send('read',{}, {},{})).status,401)
  assert.equal((await send('read',{},{role:'owner'})).status,400)
  assert.deepEqual(await (await send('create',payload)).json(),['verified',hotel,'create',payload])
  assert.equal((await send('read',{arrival:payload.arrival,departure:payload.departure})).status,200)
})
test('reject invalid rooms, forged totals, dates and duplicate units',async()=>{
  for(const change of [{rooms:[]},{rooms:[room,room]},{source:'online'},{total:1},{phone:'invalid'},
    {departure:payload.arrival},{departure:'2030-02-30'},...[{adults:0},{children:-1},{price:'1.005'},{price:0},{unit:'bad'}]
      .map(value=>({rooms:[{...room,...value}]}))])
    assert.equal((await send('create',{...payload,...change})).status,400)
})
test('receipts require exact amounts, supported method and request identity',async()=>{
  const receipt={id:unit,request,method:'upi',amount:'123.01'}
  assert.equal((await send('receipt',receipt)).status,200)
  for(const bad of [{amount:'-1'},{amount:'0'},{amount:'1e5'},{method:'other'},{request:null},{actor:'manager'}])
    assert.equal((await send('receipt',{...receipt,...bad})).status,400)
})
test('desk transitions validate room number and headcount',async()=>{
  const line={request,id:unit,line:1}
  assert.equal((await send('arrive',{...line,adults:1,children:0})).status,200)
  assert.equal((await send('arrive',{...line,adults:1,children:0,expectedRoom:'101'})).status,200)
  assert.equal((await send('no_show',{...line,reason:'',expectedRoom:123})).status,400)
  assert.equal((await send('arrive',{...line,adults:1,children:0.5})).status,400)
  assert.equal((await send('depart',{...line,reason:'',line:0})).status,400)
  assert.equal((await send('no_show',{...line,reason:''})).status,200)
})
test('calendar bounds and move identity are validated before RPC',async()=>{
  const range={arrival:'2030-01-01',departure:'2030-01-31'}
  assert.equal((await send('calendar',range)).status,200)
  for(const departure of ['2030-02-01','2030-01-01','invalid'])
    assert.equal((await send('calendar',{...range,departure})).status,400)
  const move={request,id:unit,line:1,from:hotel,target:unit}
  assert.deepEqual(await (await send('move',move)).json(),['verified',hotel,'move',move])
  for(const bad of [{line:0},{target:hotel},{from:null},{request:undefined},{role:'owner'}])
    assert.equal((await send('move',{...move,...bad})).status,400)
})

