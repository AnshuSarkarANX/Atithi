import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { teamHandler } from './handler.ts'

Deno.serve(teamHandler(verifyUser, async (caller_id, operation, payload) => {
  const { data, error } = operation==='preview'
    ? await db.rpc('atithi_invitation_preview',{caller_id,invitation_id:payload.invitation_id})
    : operation==='portfolio'?await db.rpc('atithi_owner_portfolio',{caller_id})
      : await db.rpc('atithi_team', { caller_id, operation, payload })
  if (error && ['PT400', 'PT403', 'PT404', 'PT409'].includes(error.code)) {
    throw new AccessError(Number(error.code.slice(2)), error.message)
  }
  if (error) throw error
  if (operation==='preview') {
    const cover = data.cover_path ? await db.storage.from('property-covers').createSignedUrl(data.cover_path,120) : null
    const gallery = data.photos.length ? await db.storage.from('room-photos').createSignedUrls(data.photos,120) : null
    data.photos = [cover?.data?.signedUrl,...(gallery?.data??[]).map(item=>item.signedUrl)].filter(Boolean)
    delete data.cover_path
  }
  if (operation === 'read'||operation==='portfolio') {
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
