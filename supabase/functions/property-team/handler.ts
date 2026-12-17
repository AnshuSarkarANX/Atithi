import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'

export type TeamRole = 'manager' | 'receptionist'
export type TeamAction = { property_id: string } & (
  | { action: 'invite'; email: string; role: TeamRole }
  | { action: 'accept' | 'decline' | 'cancel'; invitation_id: string }
  | { action: 'revoke'; member_id: string }
  | { action: 'change_role'; member_id: string; role: TeamRole }
)
type Run = (caller: string, action: TeamAction['action'] | 'read', payload: Record<string, unknown>) => Promise<unknown>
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
      if (params.size !== 1 || !uuid(property_id)) throw invalid()
      return run(user.id, 'read', { property_id })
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
      case 'cancel':
      case 'accept':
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
