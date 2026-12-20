import { useState } from 'react'
import type { Choice, Hotel } from '@/api/selection'
import { decimal, scaled } from '../../supabase/functions/_shared/room-match'
import { guestMealPrice, type MealPlan, type MealCounts } from '../../supabase/functions/_shared/meal-plan'
import { nextDay } from '@/lib/stay'
import { rupees } from './MealPicker'

type Category='Breakfast'|'Lunch'|'Dinner'
type Preset='breakfast'|'breakfastDinner'|'all'|'custom'
export type MealPreference={decision:'yes'|'no'|null;preset:Preset|null}
export const emptyMealPreference:MealPreference={decision:null,preset:null}
const categories:Category[]=['Breakfast','Lunch','Dinner']
const money=(value:bigint)=>rupees.format(Number(decimal(value)))
const shortDate=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'})
const labelDate=(day:string)=>shortDate.format(new Date(day+'T00:00:00Z'))

export function normalizeMeals(plan:MealPlan,people:number):MealPlan {
  return Object.fromEntries(Object.entries(plan).map(([day,menu])=>[day,
    Object.fromEntries(Object.keys(menu).map(id=>[id,people]))]))
}
export const selectedMeals=(choices:Choice[])=>choices.some(c=>Object.values(c.plan).some(menu=>Object.keys(menu).length>0))

