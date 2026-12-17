import { createClient } from 'npm:@supabase/supabase-js@2.89.0'
import { handleStatus } from './handler.ts'

async function readInventory() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Missing function configuration')

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await db.rpc('atithi_foundation_status')
  if (error || !Number.isSafeInteger(data?.rooms) || !Number.isSafeInteger(data?.meals)) {
    throw new Error('Inventory read failed')
  }
  return { rooms: data.rooms, meals: data.meals }
}

Deno.serve((request) => handleStatus(request, readInventory))
