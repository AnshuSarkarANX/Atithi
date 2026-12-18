import { AccessError,requireUser,type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { calendarDate } from '../availability/handler.ts'

type Input=Record<string,unknown>
type Run=(caller:string,op:string,args:Input)=>Promise<unknown>
const uuid=(v:unknown)=>typeof v==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v)
const text=(v:unknown,max=100)=>typeof v==='string'&&!!v.trim()&&v.length<=max
function valid(op:string,a:Input){
  const exact=(...keys:string[])=>Object.keys(a).length===keys.length&&keys.every(k=>Object.hasOwn(a,k))
  if(op==='overview')return exact()
  if(op==='account')return exact('email')&&text(a.email,254)
  if(op==='report'||op==='export')return exact('hotel','start','end')&&uuid(a.hotel)&&calendarDate(a.start)&&
    calendarDate(a.end)&&a.start<=a.end&&Date.parse(a.end)-Date.parse(a.start)<=365*86400000
  if(!uuid(a.request)||!text(a.reason,500))return false
  const base=['request','reason']
  if(['suspend','restore','retry'].includes(op))return exact(...base,'target')&&uuid(a.target)
  if(op==='destination'||op==='remove')return exact(...base,'city','district','state','priority')&&
    [a.city,a.district,a.state].every(v=>text(v))&&typeof a.priority==='number'&&Number.isInteger(a.priority)&&a.priority>=1&&a.priority<=99999
  if(!uuid(a.hotel)||typeof a.revision!=='number'||!Number.isInteger(a.revision)||a.revision<0||a.revision>2147483647)return false
  if(op==='flag'||op==='dismiss')return exact(...base,'hotel','revision','target')&&uuid(a.target)&&a.hotel!==a.target
  return (op==='pause'||op==='clear')&&exact(...base,'hotel','revision')
}

const fields=['id','arrival','departure','source','types','status','total','advance','offline','refunded','refund_state','due','failures','no_shows']
function cell(value:unknown){
  const raw=String(value??'')
  const safe=/^[\s\uFEFF]*[=+@-]/.test(raw)?"'"+raw:raw
  return '"'+safe.replaceAll('"','""')+'"'
}
export function ledgerCsv(rows:Input[]){
  return [fields.join(','),...rows.map(row=>fields.map(k=>cell(row[k])).join(','))].join('\r\n')+'\r\n'
}

export function operationsHandler(verify:VerifyUser,run:Run){
  return inventoryEndpoint(['POST'],async req=>{
    const user=await requireUser(req,verify)
    const input=await req.json().catch(()=>null)
    if(!input||typeof input.op!=='string'||!input.args||typeof input.args!=='object'||Array.isArray(input.args)||
      Object.keys(input).length!==2||!valid(input.op,input.args))
      throw new AccessError(400,'Check dates, target and action details.')
    const data=await run(user.id,input.op,input.args)
    if(input.op==='export')return {csv:ledgerCsv((data as {rows:Input[]}).rows)}
    return data
  },'Could not verify the result. Refresh before retrying.')
}
