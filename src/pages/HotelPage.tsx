import { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { selection, type Choice, type Hotel } from '@/api/selection'
import { rememberHotel } from './HotelSearch'
import { rupees } from './MealPicker'
import { HotelGuests } from './HotelGuests'
import { HotelMeals, emptyMealPreference, normalizeMeals, selectedMeals, type MealPreference } from './HotelMeals'
import { describeMealPlan } from '@/lib/mealPlan'
import { nextDay, propertyToday } from '@/lib/stay'
import { partyAssignmentMessages, scaled, decimal } from '../../supabase/functions/_shared/room-match'
import { HotelGallery } from './HotelGallery'
import { HotelDates } from './HotelDates'
import { RoleNavLinks } from './RoleNavLinks'
import { useMobileMenu } from '@/lib/useMobileMenu'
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
      typeof d.adults==='string'&&/^[1-9]\d*$/.test(d.adults)&&Number.isSafeInteger(Number(d.adults))&&Number(d.adults)<=hotel.party.adults&&
      typeof d.ages==='string'&&(!d.ages.trim()||d.ages.split(',').every((age:string)=>/^\d{1,2}$/.test(age.trim())&&Number(age)<=17))&&d.plan&&typeof d.plan==='object'&&
      Object.values(d.plan).every(m=>m&&typeof m==='object'&&Object.values(m).every(Number.isInteger)))) return saved
  } catch { /* Browser storage is optional. */ }
  return editable(hotel.choices)
}
function readPreference(key:string):MealPreference {
  try {
    const value=JSON.parse(sessionStorage.getItem(key+':meal-choice')??'null')
    if(value&&['yes','no',null].includes(value.decision)&&['breakfast','breakfastDinner','all','custom',null].includes(value.preset))return value
  }catch { /* Storage is optional. */ }
  return emptyMealPreference
}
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