export function HotelMeals({hotel,choices,preference,change}:{
  hotel:Hotel;choices:Choice[];preference:MealPreference
  change:(preference:MealPreference,plans:MealPlan[])=>void
}) {
  const [customOpen,setCustomOpen]=useState(preference.preset==='custom')
  const [expandedGroups,setExpandedGroups]=useState<string[]>([])
  const dates:string[]=[]
  for(let day=hotel.arrival;day<hotel.departure;day=nextDay(day))dates.push(day)
  const mealById=new Map(hotel.meals.map(meal=>[meal.id,meal]))
  const dishFor=new Map<Category,Hotel['meals'][number]>()
  for(const category of categories){
    const dish=hotel.meals.filter(m=>m.category===category).sort((a,b)=>{
      const left=scaled(a.price),right=scaled(b.price)
      return left===right?a.id.localeCompare(b.id):left<right?-1:1
    })[0]
    if(dish)dishFor.set(category,dish)
  }
  const offered=categories.filter(category=>dishFor.has(category))
  const presets:{id:Exclude<Preset,'custom'>;name:string;categories:Category[]}[]=[]
  if(dishFor.has('Breakfast'))presets.push({id:'breakfast',name:'Breakfast',categories:['Breakfast']})
  if(dishFor.has('Breakfast')&&dishFor.has('Dinner'))presets.push({id:'breakfastDinner',name:'Breakfast + Dinner',categories:['Breakfast','Dinner']})
  if(offered.length>=2&&offered.join()!=='Breakfast,Dinner')presets.push({id:'all',name:'All meals',categories:offered})
  const menuOn=(choice:Choice,day:string)=>choice.plan[day]??choice.plan.daily??{}
  const dailyPrice=(menu:MealCounts,choice:Choice)=>Object.keys(menu).reduce((sum,id)=>{
    const dish=mealById.get(id)
    return sum+(dish?guestMealPrice(dish.price,choice,hotel.meal_policy):0n)
  },0n)
  const nightPrices=dates.map(day=>choices.reduce((sum,choice)=>sum+dailyPrice(menuOn(choice,day),choice),0n))
  const total=nightPrices.reduce((sum,price)=>sum+price,0n)
  const missing=choices.some(choice=>Object.values(choice.plan).some(menu=>Object.keys(menu).some(id=>!mealById.has(id))))
  const groups=new Map<string,{name:string;rooms:number[]}>()
  choices.forEach((choice,i)=>{
    const group=groups.get(choice.type)??{name:hotel.types.find(t=>t.id===choice.type)?.name??'Unavailable room',rooms:[]}
    group.rooms.push(i)
    groups.set(choice.type,group)
  })
  function applyPreset(preset:Preset,selected:Category[]) {
    const ids=selected.flatMap(category=>dishFor.get(category)?.id??[])
    change({decision:'yes',preset},choices.map(choice=>({daily:Object.fromEntries(ids.map(id=>[id,choice.adults+choice.children.length]))})))
  }
  function chooseYes() {
    if(preference.decision==='yes')return
    if(presets[0])applyPreset(presets[0].id,presets[0].categories)
    else if(offered.length){applyPreset('custom',offered);setCustomOpen(true)}
  }
  function toggle(rooms:number[],day:string,category:Category) {
    const enabled=rooms.every(i=>Object.keys(menuOn(choices[i],day)).some(id=>mealById.get(id)?.category===category))
    const plans=choices.map((choice,i)=>{
      if(!rooms.includes(i))return choice.plan
      const menu=Object.fromEntries(Object.entries(menuOn(choice,day)).filter(([id])=>mealById.get(id)?.category!==category))
      if(!enabled)menu[dishFor.get(category)!.id]=choice.adults+choice.children.length
      const plan={...choice.plan,[day]:menu}
      const daily=plan.daily??{}
      if(Object.keys(menu).length===Object.keys(daily).length&&Object.entries(menu).every(([id,n])=>daily[id]===n))delete plan[day]
      return plan
    })
    change({decision:'yes',preset:'custom'},plans)
  }
  function cell(rooms:number[],day:string,label:string) {
    return <td key={day}><div className="meal-toggles">{offered.map(category=>{
      const selected=rooms.filter(i=>Object.keys(menuOn(choices[i],day)).some(id=>mealById.get(id)?.category===category)).length
      return <button type="button" key={category} className={selected?'meal-toggle active':'meal-toggle'}
        aria-label={label+' '+category+' '+labelDate(day)} aria-pressed={selected===rooms.length?true:selected>0?'mixed':false}
        title={category+' · '+dishFor.get(category)!.name} onClick={()=>toggle(rooms,day,category)}>{category[0]}</button>
    })}</div></td>
  }
  return <section id="room-meals" className="compact-meals">
    <div className="meal-heading"><h2>Meals</h2><span className="meal-tooltip" tabIndex={0} aria-label="Meals are charged per guest per night.">i<span role="tooltip">Meals are charged per guest per night.</span></span></div>
    <div className="meal-choice-row">
      <strong>Add meals to your stay?</strong>
      <div className="meal-segment" role="group" aria-label="Add meals to your stay">
        <button type="button" aria-pressed={preference.decision==='yes'} disabled={!offered.length} onClick={chooseYes}>Yes</button>
        <button type="button" aria-pressed={preference.decision==='no'} onClick={()=>change({decision:'no',preset:null},choices.map(()=>({})))}>No</button>
      </div>
    </div>
    {!offered.length&&<p>No meals available at this hotel. Choose No to continue.</p>}
    {preference.decision==='yes'&&<div className="meal-selection">
      {presets.length>0&&<><p>Added price for all rooms and nights.</p><div className="meal-presets" role="group" aria-label="Meal plans">{presets.map(preset=>{
        const nightly=preset.categories.reduce((sum,category)=>sum+guestMealPrice(dishFor.get(category)!.price,hotel.party,hotel.meal_policy),0n)
        return <button type="button" key={preset.id} aria-pressed={preference.preset===preset.id} onClick={()=>applyPreset(preset.id,preset.categories)}>
          <span>{preset.name}</span><strong>+{money(nightly*BigInt(dates.length))}</strong>
        </button>
      })}</div></>}
      {preference.preset==='custom'&&<p className="custom-meal-label"><strong>Custom</strong> · {money(total)}</p>}
      <p className="meal-dish-note">{offered.map(c=>c+': '+dishFor.get(c)!.name).join(' · ')}</p>
      {missing&&<p role="alert">A previously selected meal is unavailable. <button type="button" onClick={()=>change({decision:'yes',preset:'custom'},
        choices.map(choice=>Object.fromEntries(Object.entries(choice.plan).map(([day,menu])=>[day,
          Object.fromEntries(Object.entries(menu).filter(([id])=>mealById.has(id)))]))))}>Remove unavailable meals</button></p>}
      <button className="meal-custom-link" type="button" aria-expanded={customOpen} onClick={()=>setCustomOpen(v=>!v)}>
        Customize by room and night {customOpen?'▴':'▾'}</button>
      {customOpen&&<div className="meal-grid-wrap" role="region" aria-label="Customize meals by room and night" tabIndex={0}>
        <table className="meal-night-grid">
          <thead><tr><th scope="col">Room</th>{dates.map(day=><th scope="col" key={day}>{labelDate(day)}</th>)}</tr></thead>
          <tbody>{[...groups].flatMap(([type,group])=>{
            const name=group.rooms.length+'x '+group.name
            const showIndividuals=expandedGroups.includes(type)
            return [
              <tr key={type}><th scope="row"><span>{name}</span>{group.rooms.length>1&&<button type="button" className="meal-individual-link"
                aria-expanded={showIndividuals} onClick={()=>setExpandedGroups(prev=>showIndividuals?prev.filter(t=>t!==type):[...prev,type])}>
                {showIndividuals?'Hide rooms':'Individual rooms'}</button>}</th>
                {dates.map(day=>cell(group.rooms,day,name))}</tr>,
              ...(showIndividuals?group.rooms.map(i=><tr className="meal-individual-row" key={type+'-'+i}>
                <th scope="row">Room {i+1}</th>{dates.map(day=>cell([i],day,'Room '+(i+1)))}</tr>):[])
            ]
          })}</tbody>
        </table>
      </div>}
      {customOpen&&<div className="meal-night-prices">
        {nightPrices.every(price=>price===nightPrices[0])?<p>{money(nightPrices[0]??0n)} per night</p>:
          <div className="meal-price-days">{dates.map((day,i)=><span key={day}>{labelDate(day)} · {money(nightPrices[i])}</span>)}</div>}
      </div>}
      <div className="meal-total"><span>Total meals</span><strong>{money(total)}</strong></div>
    </div>}
  </section>
}
