import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export type PaymentInfo={
  id:string; status:string; decision_by:string|null; reason:string|null; paid_at:string|null
  ordered:boolean;refund:'none'|'queued'|'pending'|'processed'|'failed'
  events:{kind:string;at:string;amount:string}[]
}
export type LedgerRow=PaymentInfo & {name:string;advance:string;arrival:string;departure:string;deadline:string|null}
export type Preview={status:string;refund:string}

export async function payments<T>(token:string,body:Record<string,unknown>):Promise<T>{
  if(!supabase)throw new Error('Sign in to continue.')
  const {data,error}=await supabase.functions.invoke('payments',{body,headers:{Authorization:'Bearer '+token}})
  if(error instanceof FunctionsHttpError){
    const detail=await error.context.json().catch(()=>null)
    if(typeof detail?.error==='string')throw new Error(detail.error)
  }
  if(error||!data)throw new Error('Could not verify status. Refresh before trying again.')
  return data
}

type Checkout=new(options:Record<string,unknown>)=>{open:()=>void}
async function checkout(){
  const win=window as Window & {Razorpay?:Checkout}
  if(!win.Razorpay)await new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://checkout.razorpay.com/v1/checkout.js'
    script.onload=()=>resolve()
    script.onerror=()=>reject(new Error('Checkout failed to load. Check your connection.'))
    document.head.append(script)
  })
  if(!win.Razorpay)throw new Error('Checkout unavailable.')
  return win.Razorpay
}
export async function pay(token:string,id:string){
  const info=await payments<{verified?:boolean;key:string;order:string;amount:number}>(token,{id,action:'order'})
  if(info.verified)return
  if(!info.key.startsWith('rzp_test_'))throw new Error('Only test checkout is available.')
  const Razorpay=await checkout()
  await new Promise<void>((resolve,reject)=>{
    const modal=new Razorpay({key:info.key,order_id:info.order,amount:info.amount,currency:'INR',name:'Atithi',
      description:'Test advance',theme:{color:'#123a28'},modal:{ondismiss:()=>reject(new Error('Checkout closed. Check payment status before retrying.'))},
      handler:(response:{razorpay_payment_id:string;razorpay_signature:string})=>{
        payments(token,{id,action:'verify',payment:response.razorpay_payment_id,signature:response.razorpay_signature})
          .then(()=>resolve(),reject)
      }})
    modal.open()
  })
}
