import { AccessError } from '../_shared/authorization.ts'
import { db } from '../_shared/database.ts'
import { availabilityHandler } from './handler.ts'

Deno.serve(availabilityHandler(async stay => {
  const { data, error } = await db.rpc('atithi_availability', stay)
  if (error?.code === '22023') throw new AccessError(400, error.message)
  if (error) throw error
  return data
}))
