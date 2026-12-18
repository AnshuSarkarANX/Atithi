import { db,verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { deskHandler } from './handler.ts'

Deno.serve(deskHandler(verifyUser,async(caller,hotel,op,args)=>{
  const calendar=op==='calendar'||op==='move'||'expectedRoom' in args
  const {data,error}=await db.rpc(calendar?'atithi_calendar':'atithi_front_desk',{caller,hotel,op,args})
  if(error&&['PT400','PT403','PT404','PT409'].includes(error.code))
    throw new AccessError(Number(error.code.slice(2)),error.message)
  if(error)throw error
  return data
}))
