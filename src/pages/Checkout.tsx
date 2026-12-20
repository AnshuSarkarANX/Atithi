import { useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { reservations, type StayQuote } from '@/api/reservations'
import { describeMealPlan } from '@/lib/mealPlan'
import { rupees } from './MealPicker'
import '../styles/checkout.css'

const price=(amount:string)=>rupees.format(Number(amount))
export function StaySummary({quote}:{quote:StayQuote}) {
  return <div className="stay-quote">
    {quote.lines.map((line,i)=><section key={i}>
      <h3>Room {i+1} · {line.name}</h3>
      <p>{line.choice.adults} {line.choice.adults===1?'adult':'adults'}
        {!!line.choice.children.length&&' · Child ages '+line.choice.children.join(', ')}</p>
      {describeMealPlan(line.choice.plan,line.dishes).map(item=><p key={item}>{item}</p>)}
      <p>Room {price(line.rate)} · Meals {price(line.food)}</p>
      <p>Advance ({line.percent}%) · {price(line.advance)}</p>
    </section>)}
    <div className="quote-details">
      <p>Total with tax <strong>{price(quote.total)}</strong></p>
      <p>Advance <strong>{price(quote.advance)}</strong></p>
      <p>Balance after advance <strong>{price(quote.balance)}</strong></p>
    </div>
    <p>Check-in {quote.arrival} · Checkout {quote.departure} IST</p>
    <p>{quote.confirmation==='instant'?'Instant confirmation policy':'Hotel approval required'} · {quote.cancellation} cancellation</p>
    {quote.deadline&&<p>Free cancellation before {new Date(quote.deadline).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})} IST</p>}
  </div>
}

type Review={quote:StayQuote;version:string;key:string}
export function Checkout({session}:{session:Session}) {
  const {search:raw,state}=useLocation()
  const search=raw.slice(1)
  const params=new URLSearchParams(search)
  const slug=params.get('listing')
  params.delete('listing')
  const [choices]=useState(()=>{
    try {return state?.choices??JSON.parse(sessionStorage.getItem('atithi-checkout:'+search)??'null')}
    catch {return null}
  })
  const [name,setName]=useState('')
  const [phone,setPhone]=useState('')
  const [requests,setRequests]=useState('')
  const [review,setReview]=useState<Review|null>(null)
  const selection={search,choices,name,phone,requests}
  const navigate=useNavigate()
  const cache=useQueryClient()
  const preview=useMutation({
    mutationFn:()=>reservations<Omit<Review,'key'>>(session.access_token,{action:'stay_quote',selection}),
    onSuccess:result=>{
      const storage='stay-request:'+session.user.id+':'+result.version
      let key:string=crypto.randomUUID()
      try {
        key=sessionStorage.getItem(storage)??key
        sessionStorage.setItem(storage,key)
      } catch { /* Reuse in-memory key if storage is disabled. */ }
      setReview({...result,key})
    },
  })
  const hold=useMutation({
    mutationFn:(r:Review)=>reservations<{id:string}>(session.access_token,{
      action:'stay_hold',selection,request_id:r.key,version:r.version,
    }),
    onSuccess:(result,r)=>{
      try {sessionStorage.removeItem('stay-request:'+session.user.id+':'+r.version)} catch { /* Storage disabled. */ }
      void cache.invalidateQueries({queryKey:['my-bookings',session.user.id]})
      void cache.invalidateQueries({queryKey:['availability']})
      navigate('/account/bookings?booking='+result.id,{replace:true})
    },
  })
  if(!slug||!Array.isArray(choices)||!choices.length) return <p role="alert">Selection unavailable in this tab. <Link to="/">Choose rooms</Link></p>
  return <section className="reservation-panel guest-checkout">
    <h2>{review?review.quote.hotel:'Who’s staying?'}</h2>
    <p>{params.get('check_in')} to {params.get('check_out')} · {choices.length} {choices.length===1?'room':'rooms'}</p>
    {!review?<form onSubmit={e=>{e.preventDefault();preview.mutate()}}>
      <fieldset disabled={preview.isPending}>
        <label>Full name<input required autoComplete="name" maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
        <p>Account email · {session.user.email}</p>
        <label>Phone (+91)<input type="tel" autoComplete="tel-national" pattern="[0-9]{10}" required maxLength={10} value={phone} onChange={e=>setPhone(e.target.value)}/></label>
        <label>Special requests (optional)<textarea maxLength={2000} value={requests} onChange={e=>setRequests(e.target.value)}/></label>
        {preview.isError&&<p role="alert">{preview.error.message} <Link to="/account/bookings">Check My bookings</Link></p>}
        <button>{preview.isPending?'Checking stay…':'Review quote'}</button>
      </fieldset>
    </form>:<>
      <p>{name} · +91 {phone} · {review.quote.email}</p>
      {requests&&<p>{requests}</p>}
      <StaySummary quote={review.quote}/>
      <p>{Number(review.quote.advance)>0?'Hold rooms for '+review.quote.hold_minutes+' minutes. Pay the test advance in My bookings.':'No advance required.'} {review.quote.confirmation==='instant'?'Confirmation follows successful submission and any required payment.':'Hotel has two hours to respond after submission and any required payment.'}</p>
      {hold.isError&&<p role="alert">{hold.error.message} <Link to="/account/bookings">Check My bookings</Link></p>}
      <div className="stay-actions">
        <button disabled={hold.isPending} onClick={()=>hold.mutate(review)}>{hold.isPending?'Submitting…':hold.isError?'Retry submission':Number(review.quote.advance)>0?'Hold rooms':review.quote.confirmation==='instant'?'Confirm booking':'Request booking'}</button>
        <button className="secondary-button" disabled={hold.isPending} onClick={()=>{setReview(null);hold.reset()}}>Edit guest details</button>
      </div>
    </>}
    {!hold.isPending&&<Link to={'/hotels/'+encodeURIComponent(slug)+'?'+params}>Edit rooms and meals</Link>}
  </section>
}
