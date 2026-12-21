import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { handleProfile } from './handler.ts'

async function readProfile(userId: string) {
  const { data, error } = await db.rpc('atithi_marketplace_account_profile', { caller_id: userId }).single()
  if (error?.code === 'PT403' || error?.code === 'PT409') {
    throw new AccessError(Number(error.code.slice(2)), error.message)
  }
  if (error || !data) throw new Error('Profile lookup failed')
  return data
}

Deno.serve(request => handleProfile(request, verifyUser, readProfile))