function StayEditor({hotel,search,refresh,initialDraft,initialPreference,onDatesChange}:{hotel:Hotel;search:string;refresh:()=>void;initialDraft?:Draft[];initialPreference?:MealPreference;onDatesChange:(next:string,choices:Choice[],preference:MealPreference)=>void}) {
  const storageKey='atithi-selection:'+search
  const [draft,setDraft]=useState(()=>initialDraft??restore(storageKey,hotel))
  const [reviewVersion,setReviewVersion]=useState<string|null>(null)
  const [preference,setPreference]=useState(()=>initialPreference??readPreference(storageKey))
  const [datesOpen,setDatesOpen]=useState(false)
  const {arrival,departure,party}=hotel
  const choices=draft.map(d=>{
    const adults=party.rooms===1?party.adults:Number(d.adults)
    const children=party.rooms===1?party.children:d.ages.trim()?d.ages.split(',').map(v=>/^\d{1,2}$/.test(v.trim())?Number(v):-1):[]
    return {type:d.type,adults,children,plan:preference.decision==='yes'?normalizeMeals(d.plan,adults+children.length):{}}
  })
  const selectionVersion=JSON.stringify(choices)
  const review=reviewVersion===selectionVersion
  const validGroups=choices.every(c=>Number.isInteger(c.adults)&&c.adults>=1&&c.children.every(age=>age>=0&&age<=17))
  const assignmentErrors=validGroups?partyAssignmentMessages(party,choices):['Enter at least one adult in each room and valid child ages.']
  const recommendedMatch=JSON.stringify(allocation(choices))===JSON.stringify(allocation(hotel.choices))
  const mealReady=preference.decision==='no'||(preference.decision==='yes'&&selectedMeals(choices))
  const meals=hotel.meals.map(m=>({...m,code:m.id,price_per_serving_inr:Number(m.price)}))
  const nights=(Date.parse(departure)-Date.parse(arrival))/86400000
  useEffect(()=>{
    rememberHotel(hotel.slug)
    try {
      if(draft.length)sessionStorage.setItem(storageKey,JSON.stringify(draft))
      sessionStorage.setItem(storageKey+':meal-choice',JSON.stringify(preference))
    } catch { /* Keep the in-memory draft. */ }
  },[draft,preference,storageKey,hotel.slug])
  const estimate=useQuery({
    queryKey:['stay-estimate',search,choices],enabled:draft.length>0&&!assignmentErrors.length,
    queryFn:({signal})=>selection(search,signal,choices),gcTime:0,retry:false,refetchOnWindowFocus:true,refetchInterval:300000,
  })
  function update(i:number,fields:Partial<Choice>) {
    setReviewVersion(null)
    setDraft(prev=>prev.map((d,j)=>i===j?{...d,
      ...(fields.type!==undefined?{type:fields.type}:{}),
      ...(fields.adults!==undefined?{adults:String(fields.adults)}:{}),
      ...(fields.children!==undefined?{ages:fields.children.join(', ')}:{})
    }:d))
  }
  function changeMeals(next:MealPreference,plans:Choice['plan'][]) {
    setReviewVersion(null)
    setPreference(next)
    setDraft(prev=>prev.map((d,i)=>({...d,plan:plans[i]??{}})))
  }
  const totals=assignmentErrors.length||estimate.isError||estimate.isFetching?undefined:estimate.data
  const grouped=new Map<string,{name:string;count:number;cost:bigint}>()
  choices.forEach((choice,i)=>{
    const entry=grouped.get(choice.type)??{name:hotel.types.find(t=>t.id===choice.type)?.name??'Unavailable',count:0,cost:0n}
    entry.count++
    if(totals)entry.cost+=scaled(totals.lines[i].room)
    grouped.set(choice.type,entry)
  })
  const ready=!!totals&&mealReady&&!assignmentErrors.length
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
            <div><strong>{money(t.rate)}</strong><p>Per room for this stay</p>{party.rooms===1&&draft.length>0&&<button type="button" className="hotel-secondary" disabled={choices[0].type===t.id||t.capacity<party.adults+party.children.length} onClick={()=>update(0,{type:t.id})}>{choices[0].type===t.id?'Selected':'Select room'}</button>}</div>
          </article>)}
        </section>
        {!draft.length?<p role="status">No exact match remains. Return to results to adjust dates, room count or split.</p>:<>
        <HotelGuests hotel={hotel} choices={choices} update={update} recommendedMatch={recommendedMatch} assignmentErrors={assignmentErrors}
          restore={()=>{setReviewVersion(null);setDraft(editable(hotel.choices).map((d,i)=>({...d,plan:draft[i]?.plan??{}})))}}/>
        <HotelMeals hotel={hotel} choices={choices} preference={preference} change={changeMeals}/>
        </>}
      </div>
      <aside id="stay-summary" aria-label="Selection summary">
        <h2>Your stay</h2>
        <p>{date(arrival)} – {date(departure)} · {nights} {nights===1?'night':'nights'}</p>
        <p>{count(party.adults,'adult')} · {count(party.children.length,'child','children')} · {count(party.rooms,'room')}</p>
        {[...grouped].map(([type,group])=><div className="stay-line" key={type}><span>{group.count}x {group.name}</span>{totals&&<strong>{money(decimal(group.cost))}</strong>}</div>)}
        {estimate.isFetching&&<p role="status">Checking rooms and prices…</p>}
        {!!assignmentErrors.length&&party.rooms>1&&<p role="alert"><a href="#room-split">Complete guest assignments to continue.</a></p>}
        {!assignmentErrors.length&&estimate.isError&&<p role="alert">{estimate.error.message}</p>}
        {totals&&<>
          {preference.decision==='yes'&&<div className="stay-line"><span>Meals</span><strong>{money(totals.meals)}</strong></div>}
          <div className="stay-line stay-sum"><span>Total with tax</span><strong>{money(totals.total)}</strong></div>
          <div className="stay-line"><span>Advance</span><strong>{money(totals.advance)}</strong></div>
          <div className="stay-line"><span>Balance</span><strong>{money(totals.balance)}</strong></div>
        </>}
        {!review&&<button className="hotel-action" disabled={!ready} onClick={()=>void estimate.refetch().then(r=>{if(r.isSuccess)setReviewVersion(selectionVersion)})}>Review selection</button>}
        {draft.length>0&&!mealReady&&<p role="status">{preference.decision===null?'Choose Yes or No for meals before continuing.':'Select at least one meal or choose No.'}</p>}
          {review&&ready&&totals&&<div className="selection-review" role="status"><h3>Selection checked</h3>
            {totals.lines.map((line,i)=><div key={i}>
              <strong>Room {i+1} · {money(line.total)}</strong>
              <p>{count(choices[i].adults,'adult')}{choices[i].children.length?' · Child ages '+choices[i].children.join(', '):''}</p>
              {describeMealPlan(choices[i].plan,meals).map(s=><p key={s}>{s}</p>)}
              <p>Advance {money(line.advance)}</p>
            </div>)}
            <p>Rooms are not held. Prices and availability may change.</p>
            <Link className="hotel-action" to={'/checkout?'+search} state={{choices}}
              onClick={()=>{try {sessionStorage.setItem('atithi-checkout:'+search,JSON.stringify(choices))} catch { /* Router state survives local navigation. */ }}}>Continue to guest details</Link>
            <a href={party.rooms===1?"#room-options":"#room-split"} onClick={()=>setReviewVersion(null)}>Edit selection</a>
          </div>}
        <button className="hotel-secondary" onClick={()=>{setReviewVersion(null);refresh();if(draft.length&&!assignmentErrors.length)void estimate.refetch()}}>Refresh availability</button>
      </aside>
    </div>
    {datesOpen&&<HotelDates search={search} arrival={arrival} departure={departure} choices={choices} close={()=>setDatesOpen(false)} confirm={(next,rooms)=>{
      setDatesOpen(false);setReviewVersion(null)
      const nextPreference=preference.decision==='yes'&&!selectedMeals(rooms)?emptyMealPreference:preference
      if(next===search){setDraft(editable(rooms));setPreference(nextPreference)}
      onDatesChange(next,rooms,nextPreference)
    }}/>}
    {!!draft.length&&<a className="mobile-estimate" href="#stay-summary">{totals?'Total '+money(totals.total):'Check selection'} · View summary</a>}
  </>
}

