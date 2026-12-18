import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export type DeskRoom={line:number;number:string|null;capacity:number;type:string;adults:number;children:number;
  arrived:string|null;departed:string|null;state:string;overdue:boolean}
export type DeskStay={id:string;name:string;phone:string;source:string;status:string;arrival:string;departure:string;
  requests:string;total:string;paid:string;due:string;refund:string;rooms:DeskRoom[]
  history:{action:string;at:string;line:number|null;reason:string;method:string;amount:string}[]}
export type Desk={property_id:string;role:string;name:string;today:string;occupied:number;present:number;bookings:DeskStay[]
  units:{id:string;number:string;name:string;price:string;capacity:number}[]}
export async function desk<T>(token:string,hotel:string,action:string,args:Record<string,unknown>,signal?:AbortSignal):Promise<T>{
  if(!supabase)throw new Error('Sign in to manage stays.')
  const {data,error}=await supabase.functions.invoke('front-desk',{body:{hotel,action,args},signal,
    headers:{Authorization:'Bearer '+token}})
  if(error instanceof FunctionsHttpError){
    const detail=await error.context.json().catch(()=>null)
    if(typeof detail?.error==='string')throw new Error(detail.error)
  }
  if(error||!data||(['read','calendar'].includes(action)&&data.property_id!==hotel))throw new Error('Could not verify stay. Refresh before retrying.')
  return data
}
