import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registrationHandler } from '../supabase/functions/property-registration/handler.ts'
import { AccessError } from '../supabase/functions/_shared/authorization.ts'

const property_id = '10000000-0000-4000-8000-000000000001'
const draft = {action:'create',property_id,details:{name:' Pine '}}
function call(data, services={}, token='valid') {
  const handler=registrationHandler(async t=>t==='valid'?{id:'self'}:null,{
    run:async (id,action,payload)=>({id,action,payload}), ...services,
  })
  return handler(new Request('https://example.invalid/register',{
    method:'POST',headers:{Authorization:'Bearer '+token},
    body:data instanceof globalThis.FormData?data:JSON.stringify(data),
  }))
}
test('registration uses verified identity and refuses injected roles or revisions',async()=>{
  assert.equal((await call(draft,{},'expired')).status,401)
  assert.deepEqual(await (await call(draft)).json(),{id:'self',action:'create',payload:{property_id,details:{name:'Pine'}}})
  for(const extra of [{role:'owner'},{caller_id:'other'},{revision:1},{action:'cover'}]){
    assert.equal((await call({...draft,...extra})).status,400)
  }
})
test('registration rejects invalid contact, rate, capacity, meal and policy fields',async()=>{
  for(const extra of [{name:' '},{phone:'123'},{pin:'000000'},{rate:'1.333'},{capacity:'-1'},{meal:{}},{policies:{}},{cover_path:'elsewhere'}]){
    assert.equal((await call({...draft,details:{...draft.details,...extra}})).status,400)
  }
})
function cover(bytes=readFileSync('src/assets/valley.jpg')) {
  const form=new globalThis.FormData()
  form.set('property_id',property_id)
  form.set('revision','1')
  form.set('cover',new globalThis.Blob([bytes],{type:'image/jpeg'}),'test.jpg')
  return form
}
test('reject invalid cover or stale draft before storage writes',async()=>{
  assert.equal((await call(cover('text'))).status,400)
  assert.equal((await call(cover(),{run:async()=>({revision:2})})).status,409)
})
test('cover cleanup preserves objects when commit is uncertain',async()=>{
  for(const status of [409,503]){
    let uploaded
    const removed=[]
    const result=await call(cover(),{
      run:async(_,action)=>{
        if(action==='read')return {revision:1,status:'draft',cover_path:'previous'}
        throw new AccessError(status,'Rejected')
      },
      upload:async path=>{uploaded=path},remove:async path=>removed.push(path),
    })
    assert.equal(result.status,status)
    assert.ok(uploaded.startsWith(property_id+'/'))
    assert.deepEqual(removed,status===409?[uploaded]:[])
  }
})

test('completion accepts one explicit optional choice and rejects hidden property edits',async()=>{
  const complete=details=>call({action:'complete',property_id,revision:4,details})
  for(const details of [{meal:null},{facilities:[]},{facilities:['Parking']}]){
    const result=await complete(details)
    assert.equal(result.status,200)
    assert.deepEqual((await result.json()).payload.details,details)
  }
  for(const details of [{},{name:'Other'},{facilities:[],meal:null},{policies:{}},{meal:false}]){
    assert.equal((await complete(details)).status,400)
  }
})


test('registration forwards the authoritative staff denial without retry',async()=>{
  let calls=0
  const result=await call(draft,{run:async()=>{
    calls++
    throw new AccessError(403,'Staff accounts cannot register hotels. Sign in with a separate owner account.')
  }})
  assert.equal(result.status,403)
  assert.deepEqual(await result.json(),{error:'Staff accounts cannot register hotels. Sign in with a separate owner account.'})
  assert.equal(calls,1)
})
