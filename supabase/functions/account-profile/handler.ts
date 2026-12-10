import { AccessError, requireSelf, requireUser, type VerifyUser } from '../_shared/authorization.ts'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, x-client-info, content-type',
  'Cache-Control': 'no-store',
}

type Profile = { user_id: string; role: 'guest' | 'staff' | 'owner' }
type ReadProfile = (userId: string) => Promise<Profile>

export async function handleProfile(request: Request, verify: VerifyUser, readProfile: ReadProfile) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, OPTIONS' } })
  }
  try {
    const user = await requireUser(request, verify)
    const params = new URL(request.url).searchParams
    if ([...params.keys()].some(key => key !== 'user_id') || params.getAll('user_id').length > 1) {
      throw new AccessError(400, 'Invalid profile query.')
    }
    const requestedId = params.get('user_id')
    if (requestedId !== null) requireSelf(user.id, requestedId)
    const profile = await readProfile(user.id)
    if (profile.user_id !== user.id) throw new Error('Unexpected profile')
    return Response.json({ user_id: profile.user_id, role: profile.role }, { headers })
  } catch (error) {
    const failure = error instanceof AccessError ? error : new AccessError(503, 'Account is unavailable.')
    return Response.json({ error: failure.message }, { status: failure.status, headers })
  }
}
