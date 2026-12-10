import { supabase } from '@/lib/supabase'

export async function fetchFoundationStatus(): Promise<{ rooms: number; meals: number }> {
  if (!supabase) throw new Error('Supabase configuration is required.')
  const { data, error } = await supabase.functions.invoke('foundation-status', { method: 'GET' })
  if (error || !Number.isSafeInteger(data?.rooms) || data.rooms < 0 ||
      !Number.isSafeInteger(data?.meals) || data.meals < 0) {
    throw new Error('Unable to read inventory. Check the Supabase URL, key and Edge Function.')
  }
  return { rooms: data.rooms, meals: data.meals }
}
