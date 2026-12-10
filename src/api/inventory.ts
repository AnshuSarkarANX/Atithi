import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { InventoryChange } from '../../supabase/functions/owner-inventory/handler'
import type { MealCategory } from '../../supabase/functions/_shared/meal-categories'
export { mealCategories, type MealCategory } from '../../supabase/functions/_shared/meal-categories'

export type { InventoryChange }
export type InventoryItem = { id: string; code: string; name: string; active: boolean }
export type RoomCategory = { id: string; name: string; advance_booking_enabled: boolean; advance_percent: number | null }
export type Room = InventoryItem & { capacity: number; nightly_rate_inr: number; category_id: string }
export type Meal = InventoryItem & { price_per_serving_inr: number; category: MealCategory | null }
export type Inventory = { rooms: Room[]; meals: Meal[]; categories: RoomCategory[]; max_stay_nights: number | null }

export async function ownerInventory(token: string, change?: InventoryChange): Promise<Inventory> {
  if (!supabase) throw new Error('Supabase configuration is required.')
  const { data, error } = await supabase.functions.invoke<Inventory>('owner-inventory', {
    method: change ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token },
    body: change,
  })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    if (typeof detail?.error === 'string') throw new Error(detail.error)
  }
  if (error || !data) throw new Error('Unable to reach inventory. Please try again.')
  return data
}
