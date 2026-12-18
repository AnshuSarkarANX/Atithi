import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { registrationHandler } from './handler.ts'

const bucket = db.storage.from('property-covers')
Deno.serve(registrationHandler(verifyUser, {
  async run(caller_id, operation, payload) {
    const { data, error } = await db.rpc('atithi_registration', { caller_id, operation, payload })
    if (error && ['PT400','PT403','PT409'].includes(error.code)) {
      throw new AccessError(Number(error.code.slice(2)), error.message)
    }
    if (error || !data) throw error
    return data
  },
  async upload(path, file) {
    const { error } = await bucket.upload(path, file, { contentType: file.type })
    if (error) throw new AccessError(503,'Photo upload failed. Your saved draft is unchanged.')
  },
  async remove(path) {
    const { error } = await bucket.remove([path])
    if (error) console.warn('Cover cleanup failed', path)
  },
  async preview(path) {
    const { data, error } = await bucket.download(path)
    if (error || !data) return ''
    const bytes = new Uint8Array(await data.arrayBuffer())
    let binary = ''
    for (let i=0; i<bytes.length; i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192))
    return 'data:' + data.type + ';base64,' + btoa(binary)
  },
}))
