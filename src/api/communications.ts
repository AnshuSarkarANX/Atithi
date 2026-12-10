import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export type Inquiry = {
  id: string; sender_email: string; contact_email: string | null; message: string
  reply: string | null; resolved_at: string | null; created_at: string
}
export type Notice = {
  id: string; kind: 'inquiry_received' | 'inquiry_replied' | 'inquiry_resolved' | 'booking_confirmed'
  inquiry_id: string | null; booking_id: string | null; created_at: string; read_at: string | null
}
export async function communications<T>(token: string, query = '', body?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Sign in to continue.')
  const { data, error } = await supabase.functions.invoke<T>('communications' + query, {
    method: body ? 'POST' : 'GET', body, headers: { Authorization: 'Bearer ' + token },
  })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    if (typeof detail?.error === 'string') throw new Error(detail.error)
  }
  if (error || !data) throw new Error('Unable to reach the hotel inbox. Please try again.')
  return data
}
