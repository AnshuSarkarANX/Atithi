import { AccessError } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { decimal,matchRooms,priceGroup,scaled,type Candidate,type Party,type Group,type ChildPolicy } from '../_shared/room-match.ts'
import { guestMealPrice,totalServings,type MealPlan,type MealPolicy } from '../_shared/meal-plan.ts'
import type { MealCategory } from '../_shared/meal-categories.ts'
import { parseSearch } from '../marketplace/handler.ts'
import { parseParty } from '../property-rates/handler.ts'
import { calendarDate } from '../availability/handler.ts'

type Dish={id:string;name:string;price:string;category:MealCategory}
type Listing={
  status:'published';slug:string;name:string;description:string|null;phone:string|null;address:string
  checkin:string;checkout:string;facilities:string[];kind:string;confirmation:string;cancellation:string;deadline:string|null
  cover:string|null;candidates:Candidate[];details:Record<string,{beds:string|null;photos:string[]}>;meals:Dish[];meal_policy?:MealPolicy|null
}
type Unavailable={status:'paused'|'unavailable'}
type Services={
  load:(listing:string,arrival:string,departure:string)=>Promise<Listing|Unavailable>
  sign:(bucket:string,paths:string[])=>Promise<Map<string,string>>
}
export type Choice=Group & {type:string;plan:MealPlan}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const invalid=(message:string)=>new AccessError(400,message)
function catalogue(data:Listing) {
  const types=new Map<string,{id:string;name:string;capacity:number;rate:string;advance:string;available:number;beds:string|null;policy?:ChildPolicy|null}>()
  for(const c of data.candidates) {
    const prior=types.get(c.type)
    if(prior) prior.available++
    else types.set(c.type,{id:c.type,name:c.name,capacity:c.capacity,rate:c.total,advance:c.advance,
      available:1,beds:data.details[c.type]?.beds??null,policy:c.policy})
  }
  return types
}
function mealCost(raw:unknown,dishes:Map<string,Dish>,arrival:string,departure:string,group:Group,policy?:MealPolicy|null) {
  if(!object(raw)) throw invalid('Check the meal schedule.')
  for(const [day,menu] of Object.entries(raw)) {
    if(day!=='daily'&&(!calendarDate(day)||day<arrival||day>=departure))
      throw invalid('Meals must fall on a stay night. Checkout day is excluded.')
    if(!object(menu)) throw invalid('Check the menu for each date.')
    const categories=new Set<string>()
    for(const [id,count] of Object.entries(menu)) {
      const dish=dishes.get(id)
      if(!dish) throw new AccessError(409,'A dish is no longer available. Refresh the menu and check your selection.')
      if(categories.has(dish.category)) throw invalid('Choose one dish per meal category per night.')
      if(typeof count!=='number'||!Number.isInteger(count)||count<1||count>32767)
        throw invalid('Servings must be whole numbers from 1 to 32,767.')
      if(policy&&count!==group.adults+group.children.length)
        throw invalid('Select meals for every guest assigned to the room.')
      categories.add(dish.category)
    }
  }
  const counts=totalServings(raw as MealPlan,arrival,departure)
  return Object.entries(counts).reduce((sum,[id,count])=>sum+(policy?
    BigInt(count/(group.adults+group.children.length))*guestMealPrice(dishes.get(id)!.price,group,policy):
    BigInt(count)*scaled(dishes.get(id)!.price)),0n)
}
function calculate(data:Listing,party:Party,arrival:string,departure:string,input:unknown) {
  if(!Array.isArray(input)||input.length!==party.rooms) throw invalid('Select the requested number of rooms.')
  const types=catalogue(data)
  const dishes=new Map(data.meals.map(d=>[d.id,d]))
  const guests=input.map(value=>{
    if(!object(value)||Object.keys(value).length!==4||typeof value.type!=='string'||!object(value.plan))
      throw invalid('Check each room selection.')
    return {adults:value.adults,children:value.children}
  })
  parseParty({...party,split:guests})
  let roomTotal=0n,mealTotal=0n,advance=0n
  const lines=input.map((row,i)=>{
    const type=types.get(row.type)
    if(!type||--type.available<0) throw new AccessError(409,'Room availability changed. Refresh and choose an available type.')
    const excess=row.adults+row.children.length-type.capacity
    if(excess>0)throw invalid('Move '+excess+' guest'+(excess===1?'':'s')+' out of Room '+(i+1)+'. It fits up to '+type.capacity+' guests.')
    const rate=priceGroup(data.candidates.find(candidate=>candidate.type===row.type)!,row)
    if(rate===null)throw invalid("Room "+(i+1)+" does not fit these guest ages.")
    const meals=mealCost(row.plan,dishes,arrival,departure,row,data.meal_policy)
    const deposit=((rate+meals)*scaled(type.advance)+5000n)/10000n
    roomTotal+=rate
    mealTotal+=meals
    advance+=deposit
    return {name:type.name,room:decimal(rate),meals:decimal(meals),total:decimal(rate+meals),advance:decimal(deposit)}
  })
  return {lines,rooms:decimal(roomTotal),meals:decimal(mealTotal),total:decimal(roomTotal+mealTotal),
    advance:decimal(advance),balance:decimal(roomTotal+mealTotal-advance)}
}
export type Estimate=ReturnType<typeof calculate>

