export type AccountRole = 'guest' | 'owner' | 'staff'
export type StaffDesignation = 'manager' | 'receptionist'

export type AccountProfile = { user_id: string } & (
  | { role: 'guest'; assigned_hotel_id: null; designation: null; legacy_owner: false }
  | { role: 'owner'; assigned_hotel_id: null; designation: null; legacy_owner: boolean }
  | { role: 'staff'; assigned_hotel_id: string; designation: StaffDesignation; legacy_owner: false }
)

const uuid = (value: unknown): value is string => typeof value === 'string' &&
  /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)

// Used at both the database response boundary and the browser response boundary.
// Whitelist fields so an internal projection cannot leak into the account response.
export function readAccountProfile(value: unknown, callerId: string): AccountProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid account profile')
  const { user_id, role, assigned_hotel_id, designation, legacy_owner } = value as Record<string, unknown>
  if (!uuid(user_id) || user_id !== callerId) throw new Error('Invalid account profile')

  if (role === 'staff' && uuid(assigned_hotel_id) &&
      (designation === 'manager' || designation === 'receptionist') && legacy_owner === false) {
    return { user_id, role, assigned_hotel_id, designation, legacy_owner }
  }
  if (assigned_hotel_id === null && designation === null) {
    if (role === 'guest' && legacy_owner === false) {
      return { user_id, role, assigned_hotel_id, designation, legacy_owner }
    }
    if (role === 'owner' && typeof legacy_owner === 'boolean') {
      return { user_id, role, assigned_hotel_id, designation, legacy_owner }
    }
  }
  throw new Error('Invalid account profile')
}
