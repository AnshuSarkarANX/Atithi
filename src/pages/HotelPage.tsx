import { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { selection, type Choice, type Hotel } from '@/api/selection'
import { rememberHotel } from './HotelSearch'
import { MealPicker, rupees } from './MealPicker'
import { describeMealPlan } from '@/lib/mealPlan'
import { nextDay, propertyToday } from '@/lib/stay'
import { partyAssignmentMessages, scaled, decimal } from '../../supabase/functions/_shared/room-match'
import { HotelGallery } from './HotelGallery'
import { HotelDates } from './HotelDates'
import '../styles/guest.css'
import '../styles/hotel.css'

const money=(value:string)=>rupees.format(Number(value))
const count=(n:number,word:string,plural=word+'s')=>n+' '+(n===1?word:plural)
const date=(day:string)=>new Date(day+'T00:00Z').toLocaleDateString('en-IN',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})
type Draft={type:string;adults:string;ages:string;plan:Choice['plan']}
const editable=(choices:Choice[]):Draft[]=>choices.map(c=>({type:c.type,adults:String(c.adults),ages:c.children.join(', '),plan:c.plan}))
function restore(key:string,hotel:Hotel):Draft[] {
  try {
    const saved=JSON.parse(sessionStorage.getItem(key)??'null')
    if(Array.isArray(saved)&&saved.length===hotel.party.rooms&&saved.every(d=>d&&typeof d.type==='string'&&
      typeof d.adults==='string'&&typeof d.ages==='string'&&d.plan&&typeof d.plan==='object'&&
      Object.values(d.plan).every(m=>m&&typeof m==='object'&&Object.values(m).every(Number.isInteger)))) return saved
  } catch { /* Browser storage is optional. */ }
  return editable(hotel.choices)
}
const ageLabel=(age:number)=>age===0?'Under 1':age<0?'Invalid age':count(age,'year')
const allocation=(choices:Choice[])=>choices.map(({type,adults,children})=>({type,adults,children:[...children].sort((a,b)=>a-b)}))

function AmenityIcon({name}:{name:string}) {
  const value=name.toLowerCase()
  const path=value.includes('wi-fi')||value.includes('wifi')?'M3 9a14 14 0 0 1 18 0M6 12a9 9 0 0 1 12 0M9 15a4 4 0 0 1 6 0M12 19h.01':
    value.includes('parking')?'M7 20V4h6a5 5 0 0 1 0 10H7':
    value.includes('ac')||value.includes('air conditioning')?'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3':
    /restaurant|breakfast|meal/.test(value)?'M4 3v7a3 3 0 0 0 6 0V3M7 3v19M18 3v19M18 3c-4 3-4 10 0 10':
    'm5 12 4 4L19 6'
  return <svg className="amenity-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
}

