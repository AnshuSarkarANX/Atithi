import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { calendarDate } from '../availability/handler.ts'

export type TeamRole = 'manager' | 'receptionist'
export type TeamAction = { property_id: string } & (
  | { action: 'invite'; email: string; role: TeamRole }
  | { action: 'accept'; invitation_id: string; acknowledge_bookings?: boolean }
  | { action: 'decline' | 'cancel'; invitation_id: string }
  | { action: 'revoke'; member_id: string }
  | { action: 'change_role'; member_id: string; role: TeamRole }
)
type Run = (caller: string, action: TeamAction['action'] | 'read' | 'preview' | 'portfolio', payload: Record<string, unknown>) => Promise<unknown>
const uuid = (v: unknown) => typeof v === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v)
const validRole = (v: unknown) => v === 'manager' || v === 'receptionist'
const invalid = () => new AccessError(400, 'Check the hotel, email and team action.')

export function teamHandler(verify: VerifyUser, run: Run) {
  return inventoryEndpoint(['GET', 'POST'], async request => {
    const user = await requireUser(request, verify)
    const params = new URL(request.url).searchParams
    if (request.method === 'GET') {
      const property_id = params.get('property_id')
      if (!params.size) return run(user.id, 'read', {})
      if(params.size===1&&params.get('portfolio')==='1')return run(user.id,'portfolio',{})
      const invitation_id = params.get('invitation_id')
      if (params.size === 1 && uuid(invitation_id)) return run(user.id,'preview',{invitation_id})
      if (!uuid(property_id)) throw invalid()
      if (params.size === 1) return run(user.id, 'read', { property_id })
      const period=params.get('period')
      if(params.size===2 && period && ['today','tomorrow','week','month'].includes(period))
        return run(user.id,'read',{property_id,period})
      const start=params.get('start'), end=params.get('end')
      if(params.size===4 && period==='custom' && calendarDate(start) && calendarDate(end) &&
        end>=start && Date.parse(end)-Date.parse(start)<=365*86400000)
        return run(user.id,'read',{property_id,period,start,end})
      throw new AccessError(400,'Choose a valid dashboard period of up to 366 days.')
    }
    if (params.size) throw invalid()
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body) || !uuid(body.property_id)) throw invalid()
    const { action, ...payload } = body
    const size = Object.keys(payload).length
    switch (action) {
      case 'invite':
        if (size !== 3 || !validRole(payload.role) || typeof payload.email !== 'string') throw invalid()
        payload.email = payload.email.trim().toLowerCase()
        if (payload.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) throw invalid()
        break
      case 'accept':
        if (!uuid(payload.invitation_id) || (size !== 2 && !(size === 3 && typeof payload.acknowledge_bookings === 'boolean'))) throw invalid()
        break
      case 'cancel':
      case 'decline':
        if (size !== 2 || !uuid(payload.invitation_id)) throw invalid()
        break
      case 'revoke':
        if (size !== 2 || !uuid(payload.member_id)) throw invalid()
        break
      case 'change_role':
        if (size !== 3 || !uuid(payload.member_id) || !validRole(payload.role)) throw invalid()
        break
      default: throw invalid()
    }
    return run(user.id, action, payload)
  }, 'Hotel access is unavailable. Please try again.')
}
