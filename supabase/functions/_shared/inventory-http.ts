import { AccessError } from './authorization.ts'

export function inventoryEndpoint(methods: string[], run: (request: Request) => Promise<unknown>, unavailable = 'Inventory is unavailable.') {
  const allow = [...methods, 'OPTIONS'].join(', ')
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'apikey, authorization, x-client-info, content-type',
    'Access-Control-Allow-Methods': allow,
    'Cache-Control': 'no-store',
  }
  return async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (!methods.includes(request.method)) {
      return new Response(null, { status: 405, headers: { ...headers, Allow: allow } })
    }
    try {
      return Response.json(await run(request), { headers })
    } catch (error) {
      const failure = error instanceof AccessError ? error : new AccessError(503, unavailable)
      return Response.json({ error: failure.message }, { status: failure.status, headers })
    }
  }
}
