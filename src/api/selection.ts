import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { Choice, Estimate, HotelResponse } from '../../supabase/functions/hotel-selection/handler'
export type { Choice, Estimate, Hotel } from '../../supabase/functions/hotel-selection/handler'

export function selection(search:string, signal:AbortSignal):Promise<HotelResponse>
export function selection(search:string, signal:AbortSignal, choices:Choice[]):Promise<Estimate>
export async function selection(search:string, signal:AbortSignal, choices?:Choice[]) {
  if(!supabase) throw new Error('Hotel selection is unavailable.')
  const {data,error}=await supabase.functions.invoke('hotel-selection?'+search,{
    method:choices?'POST':'GET',body:choices?{choices}:undefined,signal,
  })
  if(error instanceof FunctionsHttpError) {
    const detail=await error.context.json().catch(()=>null)
    if(typeof detail?.error==='string') throw new Error(detail.error)
  }
  if(error||!data) throw new Error('Could not check this stay. Please retry.')
  return data
}
