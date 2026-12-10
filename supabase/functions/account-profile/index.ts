import { db, verifyUser } from '../_shared/database.ts'
import { handleProfile } from './handler.ts'

async function readProfile(userId: string) {
  const { data, error } = await db.rpc('atithi_account_profile', { caller_id: userId }).single()
  if (error || !data) throw new Error('Profile lookup failed')
  const { user_id, role } = data as Record<string, unknown>
  if (typeof user_id !== 'string' || (role !== 'guest' && role !== 'owner' && role !== 'staff')) {
    throw new Error('Invalid profile')
  }
  return { user_id, role } as { user_id: string; role: 'guest' | 'owner' | 'staff' }
}

Deno.serve(request => handleProfile(request, verifyUser, readProfile))
