type Inventory = { rooms: number; meals: number }

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, x-client-info, content-type',
  'Cache-Control': 'no-store',
}

export async function handleStatus(request: Request, readInventory: () => Promise<Inventory>): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, OPTIONS' } })
  }

  try {
    const { rooms, meals } = await readInventory()
    return Response.json({ rooms, meals }, { headers })
  } catch {
    return Response.json({ error: 'Inventory is unavailable.' }, { status: 503, headers })
  }
}
