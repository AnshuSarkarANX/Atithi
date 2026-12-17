import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { InventoryDenied } from './propertyInventory'
import type { Party, matchRooms } from '../../supabase/functions/_shared/room-match'

export type RuleKind = 'rate'|'maintenance'|'closure'
export type Schedule = {
  property_id:string;name:string;today:string;status:'paused'|'published'
  types:{id:string;name:string;capacity:number;rate:string;advance:string|null}[]
  rooms:{id:string;number:string}[]
  rules:{id:string;kind:RuleKind;arrival_date:string;departure_date:string;amount:string|null;target:string}[]
}
type Dates = {arrival:string;departure:string}
export type Change = (Dates & {action:RuleKind;target:string;amount?:string}) | {action:'remove';target:string}
export type Preview = Dates & {action:'preview';party:Party}
type Result = {offer:ReturnType<typeof matchRooms>;alternative:number|null}
export function rates(token:string,hotel:string,body:Preview):Promise<Result>
export function rates(token:string,hotel:string,body?:Change,signal?:AbortSignal):Promise<Schedule>
export async function rates(token:string,hotel:string,body?:Preview|Change,signal?:AbortSignal) {
  if(!supabase) throw new Error('Sign in to manage rates.')
  const {data,error}=await supabase.functions.invoke('property-rates?property_id='+encodeURIComponent(hotel),{
    method:body?'POST':'GET',body,signal,headers:{Authorization:'Bearer '+token},
  })
  if(error instanceof FunctionsHttpError) {
    const detail=await error.context.json().catch(()=>null)
    if([401,403].includes(error.context.status)) throw new InventoryDenied(detail?.error||'Access unavailable.')
    if(typeof detail?.error==='string') throw new Error(detail.error)
  }
  if(error||data?.property_id!==hotel) throw new Error('Rates unavailable. Refresh before trying again.')
  return data
}
