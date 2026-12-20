import type { Choice, Hotel } from '@/api/selection'
import { priceGroup, type Group } from '../../supabase/functions/_shared/room-match'
import { GuestStepper } from './GuestStepper'

const ageLabel=(age:number)=>age===0?'Under 1':age===1?'1 year':age<0?'Invalid age':age+' years'
type RoomType=Hotel['types'][number]
function fits(type:RoomType|undefined,group:Group) {
  return !!type&&priceGroup({unit:'',type:type.id,name:type.name,capacity:type.capacity,
    total:type.rate,advance:type.advance,policy:type.policy},group)!==null
}

export function HotelGuests({hotel,choices,update,restore,recommendedMatch,assignmentErrors}:{
  hotel:Hotel;choices:Choice[];update:(index:number,fields:Partial<Choice>)=>void
  restore:()=>void;recommendedMatch:boolean;assignmentErrors:string[]
}) {
  if(hotel.party.rooms===1)return null
  const unassigned=[...hotel.party.children]
  for(const age of choices.flatMap(choice=>choice.children)){
    const index=unassigned.indexOf(age)
    if(index>=0)unassigned.splice(index,1)
  }
  const remainingAdults=hotel.party.adults-choices.reduce((sum,choice)=>sum+choice.adults,0)
  const missingAdults=Math.max(0,remainingAdults)
  const missingChildren=unassigned.length
  const remaining=missingAdults+missingChildren
  const overCapacity=choices.some(choice=>!fits(hotel.types.find(type=>type.id===choice.type),choice))
  const status=remaining?'You still need to fit '+remaining+' more ('+missingAdults+' adult'+(missingAdults===1?'':'s')+', '+missingChildren+' child'+(missingChildren===1?'':'ren')+')':
    assignmentErrors.length?assignmentErrors.join(' '):overCapacity?'Move guests to rooms that fit.':'All guests assigned'
  const assigned=!assignmentErrors.length&&!overCapacity
  return <section id="room-split" className="compact-guests">
    <div className="hotel-section-heading"><h2>Guests by Room</h2>
      {hotel.choices.length>0&&!recommendedMatch&&<button type="button" className="hotel-secondary" onClick={restore}>Restore recommended rooms</button>}
    </div>
    <div className={'assignment-status'+(assigned?' assigned':'')} role="status">{status}</div>
    {choices.map((choice,i)=>{
      const type=hotel.types.find(t=>t.id===choice.type)
      const totalCapacity=Math.min(type?.capacity??0,type?.policy?.max_total??Infinity)
      const adultChildren=type?.policy?choice.children.filter(age=>age>=type.policy!.adult_from).length:0
      const adultLimit=Math.min(totalCapacity-choice.children.length,(type?.policy?.max_adults??Infinity)-adultChildren)
      const maxAdults=Math.max(1,Math.min(adultLimit,choice.adults+remainingAdults))
      const eligible=unassigned.filter(age=>fits(type,{adults:choice.adults,children:[...choice.children,age]}))
      return <div className="guest-room-row" key={i}>
        <label className="guest-room-type">Room {i+1}<select aria-label={'Room '+(i+1)+' type'} value={choice.type} onChange={e=>update(i,{type:e.target.value})}>
          {!type&&<option value={choice.type}>Unavailable</option>}
          {hotel.types.map(t=><option key={t.id} value={t.id}>{t.name} · {t.capacity} guests</option>)}
        </select></label>
        <GuestStepper label="Adults" accessibleLabel={'Room '+(i+1)+' adults'} value={choice.adults} min={1} max={maxAdults}
          change={delta=>update(i,{adults:delta<0?Math.max(1,choice.adults-1):Math.min(maxAdults,choice.adults+1)})}/>
        <GuestStepper label="Children" accessibleLabel={'Room '+(i+1)+' children'} value={choice.children.length} min={0}
          max={choice.children.length+(eligible.length>0?1:0)} change={delta=>{
            if(delta<0)update(i,{children:choice.children.slice(0,-1)})
            else if(eligible.length)update(i,{children:[...choice.children,eligible[0]]})
          }}/>
        {choice.children.length>0&&<ul className="guest-age-chips" aria-label={'Child ages in room '+(i+1)}>{choice.children.map((age,j)=><li key={j}>
          {ageLabel(age)} <button type="button" aria-label={'Remove child '+ageLabel(age)+' from room '+(i+1)}
            onClick={()=>update(i,{children:choice.children.filter((_,n)=>n!==j)})}>×</button>
        </li>)}</ul>}
        {!fits(type,choice)&&<p className="guest-room-error" role="alert">Room {i+1} cannot fit this guest assignment. Adjust guests or choose another type.</p>}
      </div>
    })}
  </section>
}
