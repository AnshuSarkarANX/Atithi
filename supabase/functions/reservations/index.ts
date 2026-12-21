import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { reservationHandler } from './handler.ts'

Deno.serve(reservationHandler(verifyUser, {
  async list(caller_id, booking_id) {
    const { data, error } = await db.rpc('atithi_guest_stays', { caller_id, booking_id })
    if (error?.code === 'PT403' || error?.code === 'PT409') throw new AccessError(Number(error.code.slice(2)),error.message)
    if (error || !Array.isArray(data)) throw new Error('Booking lookup failed')
    return data
  },
  async staffActive(caller_id) {
    const { data,error } = await db.rpc('atithi_staff_active_stays',{caller_id})
    if (error?.code === 'PT403' || error?.code === 'PT409') throw new AccessError(Number(error.code.slice(2)),error.message)
    if (error || !Array.isArray(data)) throw new Error('Booking lookup failed')
    return data
  },
  async checkout(caller_id, selection, request_key, reviewed) {
    const {data,error}=await db.rpc('atithi_checkout',{caller_id,selection,request_key,reviewed})
    if(error&&['PT400','PT403','PT409','PT503'].includes(error.code))
      throw new AccessError(Number(error.code.slice(2)),error.message)
    if(error) throw error
    return data
  },
  async reserve(caller_id, selection, request_key, reviewed_quote) {
    const { data, error } = await db.rpc('atithi_reserve', { caller_id, selection, request_key, reviewed_quote })
    if (error && ['PT400','PT403','PT409','PT503'].includes(error.code)) {
      throw new AccessError(Number(error.code.slice(2)), error.message)
    }
    if (error?.code === '23P01') throw new AccessError(409, 'This room is already occupied for those dates.')
    if (error) throw error
    return data
  },
}))
