import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

import type { ChildPolicy } from '../../supabase/functions/_shared/room-match'
import type { MealPolicy } from '../../supabase/functions/_shared/meal-plan'

type RecordVersion = {id:string;version:string}
export type RoomType = RecordVersion & {name:string;beds:string|null;capacity:number;rate:string;advance:string|null;child_policy?:ChildPolicy|null;photos:{path:string;url:string|null}[]}
export type Unit = RecordVersion & {number:string;floor:string;type_id:string;active:boolean}
export type Dish = RecordVersion & {name:string;code:string;category:string|null;price:string;active:boolean}
export type Stock = {property_id:string;name:string;types:RoomType[];rooms:Unit[];meals:Dish[];meal_policy?:MealPolicy|null;meal_policy_revision?:number}
export type Change = FormData | Record<string,unknown>
export class InventoryDenied extends Error {}

export async function propertyInventory(token:string, hotel:string, body?:Change, signal?:AbortSignal):Promise<Stock> {
  if(!supabase) throw new Error('Sign in to continue.')
  const {data,error}=await supabase.functions.invoke('property-inventory?property_id='+encodeURIComponent(hotel),{
    method:body?'POST':'GET', body,signal,headers:{Authorization:'Bearer '+token},
  })
  if(error instanceof FunctionsHttpError) {
    const detail=await error.context.json().catch(()=>null)
    if([401,403].includes(error.context.status)) throw new InventoryDenied(detail?.error || 'Hotel access unavailable.')
    if(typeof detail?.error==='string') throw new Error(detail.error)
  }
  if(error||data?.property_id!==hotel||![data.rooms,data.types,data.meals].every(Array.isArray))
    throw new Error('Unable to load inventory. Refresh before retrying a save.')
  return data
}
