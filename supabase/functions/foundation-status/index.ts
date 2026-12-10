import { createClient } from 'npm:@supabase/supabase-js@2.89.0'
import { handleStatus } from './handler.ts'

async function readInventory() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Missing function configuration')

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const [rooms, meals] = await Promise.all([
    db.from('rooms').select('id', { count: 'exact', head: true }).eq('active', true),
    db.from('meal_options').select('id', { count: 'exact', head: true }).eq('active', true),
  ])
  if (rooms.error || meals.error || rooms.count === null || meals.count === null) {
    throw new Error('Inventory read failed')
  }
  return { rooms: rooms.count, meals: meals.count }
}

Deno.serve((request) => handleStatus(request, readInventory))
