import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { alternativeCount, matchRooms, type Party, type Group, type Candidate } from '../_shared/room-match.ts'
import { calendarDate } from '../availability/handler.ts'

type Input = Record<string,unknown>
type Run = (caller:string,hotel:string,action:string,payload:Input)=>Promise<{property_id:string;candidates?:Candidate[]}>
const invalid=(message='Check the rate or date selection.')=>new AccessError(400,message)
const object=(x:unknown):x is Input=>!!x && typeof x==='object' && !Array.isArray(x)
const uuid=(x:unknown):x is string=>typeof x==='string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(x)
const count=(x:unknown):x is number=>typeof x==='number' && Number.isSafeInteger(x) && x>0
function group(value:unknown):Group {
  if(!object(value)||!count(value.adults)||!Array.isArray(value.children)||
    value.children.some(age=>!Number.isInteger(age)||age<0||age>17))
    throw invalid('Each room needs an adult. Child ages must be whole numbers from 0 to 17.')
  return {adults:value.adults,children:value.children}
}

export function parseParty(value:unknown):Party {
  if(!object(value)||!count(value.rooms)||Object.keys(value).some(k=>!['rooms','adults','children','split'].includes(k)))
    throw invalid('Enter a whole room count.')
  const party=group(value)
  if(party.adults>30||party.children.length>10||value.rooms>9)
    throw invalid('Search supports up to 30 adults, 10 children and 9 rooms.')
  if(party.adults<value.rooms) throw invalid('Include at least one adult per room.')
  if(value.split===undefined) return {...party,rooms:value.rooms}
  if(!Array.isArray(value.split)||value.split.length!==value.rooms) throw invalid('Enter one group for each room.')
  const split=value.split.map(entry=>{
    const parsed=group(entry)
    if(Object.keys(entry).length!==2) throw invalid()
    return parsed
  })
  if(split.reduce((sum,g)=>sum+g.adults,0)!==party.adults||
    split.flatMap(g=>g.children).sort().join(',')!==[...party.children].sort().join(','))
    throw invalid('The split must include all adults and child ages exactly once.')
  return {...party,rooms:value.rooms,split}
}

export function ratesHandler(verify:VerifyUser,run:Run) {
  return inventoryEndpoint(['GET','POST'],async request=>{
    const user=await requireUser(request,verify)
    const params=new URL(request.url).searchParams
    const hotel=params.get('property_id')
    if(params.size!==1||!uuid(hotel)) throw invalid('Select a hotel.')
    if(request.method==='GET') return run(user.id,hotel,'read',{})
    const input:unknown=await request.json().catch(()=>null)
    if(!object(input)) throw invalid()
    const {action,arrival,departure,target,amount}=input
    const keys=Object.keys(input).length
    if(action==='remove' && uuid(target) && keys===2) return run(user.id,hotel,action,{target})
    if(!calendarDate(arrival)||!calendarDate(departure)||arrival>=departure) throw invalid('End date must follow start date.')
    if(action==='preview' && keys===4) {
      const party=parseParty(input.party)
      const {candidates}=await run(user.id,hotel,action,{arrival,departure})
      if(!candidates) throw new Error('Missing inventory')
      const offer=matchRooms(candidates,party)
      return {property_id:hotel,offer,alternative:offer?null:alternativeCount(candidates,party)}
    }
    if(!uuid(target)) throw invalid()
    if(action==='rate' && keys===5 && typeof amount==='string' && /^\d{1,8}(?:\.\d{1,2})?$/.test(amount))
      return run(user.id,hotel,action,{target,arrival,departure,amount})
    if((action==='closure'||action==='maintenance') && keys===4)
      return run(user.id,hotel,action,{target,arrival,departure})
    throw invalid()
  },'Rates unavailable. Refresh before retrying.')
}
