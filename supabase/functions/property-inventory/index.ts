import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { propertyInventoryHandler } from './handler.ts'

const bucket = db.storage.from('room-photos')
Deno.serve(propertyInventoryHandler(verifyUser,{
  async run(caller_id,hotel,change) {
    const {data,error}=await db.rpc('atithi_property_inventory',{caller_id,hotel,change})
    if(error && ['PT400','PT403','PT409'].includes(error.code)) throw new AccessError(Number(error.code.slice(2)),error.message)
    if(error||!data) throw error
    return data
  },
  async upload(path,file) {
    const {error}=await bucket.upload(path,file,{contentType:file.type})
    if(error) throw new AccessError(503,'Photo upload failed. Try again.')
  },
  async remove(path) {
    const {error}=await bucket.remove([path])
    if(error) console.warn('Room photo cleanup failed',path)
  },
  async sign(paths) {
    const {data}=await bucket.createSignedUrls(paths,300)
    const urls=new Map<string,string>()
    for(const item of data??[]) if(item.path && item.signedUrl) urls.set(item.path,item.signedUrl)
    return urls
  },
}))
