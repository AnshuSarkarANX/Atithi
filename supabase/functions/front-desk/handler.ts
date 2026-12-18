import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { calendarDate } from '../availability/handler.ts'

type Input=Record<string,unknown>
type Run=(caller:string,hotel:string,op:string,args:Input)=>Promise<unknown>
const obj=(v:unknown):v is Input=>!!v&&typeof v==='object'&&!Array.isArray(v)
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(v)
const amount=(v:unknown)=>typeof v==='string'&&/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(v)
const count=(v:unknown,min:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=32767
const only=(v:Input,keys:string[])=>Object.keys(v).every(k=>keys.includes(k))
const dates=(v:Input)=>calendarDate(v.arrival)&&calendarDate(v.departure)&&v.departure>v.arrival
const invalid=(message:string)=>new AccessError(400,message)

function validate(op:string,v:Input) {
  if(op==='calendar'&&only(v,['arrival','departure'])&&dates(v)&&
    Date.parse(String(v.departure))-Date.parse(String(v.arrival))<=30*86400000)return
  if(op==='read'&&(!Object.keys(v).length||(only(v,['arrival','departure'])&&dates(v))))return
  if(!uuid(v.request))throw invalid('Missing request reference.')
  if(op==='create'){
    if(!only(v,['request','arrival','departure','name','phone','source','rooms'])||!dates(v)||
      typeof v.name!=='string'||!v.name.trim()||v.name.length>150||typeof v.phone!=='string'||!/^\d{10}$/.test(v.phone)||
      !['walk_in','phone','external'].includes(String(v.source))||typeof v.source!=='string'||
      !Array.isArray(v.rooms)||!v.rooms.length)throw invalid('Check source, guest name, ten-digit phone and stay dates.')
    const used=new Set<string>()
    for(const room of v.rooms){
      if(!obj(room)||!only(room,['unit','price','adults','children'])||!uuid(room.unit)||used.has(room.unit)||
        !amount(room.price)||!count(room.adults,1)||!count(room.children,0))
        throw invalid('Choose distinct rooms with valid guest counts and agreed totals.')
      used.add(room.unit)
    }
    return
  }
  const base=['id','request']
  if(!uuid(v.id))throw invalid('Choose a booking.')
  if(op==='receipt'&&only(v,[...base,'amount','method'])&&amount(v.amount)&&Number(v.amount)>0&&
    typeof v.method==='string'&&['cash','card','upi','bank'].includes(v.method))return
  if(count(v.line,1)){
    base.push('line')
    if((op==='arrive'||op==='no_show')&&typeof v.expectedRoom==='string'&&v.expectedRoom.trim())base.push('expectedRoom')
    if(op==='move'&&only(v,[...base,'from','target'])&&uuid(v.from)&&uuid(v.target)&&v.from!==v.target)return
    if(op==='arrive'&&only(v,[...base,'adults','children'])&&count(v.adults,1)&&count(v.children,0))return
    if((op==='depart'||op==='no_show')&&only(v,[...base,'reason'])&&typeof v.reason==='string'&&v.reason.length<=500)return
  }
  throw invalid('Check room action or receipt details.')
}

export function deskHandler(verify:VerifyUser,run:Run){
  return inventoryEndpoint(['POST'],async request=>{
    const caller=await requireUser(request,verify)
    const data=await request.json().catch(()=>null)
    if(!obj(data)||!only(data,['hotel','action','args'])||!uuid(data.hotel)||typeof data.action!=='string'||!obj(data.args))
      throw invalid('Choose a hotel and desk action.')
    validate(data.action,data.args)
    return run(caller.id,data.hotel,data.action,data.args)
  },'Front desk unavailable. Retry the same request to check its outcome.')
}
