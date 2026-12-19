import { AccessError } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { matchRooms, type Candidate } from '../_shared/room-match.ts'
import { calendarDate } from '../availability/handler.ts'
import { parseParty } from '../property-rates/handler.ts'

export type Suggestion={name:string;label:string;slug:string|null}
export type Directory={suggestions:Suggestion[];recent:Suggestion[]}
type Listing={
  slug:string;name:string;kind:string;location:string;cover:string|null;facilities:string[]
  breakfast:boolean;confirmation:string;cancellation:string;deadline:string|null;rank:number;candidates:Candidate[]
}
type Offer=NonNullable<ReturnType<typeof matchRooms>>
export type Result=Omit<Listing,'candidates'|'rank'|'cover'> & {photo:string|null;offer:Offer;free:boolean}
export type Results={hotels:Result[];total:number;pages:number;page:number;kinds:string[];alternatives:Result[]}
type Services={
  directory:(term:string,recent:string[])=>Promise<Directory>
  search:(term:string,arrival:string,departure:string,listing:string|null)=>Promise<Listing[]>
  sign:(paths:string[])=>Promise<Map<string,string>>
}
const invalid=(message='Check the search link and try again.')=>new AccessError(400,message)
const slug=/^[a-z0-9]+(-[a-z0-9]+)*$/
const whole=(value:string|null)=>value&&/^[1-9]\d*$/.test(value)?Number(value):0
const flags=['ac','wifi','parking','restaurant','breakfast','free','instant']
const keys=['q','hotel','check_in','check_out','adults','rooms','ages','children_ages','split','room_types','sort','min','max','kind','page',...flags]
const normalize=(v:string)=>v.toLowerCase().replace(/[\s/\u2010-\u2015-]/g,'')
const compare=(a:string,b:string)=>a.length-b.length||a.localeCompare(b)
const amount=(s:string)=>Number(s).toFixed(2)
export function parseSearch(params:URLSearchParams) {
  if([...params.keys()].some(k=>!keys.includes(k)||params.getAll(k).length!==1)) throw invalid()
  const term=params.get('q')?.trim(),listing=params.get('hotel')
  const arrival=params.get('check_in'),departure=params.get('check_out')
  if(!term||term.length>500||(listing!==null&&!slug.test(listing))) throw invalid('Choose a destination in India.')
  if(!calendarDate(arrival)||!calendarDate(departure)||arrival>=departure) throw invalid('Check your stay dates.')
  let children=params.get('ages')?.split(',').map(v=>/^\d{1,2}$/.test(v)?Number(v):-1)??[]
  if(params.has('children_ages')){
    if(params.has('ages'))throw invalid()
    try {children=JSON.parse(params.get('children_ages')!)} catch {throw invalid()}
  }
  let split
  if(params.has('split')) {
    try {split=JSON.parse(params.get('split')!)} catch {throw invalid('Check the requested room split.')}
  }
  const party=parseParty({adults:whole(params.get('adults')),rooms:whole(params.get('rooms')),children,split})
  let roomTypes:string[]|undefined
  if(params.has('room_types')){
    try {roomTypes=JSON.parse(params.get('room_types')!)}catch {throw invalid()}
    if(!Array.isArray(roomTypes)||roomTypes.length!==party.rooms||roomTypes.some(id=>typeof id!=='string'||id.length>100))throw invalid()
  }
  const order=params.get('sort')??'relevance'
  const page=whole(params.get('page')??'1')
  const kind=params.get('kind')??''
  if(!Number.isSafeInteger(page)||page<1||!['relevance','low','high'].includes(order)||kind.length>60||
    flags.some(k=>params.has(k)&&params.get(k)!=='1')) throw invalid()
  const min=params.get('min'),max=params.get('max')
  if([min,max].some(v=>v!==null&&!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(v))||
    (min!==null&&max!==null&&Number(min)>Number(max))) throw invalid('Check your minimum and maximum stay totals.')
  return {term,listing,arrival,departure,party,order,page,kind,min,max,roomTypes}
}

export function marketplaceHandler(services:Services) {
  return inventoryEndpoint(['GET'],async(request):Promise<Results|Directory>=>{
    const params=new URL(request.url).searchParams
    if(params.has('suggest')) {
      const term=params.get('suggest')!.trim()
      const recent=params.getAll('recent')
      if(term.length>500||recent.length>5||recent.some(v=>!slug.test(v))||params.size!==recent.length+1) throw invalid()
      return services.directory(term,recent)
    }
    const {term,listing,arrival,departure,party,order,page,kind,min,max}=parseSearch(params)
    const rows=await services.search(term,arrival,departure,listing)
    type Hit={row:Listing;offer:Offer;free:boolean}
    const hits:Hit[]=[]
    const now=Date.now()
    for(const row of rows) {
      const facilities=row.facilities.map(normalize)
      const free=!!row.deadline&&Date.parse(row.deadline)>now
      const checks:Record<string,boolean>={
        ac:facilities.some(x=>['ac','airconditioning','airconditioned'].includes(x)),
        wifi:facilities.some(x=>['wifi','freewifi'].includes(x)),
        parking:facilities.some(x=>['parking','freeparking','privateparking'].includes(x)),
        restaurant:facilities.includes('restaurant'),breakfast:row.breakfast,free,instant:row.confirmation==='instant',
      }
      if((kind&&row.kind.toLowerCase()!==kind.toLowerCase())||flags.some(k=>params.has(k)&&!checks[k])) continue
      let offer=matchRooms(row.candidates,party)
      if(!offer&&party.split)offer=matchRooms(row.candidates,{...party,split:undefined})
      const limit=Math.min(party.adults,row.candidates.length,9)
      const counts=Array.from({length:limit},(_,i)=>i+1)
        .filter(count=>count!==party.rooms)
        .sort((a,b)=>Math.abs(a-party.rooms)-Math.abs(b-party.rooms)||b-a)
      for(const count of counts){
        if(offer)break
        offer=matchRooms(row.candidates,{...party,rooms:count,split:undefined})
      }
      if(!offer||(min!==null&&compare(offer.total,amount(min))<0)||(max!==null&&compare(offer.total,amount(max))>0)) continue
      hits.push({row,offer,free})
    }
    function sort(a:Hit,b:Hit) {
      return (order==='relevance'?a.row.rank-b.row.rank:0)||
        compare(a.offer.total,b.offer.total)*(order==='high'?-1:1)||a.row.slug.localeCompare(b.row.slug)
    }
    const pages=Math.max(1,Math.ceil(hits.length/10))
    const current=Math.min(page,pages)
    const visible=hits.sort(sort).slice((current-1)*10,current*10)
    const alternatives:Hit[]=[]
    const paths=[...visible,...alternatives].flatMap(h=>h.row.cover?[h.row.cover]:[])
    const photos=paths.length?await services.sign(paths).catch(()=>new Map<string,string>()):new Map<string,string>()
    function project({row,offer,free}:Hit):Result {
      const {slug,name,location,kind,facilities,breakfast,confirmation,cancellation,deadline}=row
      return {slug,name,location,kind,facilities,breakfast,confirmation,cancellation,deadline,offer,free,
        photo:row.cover?photos.get(row.cover)??null:null}
    }
    return {hotels:visible.map(project),total:hits.length,pages,page:current,
      kinds:[...new Set(rows.map(r=>r.kind))].sort(),alternatives:alternatives.map(project)}
  },'Search unavailable. Please try again.')
}
