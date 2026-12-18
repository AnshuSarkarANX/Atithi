import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { scaled } from '../_shared/room-match.ts'

type Input = Record<string,unknown>
type Config = { key:string; secret:string; webhook:string; worker:string }
type Order = { id:string; order:string|null; amount:string }
type Job = Order & {payment:string;refund:string|null}
type Services = {
  verify:VerifyUser
  rpc:(caller:string|null,op:string,args:Input)=>Promise<unknown>
  config:Config
  send:typeof fetch
}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v)
const record=(v:unknown):v is Input=>!!v&&typeof v==='object'&&!Array.isArray(v)
const valid=(v:unknown,prefix:string):v is string=>typeof v==='string'&&v.startsWith(prefix)&&/^[A-Za-z0-9_]{5,80}$/.test(v)
const invalid=()=>new AccessError(400,'Check payment or booking details.')
const pending=()=>new AccessError(503,'Verification pending. Check booking status before trying again.')
const paise=(value:string)=>{
  const amount=Number(scaled(value))
  if(!Number.isSafeInteger(amount)||amount<=0)throw invalid()
  return amount
}
async function signed(secret:string,body:Uint8Array<ArrayBuffer>,signature:unknown) {
  if(!secret||typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature))return false
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  return crypto.subtle.verify('HMAC',key,Uint8Array.from(signature.match(/../g)!,v=>parseInt(v,16)),body)
}

export function paymentHandler({verify,rpc,config,send}:Services) {
  function configured(){
    if(!config.key.startsWith('rzp_test_')||!config.secret)
      throw new AccessError(503,'Razorpay test account unavailable.')
  }
  async function api(path:string,body?:Input,key?:string):Promise<Input> {
    configured()
    const res=await send('https://api.razorpay.com/v1/'+path,{
      method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Basic '+btoa(config.key+':'+config.secret),'Content-Type':'application/json',
        ...(key?{'X-Refund-Idempotency':key}:{})},body:body?JSON.stringify(body):undefined,
    })
    if(!res.ok)throw pending()
    return res.json()
  }
  async function refund(id:string) {
    const job=await rpc(null,'refund',{id}) as Job|null
    if(!job)return
    const amount=paise(job.amount)
    const result=job.refund?await api('refunds/'+job.refund):
      await api('payments/'+job.payment+'/refund',{amount,speed:'normal',receipt:id},id)
    if(result.payment_id!==job.payment||result.currency!=='INR'||result.amount!==amount||
      !valid(result.id,'rfnd_')||(job.refund&&job.refund!==result.id)||
      !['pending','processed','failed'].includes(String(result.status)))throw pending()
    await rpc(null,'settle',{id,refund:result.id,state:result.status})
  }
  async function capture(order:string,payment:string) {
    const data=await api('payments/'+payment)
    if(data.id!==payment||data.order_id!==order||data.currency!=='INR'||!Number.isSafeInteger(data.amount))throw invalid()
    if(data.status!=='captured'||data.captured!==true)throw pending()
    const result=await rpc(null,'capture',{order,payment,currency:data.currency,paise:data.amount}) as {id:string}
    await refund(result.id).catch(()=>undefined) // durable retry in worker
    return {verified:true}
  }
  async function reconcile(order:string) {
    const {items}=await api('orders/'+order+'/payments')
    if(!Array.isArray(items))throw pending()
    const paid=items.find(p=>p.status==='captured')
    if(paid&&valid(paid.id,'pay_'))return capture(order,paid.id)
    if(items.some(p=>p.status==='authorized'||p.status==='created'))throw pending()
    return {verified:false}
  }
  return inventoryEndpoint(['POST'],async request=>{
    const signature=request.headers.get('x-razorpay-signature')
    if(signature!==null){
      configured()
      const raw=new Uint8Array(await request.arrayBuffer())
      if(!await signed(config.webhook,raw,signature))throw new AccessError(401,'Invalid webhook signature.')
      const event=JSON.parse(new TextDecoder().decode(raw))
      if(!['payment.captured','payment.failed'].includes(event.event))return {ignored:true}
      const p=event.payload?.payment?.entity
      if(!valid(p?.id,'pay_')||!valid(p.order_id,'order_'))throw invalid()
      if(event.event==='payment.failed'){
        if(p.status!=='failed')throw invalid()
        await rpc(null,'failure',{order:p.order_id,payment:p.id})
        return {received:true}
      }
      return capture(p.order_id,p.id)
    }
    if(config.worker&&request.headers.get('x-atithi-worker')===config.worker){
      configured()
      const jobs=await rpc(null,'work',{}) as {id:string;order_id:string;refund_state:string}[]
      let failed=0
      for(let i=0;i<jobs.length;i+=5){
        const batch=await Promise.allSettled(jobs.slice(i,i+5).map(async job=>{
          if(job.refund_state!=='none')return refund(job.id)
          await rpc(null,'check',{id:job.id})
          return reconcile(job.order_id)
        }))
        failed+=batch.filter(b=>b.status==='rejected').length
      }
      return {checked:jobs.length,failed}
    }
    const user=await requireUser(request,verify)
    const body:unknown=await request.json().catch(()=>null)
    if(!record(body)||typeof body.action!=='string')throw invalid()
    const {id,hotel,action,reason}=body
    if(action==='ledger'&&uuid(hotel))return rpc(user.id,action,{hotel})
    if(!uuid(id))throw invalid()
    if(action==='preview')return rpc(user.id,action,{id})
    if(action==='cancel'||action==='approve'||action==='decline'||action==='hotel_cancel'){
      if(action!=='cancel'&&!uuid(hotel))throw invalid()
      if((action==='decline'||action==='hotel_cancel')&&(typeof reason!=='string'||!reason.trim()||reason.length>500))throw invalid()
      const result=await rpc(user.id,action,action==='cancel'?{id,preview:body.preview}:{hotel,id,reason})
      if(action!=='approve'&&config.key.startsWith('rzp_test_')&&config.secret)await refund(id).catch(()=>undefined)
      return result
    }
    if(!['order','verify','refresh'].includes(action))throw invalid()
    configured()
    const info=await rpc(user.id,action==='order'?'order':'lookup',{id}) as Order
    if(action==='order'){
      const amount=paise(info.amount)
      if(!info.order){
        const created=await api('orders',{amount,currency:'INR',receipt:id})
        if(created.amount!==amount||created.currency!=='INR'||created.receipt!==id||!valid(created.id,'order_'))throw pending()
        await rpc(null,'bind',{id,order:created.id})
        info.order=created.id
      }else if((await reconcile(info.order)).verified)return {verified:true}
      return {order:info.order,key:config.key,amount}
    }
    if(!info.order)throw invalid()
    if(action==='refresh')return reconcile(info.order)
    if(!valid(body.payment,'pay_')||!await signed(config.secret,new TextEncoder().encode(info.order+'|'+body.payment),body.signature))
      throw new AccessError(400,'Payment signature invalid. Check booking status.')
    return capture(info.order,body.payment)
  },'Payment status uncertain. Check My bookings before retrying.')
}
