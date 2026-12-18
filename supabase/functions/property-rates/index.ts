import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { ratesHandler } from './handler.ts'

Deno.serve(ratesHandler(verifyUser,async(caller_id,hotel,action,payload)=>{
  const {data,error}=await db.rpc('atithi_property_rates',{caller_id,hotel,action,payload})
  if(error && ['PT400','PT403','PT409'].includes(error.code)) throw new AccessError(Number(error.code.slice(2)),error.message)
  if(error || !data) throw error
  return data
}))
