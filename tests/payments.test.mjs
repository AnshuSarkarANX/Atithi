import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { paymentHandler } from '../supabase/functions/payments/handler.ts'

const id='10000000-0000-4000-8000-000000000001'
const config={key:'rzp_test_fixture',secret:'fixture',worker:'worker-fixture',webhook:'hook-fixture'}
const sign=(key,value)=>createHmac('sha256',key).update(value).digest('hex')
const order='order_Fixture'
const payment='pay_Fixture'
const info={id,order,amount:'1525.01'}
const capture={id:payment,order_id:order,amount:152501,currency:'INR',status:'captured',captured:true}
const request=(body,headers={authorization:'Bearer guest'})=>new Request('https://example.invalid/payments',{
  method:'POST',headers,body:JSON.stringify(body),
})
function setup(data=capture,settings=config){
  const calls=[],sent=[]
  const handler=paymentHandler({config:settings,verify:async()=>({id:'verified'}),
    rpc:async(user,op,args)=>{
      calls.push({user,op,args})
      if(op==='order')return {...info,order:null}
      if(op==='refund')return null
      return info
    },
    send:async(url,options)=>{sent.push({url,options});return globalThis.Response.json(data)},
  })
  return {handler,calls,sent}
}
test('test orders use exact server amount, authenticated caller and stored receipt',async()=>{
  const {handler,calls,sent}=setup({id:order,amount:152501,currency:'INR',receipt:id})
  const res=await handler(request({action:'order',id,amount:1,caller:'forged'}))
  assert.equal(res.status,200)
  assert.deepEqual(JSON.parse(sent[0].options.body),{amount:152501,currency:'INR',receipt:id})
  assert.deepEqual(calls[0],{user:'verified',op:'order',args:{id}})
  assert.equal(calls[1].op,'bind')
  assert.deepEqual(await res.json(),{order,key:config.key,amount:152501})
})
test('no live key, anonymous order or client-issued capture',async()=>{
  const {handler,sent}=setup(capture,{...config,key:'rzp_live_fixture'})
  assert.equal((await handler(request({action:'order',id}))).status,503)
  assert.equal((await handler(request({action:'order',id},{}))).status,401)
  assert.equal((await handler(request({action:'capture',id}))).status,400)
  assert.equal(sent.length,0)
})
test('checkout verifies signature against stored order then fetches capture',async()=>{
  const body={action:'verify',id,payment,signature:sign(config.secret,order+'|'+payment)}
  const {handler,calls}=setup()
  assert.equal((await handler(request(body))).status,200)
  assert.deepEqual(calls[1],{user:null,op:'capture',args:{order,payment,paise:152501,currency:'INR'}})
  for(const bad of [{order_id:'order_Wrong'},{currency:'USD'},{captured:false},{status:'authorized'},{id:'pay_Wrong'}]){
    const other=setup({...capture,...bad})
    assert.ok((await other.handler(request(body))).status>=400)
    assert.equal(other.calls.length,1)
  }
  assert.equal((await handler(request({...body,signature:'0'.repeat(64)}))).status,400)
})
test('webhooks require original bytes and separate secret',async()=>{
  const body={event:'payment.captured',payload:{payment:{entity:capture}}}
  const signature=sign(config.webhook,JSON.stringify(body))
  const {handler,calls}=setup()
  const headers={'x-razorpay-signature':signature}
  assert.equal((await handler(request({...body,extra:true},headers))).status,401)
  assert.equal(calls.length,0)
  assert.equal((await handler(request(body,headers))).status,200)
  assert.equal(calls[0].op,'capture')
})
test('retry uses reservation idempotency key and exact refund amount',async()=>{
  const keys=[],updates=[]
  const handler=paymentHandler({config,verify:async()=>null,
    rpc:async(_,op,args)=>{
      if(op==='work')return [{id,refund_state:'queued'}]
      if(op==='refund')return {...info,payment}
      updates.push(args)
    },
    send:async(_,options)=>{
      keys.push(options.headers['X-Refund-Idempotency'])
      assert.equal(JSON.parse(options.body).amount,152501)
      if(keys.length===1)throw Error('Lost response')
      return globalThis.Response.json({id:'rfnd_Fixture',payment_id:payment,amount:152501,currency:'INR',status:'processed'})
    },
  })
  const run=()=>handler(request({},{'x-atithi-worker':config.worker}))
  assert.equal((await (await run()).json()).failed,1)
  assert.equal((await (await run()).json()).failed,0)
  assert.deepEqual(keys,[id,id])
  assert.deepEqual(updates,[{id,refund:'rfnd_Fixture',state:'processed'}])
})
test('signed failed payment records provider attempt without confirming booking',async()=>{
  const body={event:'payment.failed',payload:{payment:{entity:{id:payment,order_id:order,status:'failed'}}}}
  const {handler,calls}=setup()
  const res=await handler(request(body,{'x-razorpay-signature':sign(config.webhook,JSON.stringify(body))}))
  assert.equal(res.status,200)
  assert.deepEqual(calls,[{user:null,op:'failure',args:{order,payment}}])
})
