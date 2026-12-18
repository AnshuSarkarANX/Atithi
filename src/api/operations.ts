import {FunctionsHttpError} from '@supabase/supabase-js'
import {supabase} from '@/lib/supabase'

export type LedgerRow={id:string;arrival:string;departure:string;source:string;types:string;status:string;total:string;advance:string;offline:string;due:string;refunded:string;refund_state:string;failures:number;no_shows:number}
export type Statement={hotel:string;name:string;start:string;end:string;rows:LedgerRow[]
  totals:{advance:string;offline:string;net:string;due:string;refunded:string;cancelled:number;no_shows:number;failures:number}
  performance:{basis:string;capacity:number;used:number;revenue:string;occupancy:number|null;adr:string|null;revpar:string|null}[]
  mix:{source:string;room_type:string;nights:number;revenue:string}[]}
export type Account={id?:string;email?:string;enabled:boolean;protected:boolean}
export type Destination={city:string;district:string;state:string;priority:number}
export type Overview={
  accounts:number;bookings:number;failed_mail:number
  hotels:{id:string;name:string;location:string;status:string;revision:number;paused:boolean;original:string|null}[]
  destinations:Destination[]
  exceptions:{id:string;hotel:string;advance:string;refund:string;provider:string|null;attempts:number;failures:number}[]
  events:{action:string;actor:string;details:Record<string,unknown>;reason:string;recorded_at:string}[]
}
export async function operations<T>(token:string,op:string,args:Record<string,unknown>,signal?:AbortSignal):Promise<T>{
  if(!supabase)throw new Error('Sign in to continue.')
  const {data,error}=await supabase.functions.invoke('operations',{body:{op,args},signal,headers:{Authorization:'Bearer '+token}})
  if(error instanceof FunctionsHttpError){
    const detail=await error.context.json().catch(()=>null)
    if(typeof detail?.error==='string')throw new Error(detail.error)
  }
  if(error||!data)throw new Error('Unable to verify access. Please retry.')
  return data
}