export default function HotelPage() {
  const {headerRef,menuOpen,setMenuOpen}=useMobileMenu()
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
  const hotelName=hotel?.status==='published'?hotel.name:undefined
  useEffect(()=>{
    const previousTitle=document.title
    return ()=>{document.title=previousTitle}
  },[slug])
  useEffect(()=>{
    if(hotelName)document.title=hotelName
  },[hotelName,slug])
  function changeDates(next:string,choices:Choice[],preference:MealPreference) {
    const nextParams=new URLSearchParams(next)
    nextParams.delete('listing')
    if(resultsSearch)nextParams.set('return_search',resultsSearch)
    const draft=editable(choices)
    try {sessionStorage.setItem('atithi-selection:'+next,JSON.stringify(draft));sessionStorage.setItem('atithi-selection:'+next+':meal-choice',JSON.stringify(preference))} catch { /* Router state preserves the draft. */ }
    setParams(nextParams,{state:{dateDraft:{search:next,draft,preference}}})
  }
  return <div className="guest-site hotel-page">
    <header className="guest-nav" ref={headerRef}><Link className="guest-brand" to="/">Atithi</Link>
      <button className="mobile-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="hotel-navigation" onClick={()=>setMenuOpen(!menuOpen)}><span className="menu-icon" aria-hidden="true"/><span className="menu-toggle-label">Menu</span></button>
      <nav id="hotel-navigation" className={menuOpen?'navigation-open':''} aria-label="Guest navigation" onClick={()=>setMenuOpen(false)}><RoleNavLinks/></nav></header>
    <main className="guest-main">
      <Link className="hotel-back" to={params.has('q')?'/search?'+resultsSearch:'/'}>{params.has('q')?'Back to results':'Back to search'}</Link>
      {data.isPending&&<p role="status">Checking availability…</p>}
      {data.isError&&<p role="alert">{data.error.message} <button onClick={()=>void data.refetch()}>Retry</button></p>}
      {hotel?.status==='paused'&&<p role="status">Online bookings are temporarily paused for this hotel.</p>}
      {hotel?.status==='unavailable'&&<p role="status">Hotel unavailable. Try another property.</p>}
      {hotel?.status==='published'&&<StayEditor key={search+':'+Boolean(hotel.choices.length)} search={search} hotel={hotel} refresh={()=>void data.refetch()} initialDraft={location.state?.dateDraft?.search===search?location.state.dateDraft.draft:undefined} initialPreference={location.state?.dateDraft?.search===search?location.state.dateDraft.preference:undefined} onDatesChange={changeDates}/>}
    </main>
  </div>
}
