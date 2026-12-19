import { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { selection, type Choice, type Hotel } from '@/api/selection'
import { rememberHotel } from './HotelSearch'
import { MealPicker, rupees } from './MealPicker'
import { describeMealPlan } from '@/lib/mealPlan'
import { nextDay, propertyToday } from '@/lib/stay'
import './guest.css'
import './hotel.css'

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
function Gallery({hotel}:{hotel:Hotel}) {
  const [index,setIndex]=useState(0)
  const photos=[...(hotel.cover?[{src:hotel.cover,label:hotel.name}]:[]),
    ...hotel.types.flatMap(t=>t.photos.map(src=>({src,label:t.name})))]
  const current=photos[index]??photos[0]
  if(!current) return null
  return <figure className="hotel-gallery">
    <img src={current.src} alt={current.label}/>
    {photos.length>1&&<figcaption><button onClick={()=>setIndex((index+photos.length-1)%photos.length)}>Previous</button>
      <span aria-live="polite">{current.label} · {index+1} / {photos.length}</span>
      <button onClick={()=>setIndex((index+1)%photos.length)}>Next</button></figcaption>}
  </figure>
}

function StayEditor({hotel,search,refresh}:{hotel:Hotel;search:string;refresh:()=>void}) {
  const storageKey='atithi-selection:'+search
  const [draft,setDraft]=useState(()=>restore(storageKey,hotel))
  const [review,setReview]=useState(false)
  const [mealRoom,setMealRoom]=useState(0)
  const choices=draft.map(d=>({type:d.type,adults:Number(d.adults),plan:d.plan,
    children:d.ages.trim()?d.ages.split(',').map(v=>/^\d{1,2}$/.test(v.trim())?Number(v):-1):[]}))
  const {arrival,departure,party}=hotel
  const meals=hotel.meals.map(m=>({...m,code:m.id,price_per_serving_inr:Number(m.price)}))
  const nights=(Date.parse(departure)-Date.parse(arrival))/86400000
  useEffect(()=>{
    rememberHotel(hotel.slug)
    try {if(draft.length) sessionStorage.setItem(storageKey,JSON.stringify(draft))} catch { /* Keep the in-memory draft. */ }
  },[draft,storageKey,hotel.slug])
  const estimate=useQuery({
    queryKey:['stay-estimate',search,choices],enabled:draft.length>0,
    queryFn:({signal})=>selection(search,signal,choices),gcTime:0,retry:false,refetchOnWindowFocus:true,refetchInterval:300000,
  })
  function update(i:number,fields:Partial<Draft>) {
    setReview(false)
    setDraft(prev=>prev.map((d,j)=>i===j?{...d,...fields}:d))
  }
  const totals=estimate.isError||estimate.isFetching?undefined:estimate.data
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
    <div className="hotel-intro">
      <Gallery hotel={hotel}/>
      <div><h2>About this stay</h2>
        {hotel.description&&<p>{hotel.description}</p>}
        {!!hotel.facilities.length&&<p>{hotel.facilities.join(' · ')}</p>}
        <p>Check-in {hotel.checkin} · Checkout {hotel.checkout} IST</p>
        <p>{hotel.confirmation==='instant'?'Instant confirmation':'Hotel approval required'}</p>
        <p>{hotel.deadline&&Date.parse(hotel.deadline)>Date.now()?'Free cancellation before '+new Date(hotel.deadline).toLocaleString('en-IN',{
          timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':hotel.cancellation==='non-refundable'?'Non-refundable':'Free cancellation window closed'}</p>
        <div className="hotel-links">
          <Link to={'/ask?hotel='+encodeURIComponent(hotel.slug)}>Ask the hotel</Link>
          <a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(hotel.name+', '+hotel.address+', India')} target="_blank" rel="noreferrer">Directions</a>
          {hotel.phone&&<a href={'tel:+91'+hotel.phone}>+91 {hotel.phone}</a>}
        </div>
      </div>
    </div>
    <div className="stay-layout">
      <div>
        <section id="room-options">
          <h2>Compare rooms</h2>
          <p>{date(arrival)} – {date(departure)} · {nights} {nights===1?'night':'nights'} · Tax included</p>
          {hotel.types.map(t=><article className="compare-room" key={t.id}>
            {t.photos[0]&&<img src={t.photos[0]} alt={t.name} loading="lazy"/>}
            <div><h3>{t.name}</h3><p>Up to {count(t.capacity,'guest')}{t.beds?' · '+t.beds:''}</p>
              <p>{t.available} available · {t.advance}% advance</p></div>
            <div><strong>{money(t.rate)}</strong><p>Per room for this stay</p></div>
          </article>)}
        </section>
        {!draft.length?<p role="status">No exact match remains. Return to results to adjust dates, room count or split.</p>:<>
        <section id="room-split"><h2>Guests by room</h2>
          <p>{count(party.adults,'adult')} · {count(party.children.length,'child','children')}{party.children.length?' (ages '+party.children.join(', ')+')':''} · {count(party.rooms,'room')}</p>
          {draft.map((d,i)=>{
            const type=hotel.types.find(t=>t.id===d.type)
            const over=type&&choices[i].adults+choices[i].children.length>type.capacity
            return <fieldset key={i}><legend>Room {i+1}</legend>
              <div className="room-assignment">
                <label>Room type<select value={d.type} onChange={e=>update(i,{type:e.target.value})}>
                  {!type&&<option value={d.type}>Unavailable · Choose another</option>}
                  {hotel.types.map(t=><option key={t.id} value={t.id}>{t.name} · Sleeps {t.capacity}</option>)}
                </select></label>
                <label>Adults<input type="number" min={1} required value={d.adults} onChange={e=>update(i,{adults:e.target.value})}/></label>
                <label>Child ages<input placeholder="e.g. 4, 10" value={d.ages} onChange={e=>update(i,{ages:e.target.value})}/></label>
              </div>
              {over&&<p role="alert">Room {i+1} fits up to {count(type.capacity,'guest')}.</p>}
            </fieldset>
          })}
          {hotel.choices.length>0&&<button className="hotel-secondary" onClick={()=>{
            setReview(false)
            setDraft(editable(hotel.choices).map((d,i)=>({...d,plan:draft[i].plan})))
          }}>Restore recommended rooms</button>}
        </section>
        <section id="room-meals"><h2>Meals by room</h2>
          <p>Optional. Choose meals for each night, excluding checkout day.</p>
          <label className="meal-room">Meal room<select value={mealRoom} onChange={e=>setMealRoom(Number(e.target.value))}>
            {draft.map((d,i)=><option key={i} value={i}>Room {i+1} · {hotel.types.find(t=>t.id===d.type)?.name??'Unavailable'}</option>)}
          </select></label>
          {missingMeals&&<p role="alert">Some dishes are unavailable. <button onClick={removeMissing}>Remove unavailable dishes</button></p>}
          {meals.length?<MealPicker key={mealRoom} meals={meals} stay={{check_in:arrival,check_out:departure,guests:draft[mealRoom].adults}}
            plan={showMenu.plan} onChange={plan=>update(mealRoom,{plan})}/>:<p>No dishes available for this hotel.</p>}
        </section></>}
      </div>
      <aside id="stay-summary" aria-label="Selection summary">
        <h2>Your stay</h2>
        <p>{date(arrival)} – {date(departure)}</p>
        {estimate.isFetching&&<p role="status">Checking rooms and prices…</p>}
        {estimate.isError&&<p role="alert">{estimate.error.message}</p>}
        {totals&&<>
          {totals.lines.map((line,i)=><div className="stay-line" key={i}><span>Room {i+1} · {line.name}</span><strong>{money(line.room)}</strong></div>)}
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
        <button className="hotel-secondary" onClick={()=>{setReview(false);refresh();if(draft.length)void estimate.refetch()}}>Refresh availability</button>
      </aside>
    </div>
    {!!draft.length&&<a className="mobile-estimate" href="#stay-summary">{totals?'Total '+money(totals.total):'Check selection'} · View summary</a>}
  </>
}

export default function HotelPage() {
  const {slug=''}=useParams()
  const [params]=useSearchParams()
  const location=useLocation()
  const resultsSearch=typeof location.state?.resultsSearch==='string'?location.state.resultsSearch:
    new URLSearchParams([...params].filter(([key])=>key!=='room_types')).toString()
  const query=new URLSearchParams(params)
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
  return <div className="guest-site hotel-page">
    <header className="guest-nav"><Link className="guest-brand" to="/">Atithi</Link>
      <Link to="/account">My account</Link></header>
    <main className="guest-main">
      <Link className="hotel-back" to={params.has('q')?'/search?'+resultsSearch:'/'}>{params.has('q')?'Back to results':'Back to search'}</Link>
      {data.isPending&&<p role="status">Checking availability…</p>}
      {data.isError&&<p role="alert">{data.error.message} <button onClick={()=>void data.refetch()}>Retry</button></p>}
      {hotel?.status==='paused'&&<p role="status">Online bookings are temporarily paused for this hotel.</p>}
      {hotel?.status==='unavailable'&&<p role="status">Hotel unavailable. Try another property.</p>}
      {hotel?.status==='published'&&<StayEditor key={search+':'+Boolean(hotel.choices.length)} search={search} hotel={hotel} refresh={()=>void data.refetch()}/>}
    </main>
  </div>
}
