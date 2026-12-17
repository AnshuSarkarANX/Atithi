import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { TeamAction, TeamRole } from '../../supabase/functions/property-team/handler'

export type { TeamAction, TeamRole }
type Role = 'owner' | TeamRole
type Invitation = { id: string; role: TeamRole; expires_at: string }
export type Access = {
  denied?: string
  as_of: string
  hotels: { id: string; name: string; locality: string | null; role: Role
    status: 'draft' | 'published' | 'paused'; platform_paused: boolean; location:string; photo?:string
    rooms:number; completed:string[]; missing:string[] | null
    activity: {arrivals:number;tomorrow:number;departures:number;pending:number;reserved:number} }[]
  invitations: (Invitation & { property_id: string; name: string })[]
  members?: { id: string; email: string; role: Role }[]
  pending?: (Invitation & { email: string })[]
}

async function request(token: string, path: string, body?: TeamAction, signal?: AbortSignal) {
  if (!supabase) throw new Error('Sign in to continue.')
  const { data, error } = await supabase.functions.invoke('property-team' + path, {
    method: body ? 'POST' : 'GET', body, signal, headers: { Authorization: 'Bearer ' + token },
  })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    // Replace a previously authorized query result instead of retaining its
    // roster as stale data after a background refresh loses access.
    if (!body && (error.context.status === 401 || error.context.status === 403)) {
      return { hotels: [], invitations: [], denied: detail?.error || 'Sign in again to check hotel access.' }
    }
    if (typeof detail?.error === 'string') throw new Error(detail.error)
  }
  if (error || !data) throw new Error('Hotel access is unavailable. Please try again.')
  return data
}

export async function readTeam(token: string, property: string | undefined, signal: AbortSignal): Promise<Access> {
  const data = await request(token, property ? '?property_id=' + encodeURIComponent(property) : '', undefined, signal)
  if (!Array.isArray(data.hotels) || !Array.isArray(data.invitations)) throw new Error('Cannot load hotels.')
  return data
}

export async function changeTeam(token: string, action: TeamAction) {
  const result = await request(token, '', action)
  if (result.ok !== true) throw new Error('Check the latest hotel access before retrying.')
}
