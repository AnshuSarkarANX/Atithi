import { db,verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { operationsHandler } from './handler.ts'

Deno.serve(operationsHandler(verifyUser,async(caller,op,args)=>{
  const {data,error}=await db.rpc('atithi_operations',{caller,op,args})
  if(error&&['PT400','PT403','PT404','PT409'].includes(error.code))
    throw new AccessError(Number(error.code.slice(2)),error.message)
  if(error)throw error
  return data
}))
