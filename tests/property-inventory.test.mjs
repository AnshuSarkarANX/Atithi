import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { propertyInventoryHandler } from '../supabase/functions/property-inventory/handler.ts'
import { AccessError } from '../supabase/functions/_shared/authorization.ts'

const hotel='10000000-0000-4000-8000-000000000001'
const type='20000000-0000-4000-8000-000000000001'
const room={kind:'room',numbers:['101','102'],type_id:type,active:true,floor:'1'}
const category={kind:'type',name:'Double',beds:'Queen',rate:'1800.25',advance:'20',capacity:'2'}
const meal={kind:'meal',code:'BF',category:'Breakfast',name:'Toast',price:'45.50',active:true}
function call(body,services={},token='valid',query='?property_id='+hotel) {
  const handler=propertyInventoryHandler(async t=>t==='valid'?{id:'verified'}:null,{
    run:async(caller,id,change)=>({caller,id,change,types:[]}),...services,
  })
  return handler(new Request('https://example.invalid/inventory'+query,{
    method:body?'POST':'GET',headers:{authorization:'Bearer '+token},
    body:!body?undefined:body instanceof globalThis.FormData?body:JSON.stringify(body),
  }))
}
test('property inventory binds the verified user and rejects forged access',async()=>{
  assert.equal((await call(null,{},'expired')).status,401)
  assert.equal((await call(null,{},'valid','?property_id='+hotel+'&property_id='+hotel)).status,400)
  assert.equal((await call({...meal,caller_id:hotel})).status,400)
  assert.deepEqual(await (await call(room)).json(),{caller:'verified',id:hotel,change:room,types:[]})
})
test('room batches reject empty, repeated, excessive and multi-edit numbers',async()=>{
  for(const numbers of [[],['a','A'],['  '],Array.from({length:101},(_,i)=>String(i))]){
    assert.equal((await call({...room,numbers})).status,400)
  }
  assert.equal((await call({...room,id:hotel,version:'1'})).status,400)
})
test('inventory validates money, capacities and meal categories',async()=>{
  for(const body of [category,meal,{...category,advance:null}]) assert.equal((await call(body)).status,200)
  for(const body of [{...category,advance:'100.01'},{...category,capacity:'0'},{...category,rate:'1.999'},
    {...meal,price:'-1'},{...meal,category:'Other'},{...meal,active:'true'}]) assert.equal((await call(body)).status,400)
})
function photo(bytes=readFileSync('src/assets/valley.jpg')) {
  const form=new globalThis.FormData()
  form.set('photo',new globalThis.Blob([bytes],{type:'image/jpeg'}),'cover.jpg')
  form.set('id',type)
  form.set('version','1-1')
  return form
}
test('room photos require valid content and a current hotel type before upload',async()=>{
  assert.equal((await call(photo('bad'))).status,400)
  assert.equal((await call(photo())).status,409)
  assert.equal((await call({kind:'photo',id:type,version:'1-1',path:'injected'})).status,400)
})
test('room photo conflict removes only the newly uploaded object',async()=>{
  let uploaded,removed
  const response=await call(photo(),{
    run:async(_,__,change)=>{
      if(change) throw new AccessError(409,'Stale')
      return {types:[{id:type,version:'1-1',photos:[]}]}
    },
    upload:async path=>{uploaded=path},remove:async path=>{removed=path},
  })
  assert.equal(response.status,409)
  assert.ok(uploaded.startsWith(hotel+'/'+type+'/'))
  assert.equal(removed,uploaded)
})
test('meal policy validates age bands, percentage and revision',async()=>{
  const change={kind:'meal_policy',revision:7,meal_policy:{free_through:5,adult_from:12,child_percent:50}}
  assert.equal((await call(change)).status,200)
  assert.equal((await call({...change,meal_policy:null})).status,200)
  for(const policy of [{...change.meal_policy,child_percent:101},{...change.meal_policy,free_through:12},{...change.meal_policy,adult_from:19}])
    assert.equal((await call({...change,meal_policy:policy})).status,400)
  assert.equal((await call({...change,revision:-1})).status,400)
})