async function describe(data:Listing,party:Party,arrival:string,departure:string,services:Services,roomTypes?:string[]) {
  const {slug,name,description,phone,address,checkin,checkout,facilities,kind,confirmation,cancellation,deadline,meals}=data
  const types=[...catalogue(data).values()]
  const paths=types.flatMap(t=>data.details[t.id]?.photos??[])
  const sign=(bucket:string,keys:string[])=>keys.length?services.sign(bucket,keys).catch(()=>new Map<string,string>()):new Map<string,string>()
  const [cover,images]=await Promise.all([sign('property-covers',data.cover?[data.cover]:[]),sign('room-photos',paths)])
  const recommendation=matchRooms(data.candidates,party)
  const available=[...data.candidates]
  const requested=party.split&&roomTypes?party.split.map((group,i)=>{
    const index=available.findIndex(candidate=>candidate.type===roomTypes[i]&&priceGroup(candidate,group)!==null)
    if(index<0)return null
    return {...group,type:available.splice(index,1)[0].type,plan:{}}
  }):null
  const choices:Choice[]=requested?.every(choice=>choice!==null)?requested:
    recommendation?.rooms.map(({type,adults,children})=>({type,adults,children,plan:{}}))??[]
  return {status:'published' as const,slug,name,description,phone,address,checkin,checkout,facilities,kind,confirmation,cancellation,
    deadline,meals,meal_policy:data.meal_policy??null,arrival,departure,party,choices,cover:data.cover?cover.get(data.cover)??null:null,
    types:types.map(t=>({...t,photos:(data.details[t.id]?.photos??[]).flatMap(path=>images.get(path)??[])}))}
}
export type Hotel=Awaited<ReturnType<typeof describe>>
export type HotelResponse=Hotel|Unavailable

export function selectionHandler(services:Services) {
  return inventoryEndpoint(['GET','POST'],async request=>{
    const params=new URL(request.url).searchParams
    const slug=params.get('listing')
    if(!slug||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||params.getAll('listing').length!==1) throw invalid('Choose a hotel.')
    params.delete('listing')
    const {party,arrival,departure,listing,roomTypes}=parseSearch(params)
    if(listing&&listing!==slug) throw invalid('Check the selected hotel.')
    const data=await services.load(slug,arrival,departure)
    if(data.status!=='published') {
      if(request.method==='POST') throw new AccessError(409,'This hotel is no longer available.')
      return data
    }
    if(request.method==='GET') return describe(data,party,arrival,departure,services,roomTypes)
    const body=await request.json().catch(()=>null)
    if(!object(body)||Object.keys(body).length!==1) throw invalid('Submit only the room selections.')
    return calculate(data,party,arrival,departure,body.choices)
  },'Could not check this hotel. Try again.')
}
