import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export type Policies = {
  confirmation: 'instant' | 'approval'
  arrival: string
  departure: string
  advance: string
  cancellation: 'flexible' | 'moderate' | 'strict' | 'non-refundable'
}
export type Details = Partial<Record<'name' | 'kind' | 'phone' | 'description' | 'address' |
  'locality' | 'city' | 'district' | 'state' | 'pin' | 'room_type' | 'room_number' | 'capacity' | 'rate', string>> & {
  facilities?: string[]
  policies?: Policies
  meal?: { name: string; category: string; price: string } | null
}
export type Listing = {
  defaults: Policies
  property_id?: string
  status?: 'draft' | 'published' | 'paused'
  revision?: number
  details?: Details
  missing?: string[]
  cover_path?: string | null
  preview?: string | null
  platform_paused?: boolean
}

export async function registration(token: string, id?: string, body?: FormData | Record<string, unknown>, signal?: AbortSignal): Promise<Listing> {
  if (!supabase) throw new Error('Sign in to manage your listing.')
  const query = id && !body ? '?property_id=' + encodeURIComponent(id) : ''
  const { data, error } = await supabase.functions.invoke('property-registration' + query, {
    method: body ? 'POST' : 'GET', body, signal, headers: { Authorization: 'Bearer ' + token },
  })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    if (typeof detail?.error === 'string') throw new Error(detail.error)
  }
  if (error || !data?.defaults || (id && data.property_id !== id)) throw new Error('Could not load the listing. Check My hotels and try again.')
  return data
}
