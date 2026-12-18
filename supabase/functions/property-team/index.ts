import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { teamHandler } from './handler.ts'

Deno.serve(teamHandler(verifyUser, async (caller_id, operation, payload) => {
  const { data, error } = await db.rpc('atithi_team', { caller_id, operation, payload })
  if (error && ['PT400', 'PT403', 'PT404', 'PT409'].includes(error.code)) {
    throw new AccessError(Number(error.code.slice(2)), error.message)
  }
  if (error) throw error
  if (operation === 'read') {
    const paths = data.hotels.map((h: {cover_path:string|null}) => h.cover_path).filter(Boolean)
    const signed = paths.length ? await db.storage.from('property-covers').createSignedUrls(paths, 120) : null
    const urls = new Map(signed?.data?.map(item => [item.path, item.signedUrl]))
    for (const hotel of data.hotels) {
      hotel.photo = urls.get(hotel.cover_path) ?? null
      delete hotel.cover_path
    }
  }
  return data
}))
