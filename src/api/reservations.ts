import type { Choice } from './selection'
export type StayQuote = {
  hotel:string; email:string; hold_minutes:number; arrival:string; departure:string
  cancellation:string; confirmation:string; deadline:string|null
  total:string; advance:string; balance:string
  lines:{name:string;rate:string;food:string;advance:string;percent:string;choice:Choice
    dishes:{id:string;name:string;price:string}[]}[]
}
import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { MealPlan } from '@/lib/mealPlan'
export type { Selection } from '../../supabase/functions/reservations/handler'

export type Quote = {
  room_name: string; nights: number; nightly_rate_inr: number; room_total_inr: number
  meal_total_inr: number; total_inr: number; advance_percent: number; advance_inr: number; hold_minutes: number
  meals: { meal_id: string; name: string; servings: number; price_per_serving_inr: number; line_total_inr: number }[]
}
export type Reviewed = { quote: Quote; version: string }
export type Booking = Partial<import('./payments').PaymentInfo> & {
  outstanding?:string; hotel:string; stay?:StayQuote; phone?:string
  id: string; room_name: string; guest_name: string; guest_email: string; guests: number
  check_in: string; check_out: string; status: string; special_requirements: string
  hold_expires_at: string | null; quote: Quote | null; meal_plan?: MealPlan | null
}
export function getBooking(token: string, id: string) {
  return reservationRequest<Booking>(token, 'reservations?id=' + encodeURIComponent(id))
}
export function reservations<T>(token: string, body?: Record<string, unknown>) {
  return reservationRequest<T>(token, 'reservations', body)
}
async function reservationRequest<T>(token: string, path: string, body?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Sign in to continue.')
  const { data, error } = await supabase.functions.invoke<T>(path, {
    method: body ? 'POST' : 'GET', body, headers: { Authorization: 'Bearer ' + token },
  })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    if (typeof detail?.error === 'string') throw new Error(detail.error)
  }
  if (error || !data) throw new Error('Unable to reach reservations. Please try again.')
  return data
}

export type ActiveStay = Pick<Booking,'id'|'hotel'|'check_in'|'check_out'|'status'|'guests'>
export function staffActiveStays(token:string) {
  return reservationRequest<ActiveStay[]>(token,'reservations?view=staff-active')
}
