import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { Directory, Results } from '../../supabase/functions/marketplace/handler'
export type { Result, Suggestion } from '../../supabase/functions/marketplace/handler'

async function request<T>(params:URLSearchParams,signal:AbortSignal):Promise<T> {
  if(!supabase) throw new Error('Hotel search is unavailable. Check the public Supabase configuration.')
  const {data,error}=await supabase.functions.invoke('marketplace?'+params.toString(),{method:'GET',signal})
  if(error instanceof FunctionsHttpError) {
    const detail=await error.context.json().catch(()=>null)
    if(typeof detail?.error==='string') throw new Error(detail.error)
  }
  if(error||!data) throw new Error('Could not load hotels. Check your connection and retry.')
  return data
}
export function directory(term:string,recent:string[],signal:AbortSignal) {
  const params=new URLSearchParams({suggest:term})
  for(const slug of recent) params.append('recent',slug)
  return request<Directory>(params,signal)
}
export function searchHotels(params:URLSearchParams,signal:AbortSignal) {
  const query=new URLSearchParams(params)
  if(!query.has('children_ages'))query.set('children_ages',JSON.stringify(query.has('ages')?query.get('ages')!.split(',').map(Number):[]))
  query.delete('ages')
  return request<Results>(query,signal)
}
