import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { TeamAction, TeamRole } from '../../supabase/functions/property-team/handler'

export type { TeamAction, TeamRole }
type Role = 'owner' | TeamRole
type Invitation = { id: string; role: TeamRole; expires_at: string }
export type Period={period:'today'|'tomorrow'|'week'|'month'}|{period:'custom';start:string;end:string}
export type Report={
  today:string;first:string;last:string;due:string
  days:{day:string;used:number;capacity:number}[]
  parties:{kind:'present'|'tomorrow'|'arrivals'|'departures'|'held'|'pending';day:string;guest:string;ref:string;legacy:boolean;guests:number;rooms:string[]}[]
  balances:{ref:string;guest:string;amount:string}[]
}
export type OccupancyDay = { day:string; used:number; capacity:number; observed?:boolean; partial?:boolean }
export type Access = {
  denied?: string
  as_of: string
  hotels: { id: string; name: string; locality: string | null; role: Role
    status: 'draft' | 'published' | 'paused'; platform_paused: boolean; location:string; photo?:string
    rooms:number; completed:string[]; missing:string[] | null; daily?:OccupancyDay[]|null
    activity: {occupied?:number;present?:number;upcoming?:number;guest_capacity?:number;arrivals:number;tomorrow:number;departures:number;pending:number;reserved:number
      occupancy?:number|null;operational?:number;vacant?:number;report?:Report} }[]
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

export async function readTeam(token: string, property: string | undefined, signal: AbortSignal, range?:Period): Promise<Access> {
  const path=property?'?'+new URLSearchParams({property_id:property,...range}).toString():''
  const data = await request(token, path, undefined, signal)
  if (!Array.isArray(data.hotels) || !Array.isArray(data.invitations)) throw new Error('Cannot load hotels.')
  return data
}

export async function changeTeam(token: string, action: TeamAction) {
  const result = await request(token, '', action)
  if (result.ok !== true) throw new Error('Check the latest hotel access before retrying.')
}

export type InvitationPreview = {
  id:string; property_id:string; name:string; role:TeamRole; expires_at:string
  description:string|null; kind:string|null; location:string; address:string|null; phone:string|null
  facilities:string[]; photos:string[]; has_active_bookings:boolean
}
export async function readInvitation(token:string,id:string,signal:AbortSignal):Promise<InvitationPreview> {
  const data=await request(token,'?'+new URLSearchParams({invitation_id:id}),undefined,signal)
  if(data.denied||data.id!==id||!Array.isArray(data.photos))throw new Error(data.denied||'Invitation unavailable.')
  return data
}

export type Portfolio = {hotels:Access['hotels'];as_of:string;portfolio:{
  present:number;upcoming:number;occupied:number;operational:number;daily:OccupancyDay[]
}}
export async function readPortfolio(token:string,signal:AbortSignal):Promise<Portfolio> {
  const data=await request(token,'?portfolio=1',undefined,signal)
  if(data.denied||!Array.isArray(data.hotels)||!Array.isArray(data.portfolio?.daily))throw new Error(data.denied||'Portfolio unavailable.')
  return data
}
