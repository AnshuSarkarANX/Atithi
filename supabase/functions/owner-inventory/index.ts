import { AccessError } from '../_shared/authorization.ts'
import { db, verifyUser } from '../_shared/database.ts'
import { ownerInventoryHandler } from './handler.ts'

Deno.serve(ownerInventoryHandler(verifyUser, async (caller_id, change) => {
  const { data, error } = await db.rpc('atithi_owner_inventory', { caller_id, change })
  if (error?.code === '42501') throw new AccessError(403, 'An owner account is required.')
  if (error?.code === 'P0002') throw new AccessError(404, 'This inventory item no longer exists.')
  if (error?.code === '23505') throw new AccessError(409, change?.kind === 'category' ? 'This category name is already in use.' : 'This code is already in use.')
  if (error?.code === '23503') throw new AccessError(400, 'Choose an existing room category.')
  if (error) throw error
  return data
}))