function StayEditor({hotel,search,refresh,initialDraft,onDatesChange}:{hotel:Hotel;search:string;refresh:()=>void;initialDraft?:Draft[];onDatesChange:(next:string,choices:Choice[])=>void}) {
  const storageKey='atithi-selection:'+search
  const [draft,setDraft]=useState(()=>initialDraft??restore(storageKey,hotel))
  const [review,setReview]=useState(false)
  const [mealRoom,setMealRoom]=useState(0)
  const [datesOpen,setDatesOpen]=useState(false)
  const choices=draft.map(d=>({type:d.type,adults:Number(d.adults),plan:d.plan,
    children:d.ages.trim()?d.ages.split(',').map(v=>/^\d{1,2}$/.test(v.trim())?Number(v):-1):[]}))
  const {arrival,departure,party}=hotel
  const validGroups=choices.every(c=>Number.isInteger(c.adults)&&c.adults>=1&&c.children.every(age=>age>=0&&age<=17))
  const assignmentErrors=validGroups?partyAssignmentMessages(party,choices):['Enter at least one adult in each room and valid child ages.']
  const recommendedMatch=JSON.stringify(allocation(choices))===JSON.stringify(allocation(hotel.choices))
  const unassigned=[...party.children]
  for(const age of choices.flatMap(c=>c.children)){const index=unassigned.indexOf(age);if(index>=0)unassigned.splice(index,1)}
  const meals=hotel.meals.map(m=>({...m,code:m.id,price_per_serving_inr:Number(m.price)}))
  const nights=(Date.parse(departure)-Date.parse(arrival))/86400000
  useEffect(()=>{
    rememberHotel(hotel.slug)
    try {if(draft.length) sessionStorage.setItem(storageKey,JSON.stringify(draft))} catch { /* Keep the in-memory draft. */ }
  },[draft,storageKey,hotel.slug])
  const estimate=useQuery({
    queryKey:['stay-estimate',search,choices],enabled:draft.length>0&&!assignmentErrors.length,
    queryFn:({signal})=>selection(search,signal,choices),gcTime:0,retry:false,refetchOnWindowFocus:true,refetchInterval:300000,
  })
  function update(i:number,fields:Partial<Draft>) {
    setReview(false)
    setDraft(prev=>prev.map((d,j)=>i===j?{...d,...fields}:d))
  }
  const totals=assignmentErrors.length||estimate.isError||estimate.isFetching?undefined:estimate.data
  const grouped=new Map<string,{name:string;count:number;cost:bigint}>()
  choices.forEach((choice,i)=>{
    const entry=grouped.get(choice.type)??{name:hotel.types.find(t=>t.id===choice.type)?.name??'Unavailable',count:0,cost:0n}
    entry.count++
    if(totals)entry.cost+=scaled(totals.lines[i].room)
    grouped.set(choice.type,entry)
  })
  const showMenu=draft[mealRoom]
  const missingMeals=showMenu&&Object.values(showMenu.plan).some(menu=>Object.keys(menu).some(id=>!meals.some(m=>m.id===id)))
  function removeMissing() {
    const plan=Object.fromEntries(Object.entries(showMenu.plan).map(([day,menu])=>[day,
      Object.fromEntries(Object.entries(menu).filter(([id])=>meals.some(m=>m.id===id)))]))
    update(mealRoom,{plan})
  }
  return <>
    <div className="hotel-heading-block"><div><p>{hotel.kind} · {hotel.address}</p><h1>{hotel.name}</h1></div>
      <a className="hotel-action" href="#room-options">Compare rooms</a></div>
    <HotelGallery hotel={hotel}/>
    <div className="hotel-info-sections">
      <section><h2>Description</h2>
        <p>{hotel.description||'No description provided.'}</p>
        <p>{hotel.confirmation==='instant'?'Instant confirmation':'Hotel approval required'}</p>
        <p>{hotel.deadline&&Date.parse(hotel.deadline)>Date.now()?'Free cancellation before '+new Date(hotel.deadline).toLocaleString('en-IN',{
          timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':hotel.cancellation==='non-refundable'?'Non-refundable':'Free cancellation window closed'}</p>
      </section>
      <section><h2>Amenities</h2>
        {hotel.facilities.length?<ul className="amenity-grid">{hotel.facilities.map(facility=><li key={facility}><AmenityIcon name={facility}/>{facility}</li>)}</ul>:<p>No amenities listed.</p>}
      </section>
      <section><h2>Check-in / Check-out timings</h2><div className="hotel-timings"><p>Check-in <strong>{hotel.checkin} IST</strong></p><p>Check-out <strong>{hotel.checkout} IST</strong></p></div></section>
      <section><h2>Location</h2><p>{hotel.address}</p><div className="hotel-links">
          <a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(hotel.name+', '+hotel.address+', India')} target="_blank" rel="noopener noreferrer">Directions</a>
          {hotel.phone&&<a href={'tel:+91'+hotel.phone}>+91 {hotel.phone}</a>}
          <Link to={'/ask?hotel='+encodeURIComponent(hotel.slug)}>Ask the hotel</Link>
        </div></section>
    </div>
    <div className="stay-layout">
      <div>
        <section id="room-options">
          <div className="hotel-section-heading"><h2>Available Rooms</h2>
            <button type="button" className="hotel-secondary" onClick={()=>setDatesOpen(true)}>Change dates</button></div>
          {hotel.types.map(t=><article className="compare-room" key={t.id}>
            {t.photos[0]&&<img src={t.photos[0]} alt={t.name} loading="lazy"/>}
            <div><h3>{t.name}</h3><p>Up to {count(t.capacity,'guest')}{t.beds?' · '+t.beds:''}</p>
              <p>{t.available} available · {t.advance}% advance</p></div>
            <div><strong>{money(t.rate)}</strong><p>Per room for this stay</p></div>
          </article>)}
        </section>
        {!draft.length?<p role="status">No exact match remains. Return to results to adjust dates, room count or split.</p>:<>
        <section id="room-split"><h2>Guests by Room</h2><p>Assign every guest to a room.</p>
          <p>{count(party.adults,'adult')} · {count(party.children.length,'child','children')}{party.children.length?' ('+party.children.map(ageLabel).join(', ')+')':''} · {count(party.rooms,'room')}</p>
          {draft.map((d,i)=>{
            const type=hotel.types.find(t=>t.id===d.type)
            const excess=type?Math.max(0,choices[i].adults+choices[i].children.length-type.capacity):0
            return <fieldset key={i}><legend>Room {i+1} · {type?.name??'Unavailable'}</legend>
              <div className="room-assignment">
                <label>Room type<select value={d.type} onChange={e=>update(i,{type:e.target.value})}>
                  {!type&&<option value={d.type}>Unavailable · Choose another</option>}
                  {hotel.types.map(t=><option key={t.id} value={t.id}>{t.name} · Sleeps {t.capacity}</option>)}
                </select></label>
                <label>Adults<input type="number" min={1} required value={d.adults} onChange={e=>update(i,{adults:e.target.value})}/></label>
                <div className="assigned-children"><span>Children</span>
                  {choices[i].children.length>0?<ul>{choices[i].children.map((age,child)=><li key={child}>
                    {ageLabel(age)} <button type="button" aria-label={'Remove child '+ageLabel(age)+' from room '+(i+1)}
                      onClick={()=>update(i,{ages:choices[i].children.filter((_,index)=>index!==child).join(', ')})}>×</button></li>)}</ul>:<p>No children assigned</p>}
                  <select aria-label={'Assign child to room '+(i+1)} value="" disabled={!unassigned.length}
                    onChange={e=>{if(e.target.value!=='')update(i,{ages:[...choices[i].children,Number(e.target.value)].join(', ')})}}>
                    <option value="">{unassigned.length?'Assign child':'All children assigned'}</option>
                    {[...new Set(unassigned)].map(age=><option key={age} value={age}>{ageLabel(age)}</option>)}
                  </select>
                </div>
              </div>
              {excess>0&&<p role="alert">Move {count(excess,'guest')} out of Room {i+1}. It fits up to {count(type!.capacity,'guest')}.</p>}
            </fieldset>
          })}
          {assignmentErrors.map(message=><p key={message} role="alert">{message}</p>)}
          {hotel.choices.length>0&&!recommendedMatch&&<button className="hotel-secondary" onClick={()=>{
            setReview(false)
            setDraft(editable(hotel.choices).map((d,i)=>({...d,plan:draft[i]?.plan??{}})))
          }}>Restore recommended rooms</button>}
        </section>
        <section id="room-meals"><div className="meal-heading"><h2>Meals by Room</h2><span className="meal-tooltip" tabIndex={0} aria-label="Choose a meal plan for each room and each night.">i<span role="tooltip">Choose a meal plan for each room and each night.</span></span></div>
          <p>Optional. Checkout day excluded.</p>
          {missingMeals&&<p role="alert">Some dishes are unavailable. <button onClick={removeMissing}>Remove unavailable dishes</button></p>}
          {meals.length?<MealPicker key={mealRoom} roomControl={<label className="meal-room">Room<select value={mealRoom} onChange={e=>setMealRoom(Number(e.target.value))}>
            {draft.map((d,i)=><option key={i} value={i}>Room {i+1} · {hotel.types.find(t=>t.id===d.type)?.name??'Unavailable'}</option>)}
          </select></label>} meals={meals} stay={{check_in:arrival,check_out:departure,guests:draft[mealRoom].adults}}
            plan={showMenu.plan} onChange={plan=>update(mealRoom,{plan})}/>:<p>No dishes available for this hotel.</p>}
        </section></>}
      </div>
      <aside id="stay-summary" aria-label="Selection summary">
        <h2>Your stay</h2>
        <p>{date(arrival)} – {date(departure)} · {nights} {nights===1?'night':'nights'}</p>
        <p>{count(party.adults,'adult')} · {count(party.children.length,'child','children')} · {count(party.rooms,'room')}</p>
        {[...grouped].map(([type,group])=><div className="stay-line" key={type}><span>{group.count}x {group.name}</span>{totals&&<strong>{money(decimal(group.cost))}</strong>}</div>)}
        {estimate.isFetching&&<p role="status">Checking rooms and prices…</p>}
        {assignmentErrors.map(message=><p key={message} role="alert">{message}</p>)}
        {!assignmentErrors.length&&estimate.isError&&<p role="alert">{estimate.error.message}</p>}
        {totals&&<>
          <div className="stay-line"><span>Meals</span><strong>{money(totals.meals)}</strong></div>
          <div className="stay-line stay-sum"><span>Total with tax</span><strong>{money(totals.total)}</strong></div>
          <div className="stay-line"><span>Advance</span><strong>{money(totals.advance)}</strong></div>
          <div className="stay-line"><span>Balance</span><strong>{money(totals.balance)}</strong></div>
          {!review&&<button className="hotel-action" onClick={()=>void estimate.refetch().then(r=>{if(r.isSuccess)setReview(true)})}>Review selection</button>}
          {review&&<div className="selection-review" role="status"><h3>Selection checked</h3>
            {totals.lines.map((line,i)=><div key={i}>
              <strong>Room {i+1} · {money(line.total)}</strong>
              <p>{count(Number(draft[i].adults),'adult')}{draft[i].ages?' · Child ages '+draft[i].ages:''}</p>
              {describeMealPlan(draft[i].plan,meals).map(s=><p key={s}>{s}</p>)}
              <p>Advance {money(line.advance)}</p>
            </div>)}
            <p>Rooms are not held. Prices and availability may change.</p>
            <Link className="hotel-action" to={'/checkout?'+search} state={{choices}}
              onClick={()=>{try {sessionStorage.setItem('atithi-checkout:'+search,JSON.stringify(choices))} catch { /* Router state survives local navigation. */ }}}>Continue to guest details</Link>
            <a href="#room-split" onClick={()=>setReview(false)}>Edit selection</a>
          </div>}
        </>}
        <button className="hotel-secondary" onClick={()=>{setReview(false);refresh();if(draft.length&&!assignmentErrors.length)void estimate.refetch()}}>Refresh availability</button>
      </aside>
    </div>
    {datesOpen&&<HotelDates search={search} arrival={arrival} departure={departure} choices={choices} close={()=>setDatesOpen(false)} confirm={(next,rooms)=>{
      setDatesOpen(false);setReview(false)
      if(next===search)setDraft(editable(rooms))
      onDatesChange(next,rooms)
    }}/>}
    {!!draft.length&&<a className="mobile-estimate" href="#stay-summary">{totals?'Total '+money(totals.total):'Check selection'} · View summary</a>}
  </>
}

export default function HotelPage() {
  const {slug=''}=useParams()
  const [params,setParams]=useSearchParams()
  const location=useLocation()
  const resultsSearch=params.get('return_search')??(typeof location.state?.resultsSearch==='string'?location.state.resultsSearch:
    new URLSearchParams([...params].filter(([key])=>key!=='room_types')).toString())
  const query=new URLSearchParams(params)
  query.delete('return_search')
  if(!query.has('q')) query.set('q',slug)
  if(!query.has('check_in')&&!query.has('check_out')) {
    const today=propertyToday()
    query.set('check_in',today)
    query.set('check_out',nextDay(today))
  }
  if(!query.has('adults')) query.set('adults','2')
  if(!query.has('rooms')) query.set('rooms','1')
  query.set('listing',slug)
  const search=query.toString()
  const data=useQuery({queryKey:['hotel-selection',search],queryFn:({signal})=>selection(search,signal),retry:false,
    refetchInterval:300000,gcTime:0})
  const hotel=data.data
  function changeDates(next:string,choices:Choice[]) {
    const nextParams=new URLSearchParams(next)
    nextParams.delete('listing')
    if(resultsSearch)nextParams.set('return_search',resultsSearch)
    const draft=editable(choices)
    try {sessionStorage.setItem('atithi-selection:'+next,JSON.stringify(draft))} catch { /* Router state preserves the draft. */ }
    setParams(nextParams,{state:{dateDraft:{search:next,draft}}})
  }
  return <div className="guest-site hotel-page">
    <header className="guest-nav"><Link className="guest-brand" to="/">Atithi</Link>
      <Link to="/account">My account</Link></header>
    <main className="guest-main">
      <Link className="hotel-back" to={params.has('q')?'/search?'+resultsSearch:'/'}>{params.has('q')?'Back to results':'Back to search'}</Link>
      {data.isPending&&<p role="status">Checking availability…</p>}
      {data.isError&&<p role="alert">{data.error.message} <button onClick={()=>void data.refetch()}>Retry</button></p>}
      {hotel?.status==='paused'&&<p role="status">Online bookings are temporarily paused for this hotel.</p>}
      {hotel?.status==='unavailable'&&<p role="status">Hotel unavailable. Try another property.</p>}
      {hotel?.status==='published'&&<StayEditor key={search+':'+Boolean(hotel.choices.length)} search={search} hotel={hotel} refresh={()=>void data.refetch()} initialDraft={location.state?.dateDraft?.search===search?location.state.dateDraft.draft:undefined} onDatesChange={changeDates}/>}
    </main>
  </div>
}
