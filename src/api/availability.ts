import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { Meal, Room } from './inventory'

export type GuestRoom = Omit<Room, 'active' | 'category_id'> & {
  category_name: string; advance_booking_enabled: boolean; advance_percent: number | null; room_total_inr: number
}
export type GuestMeal = Omit<Meal, 'active'>
type Availability = { rooms: GuestRoom[]; meals: GuestMeal[]; nights: number }

export async function fetchAvailability(search: string, signal: AbortSignal): Promise<Availability> {
  if (!supabase) throw new Error('Room search is unavailable. Check the project configuration.')
  const { data, error } = await supabase.functions.invoke<Availability>('availability?' + search, {
    method: 'GET', signal,
  })
  if (error instanceof FunctionsHttpError && error.context.status === 400) {
    const detail = await error.context.json().catch(() => null)
    throw new Error(typeof detail?.error === 'string' ? detail.error : 'Check your dates and guest count.')
  }
  if (error || !Array.isArray(data?.rooms) || !Array.isArray(data?.meals)) {
    throw new Error('We couldn’t load availability. Please try again.')
  }
  return data
}
