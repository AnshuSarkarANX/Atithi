import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { photoExtension } from '../_shared/photo.ts'
import { validMealPolicy } from '../_shared/meal-plan.ts'

type Change = Record<string,unknown>
type Result = {
  types: { id:string; version:string; photos:string[] }[]
  removed?:string
}
type Services = {
  run:(caller:string,hotel:string,change:Change|null)=>Promise<Result>
  upload:(path:string,file:File)=>Promise<void>
  remove:(path:string)=>Promise<void>
  sign:(paths:string[])=>Promise<Map<string,string>>
}
const uuid = (v:unknown):v is string => typeof v==='string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(v)
const version = (v:unknown) => typeof v==='string' && /^\d{1,10}(-\d{1,10})?$/.test(v)
const invalid = (message='Check the inventory details.') => new AccessError(400,message)
function field(value:unknown,max:number,empty=false) {
  if(typeof value!=='string'||value.length>max||(!empty&&!value.trim())) throw invalid()
  return value.trim()
}
function money(value:unknown) {
  if(typeof value!=='string'||!/^\d{1,8}(\.\d{1,2})?$/.test(value)) throw invalid('Enter a rupee amount with up to two decimal places.')
  return value
}
function parse(input:unknown) {
  if(!input || typeof input!=='object'||Array.isArray(input)) throw invalid()
  const body=input as Change
  const {kind,id,active}=body
  const result:Change={kind}
  if(id!==undefined) {
    if(!uuid(id)||!version(body.version)) throw invalid()
    Object.assign(result,{id,version:body.version})
  }
  if(kind==='type') {
    const capacity=field(body.capacity,5)
    if(!/^[1-9]\d*$/.test(capacity)||Number(capacity)>32767) throw invalid('Enter a positive whole capacity up to 32,767.')
    const advance=body.advance===null?null:money(body.advance)
    if(Number(advance)>100) throw invalid('Advance cannot exceed 100%.')
    Object.assign(result,{name:field(body.name,100),beds:field(body.beds,200),rate:money(body.rate),capacity,advance})
    if(body.child_policy!==undefined){
      const p=body.child_policy as Record<string,unknown>|null
      if(p===null)result.child_policy=null
      else {
        if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==9)throw invalid('Check child policy.')
        const limits=['max_adults','max_children','max_total','included_adults','free_through','adult_from']
        if(limits.some(key=>typeof p[key]!=='number'||!Number.isSafeInteger(p[key]))||typeof p.infants_allowed!=='boolean')
          throw invalid('Check child policy.')
        const normalize=(v:unknown)=>Number(money(v)).toFixed(2)
        result.child_policy={...p,extra_adult:normalize(p.extra_adult),paid_child:normalize(p.paid_child)}
      }
    }
  } else if(kind==='meal_policy') {
    if(id!==undefined||typeof body.revision!=='number'||!Number.isSafeInteger(body.revision)||body.revision<0||
      (body.meal_policy!==null&&!validMealPolicy(body.meal_policy)))throw invalid('Check child meal age bands and percentage.')
    Object.assign(result,{revision:body.revision,meal_policy:body.meal_policy})
  } else if(kind==='room') {
    if(!uuid(body.type_id)||typeof active!=='boolean'||!Array.isArray(body.numbers)||!body.numbers.length||
      body.numbers.length>(id?1:100)) throw invalid('Choose a room type and enter up to 100 numbers. Edit one room at a time.')
    const numbers=body.numbers.map(n=>field(n,32))
    if(new Set(numbers.map(n=>n.toLowerCase())).size!==numbers.length) throw invalid('Enter each room number only once.')
    Object.assign(result,{numbers,type_id:body.type_id,floor:field(body.floor,40,true),active})
  } else if(kind==='meal') {
    if(typeof active!=='boolean'||!['Breakfast','Lunch','Dinner'].includes(field(body.category,10))) throw invalid()
    if(!id) result.code=field(body.code,32).toUpperCase()
    Object.assign(result,{name:field(body.name,100),price:money(body.price),category:field(body.category,10),active})
  } else if(kind==='remove_photo' && id) {
    result.path=field(body.path,180)
  } else throw invalid()
  if(Object.keys(body).length!==Object.keys(result).length) throw invalid()
  return result
}

export function propertyInventoryHandler(verify:VerifyUser,services:Services) {
  return inventoryEndpoint(['GET','POST'],async request=>{
    const {id:caller}=await requireUser(request,verify)
    const params=new URL(request.url).searchParams
    const hotel=params.get('property_id')
    if(params.size!==1||!uuid(hotel)) throw invalid('Choose a hotel.')
    let change:Change|null=null
    let uploaded:string|undefined
    if(request.method==='POST') {
      if(request.headers.get('content-type')?.startsWith('multipart/form-data')) {
        if(Number(request.headers.get('content-length'))>4194304+16384) throw invalid('Maximum photo size is 4 MB.')
        const form=await request.formData().catch(()=>null)
        const file=form?.get('photo'), id=form?.get('id'), revision=form?.get('version')
        if(!form||[...form.keys()].length!==3||!(file instanceof File)||!uuid(id)||!version(revision)) throw invalid()
        const ext=await photoExtension(file)
        const current=await services.run(caller,hotel,null)
        const type=current.types.find(t=>t.id===id)
        if(!type||type.version!==revision||type.photos.length>=8) throw new AccessError(409,'Refresh the room type or remove a photo first.')
        uploaded=hotel+'/'+id+'/'+crypto.randomUUID()+'.'+ext
        await services.upload(uploaded,file)
        change={kind:'photo',id,version:revision,path:uploaded}
      } else change=parse(await request.json().catch(()=>null))
    }
    let data
    try {
      data=await services.run(caller,hotel,change)
    } catch(error) {
      if(uploaded && error instanceof AccessError && error.status<500) await services.remove(uploaded)
      throw error
    }
    if(data.removed) await services.remove(data.removed)
    const paths=data.types.flatMap(t=>t.photos)
    const urls=paths.length?await services.sign(paths).catch(()=>new Map<string,string>()):new Map<string,string>()
    return {...data,types:data.types.map(t=>({...t,photos:t.photos.map(path=>({path,url:urls.get(path)??null}))}))}
  },'Inventory unavailable. Check saved items before retrying.')
}
