import test from 'node:test'
import assert from 'node:assert/strict'
import {operationsHandler} from '../supabase/functions/operations/handler.ts'
import {AccessError} from '../supabase/functions/_shared/authorization.ts'

const hotel='10000000-0000-4000-8000-000000000001'
const args={hotel,start:'2026-01-01',end:'2026-01-31'}
const send=(handle,op,input,headers={authorization:'Bearer test'})=>handle(new Request('https://example.invalid/operations',
  {method:'POST',headers,body:JSON.stringify({op,args:input})}))
const verify=async()=>({id:'verified'})
test('reports reject missing identity, invalid windows and extra privileges',async()=>{
  const handle=operationsHandler(verify,async()=>assert.fail('Unexpected database access'))
  assert.equal((await send(handle,'export',args,{})).status,401)
  for(const change of [{hotel:null},{end:'2025-12-31'},{end:'2026-02-31'},{end:'2027-01-02'},{actor:'me'},{role:'owner'}])
    assert.equal((await send(handle,'report',{...args,...change})).status,400)
  for(const input of [{hotel},{hotel,request:hotel,revision:0,reason:' '},{hotel,request:hotel,revision:0,reason:'Test',actor:hotel}])
    assert.equal((await send(handle,'pause',input)).status,400)
})
test('CSV authenticates each download, escapes formulas and preserves exact rupees',async()=>{
  let enabled=true
  const handle=operationsHandler(verify,async(caller,op,input)=>{
    assert.equal(caller,'verified')
    assert.deepEqual(input,args)
    assert.equal(op,'export')
    if(!enabled)throw new AccessError(403,'Denied')
    return {rows:[{id:hotel,types:' =T("A,B")',advance:'250.25',offline:'501.50',refunded:'250.25',due:'2500.01'}]}
  })
  const {csv}=await (await send(handle,'export',args)).json()
  assert.ok(csv.includes("' =T(\"\"A,B\"\")"))
  assert.ok(csv.includes('"250.25","501.50","250.25","","2500.01"'))
  enabled=false
  assert.equal((await send(handle,'export',args)).status,403)
})
