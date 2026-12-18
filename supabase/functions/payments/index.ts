import { db,verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { paymentHandler } from './handler.ts'

const env=(key:string)=>Deno.env.get(key)??''
Deno.serve(paymentHandler({
  verify:verifyUser,send:fetch,
  config:{key:env('RAZORPAY_KEY_ID'),secret:env('RAZORPAY_KEY_SECRET'),
    webhook:env('RAZORPAY_WEBHOOK_SECRET'),worker:env('ATITHI_PAYMENT_WORKER_SECRET')},
  async rpc(caller,op,args){
    if(op==='failure'&&caller===null){
      const result=await db.rpc('atithi_failed_payment',{order_ref:args.order,payment_ref:args.payment})
      if(result.error)throw result.error
      return result.data
    }
    const {data,error}=await db.rpc('atithi_payments',{caller,op,args})
    if(error&&['PT400','PT403','PT404','PT409'].includes(error.code))
      throw new AccessError(Number(error.code.slice(2)),error.message)
    if(error)throw error
    return data
  },
}))
