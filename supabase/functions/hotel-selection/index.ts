import { db } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { selectionHandler } from './handler.ts'

Deno.serve(selectionHandler({
  async load(listing,arrival,departure) {
    const {data,error}=await db.rpc('atithi_hotel_selection',{listing,arrival,departure})
    if(error?.code==='PT400') throw new AccessError(400,error.message)
    if(error||!data) throw error
    return data
  },
  async sign(bucket,paths) {
    const {data}=await db.storage.from(bucket).createSignedUrls(paths,600)
    const urls=new Map<string,string>()
    for(const entry of data??[]) if(entry.path&&entry.signedUrl) urls.set(entry.path,entry.signedUrl)
    return urls
  },
}))
