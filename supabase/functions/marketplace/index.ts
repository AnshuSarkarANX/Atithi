import { db } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { marketplaceHandler } from './handler.ts'

async function read(args:Record<string,unknown>) {
  const {data,error}=await db.rpc('atithi_marketplace',args)
  if(error?.code==='PT400') throw new AccessError(400,error.message)
  if(error||!data) throw error
  return data
}
Deno.serve(marketplaceHandler({
  directory:(term,recent)=>read({term,recent}),
  search:(term,arrival,departure,listing)=>read({term,arrival,departure,listing}),
  async sign(paths) {
    const {data}=await db.storage.from('property-covers').createSignedUrls(paths,600)
    const links=new Map<string,string>()
    for(const item of data??[]) if(item.path&&item.signedUrl) links.set(item.path,item.signedUrl)
    return links
  },
}))
