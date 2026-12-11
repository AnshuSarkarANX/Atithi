import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { fetchAvailability } from '@/api/availability'
import { reservations, type Booking, type Quote, type Reviewed, type Selection } from '@/api/reservations'
import { propertyToday, readStay } from '@/lib/stay'
import { MealPicker } from './MealPicker'
import { readMealPlan, writeMealPlan, totalServings, describeMealPlan, type MealPlan } from '@/lib/mealPlan'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const expiry = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })

function QuoteDetails({ quote, plan }: { quote: Quote; plan?: MealPlan | null }) {
  return <div className="quote-details">
    <p>{quote.nights} × {money.format(quote.nightly_rate_inr)} per night <strong>{money.format(quote.room_total_inr)}</strong></p>
    {quote.meals.map(line => <p key={line.meal_id}>{line.name}, {line.servings} × {money.format(line.price_per_serving_inr)}
      <strong>{money.format(line.line_total_inr)}</strong></p>)}
    {plan && describeMealPlan(plan, quote.meals.map(m => ({ id: m.meal_id, name: m.name }))).map(line => <p key={line}>{line}</p>)}
    <p>Total <strong>{money.format(quote.total_inr)}</strong></p>
    <p>Advance ({quote.advance_percent}%) <strong>{money.format(quote.advance_inr)}</strong></p>
  </div>
}

export function MyBookings({ session }: { session: Session }) {
  const [params] = useSearchParams()
  const selected = params.get('booking')
  const query = useQuery({
    queryKey: ['my-bookings', session.user.id], gcTime: 0, retry: false,
    queryFn: () => reservations<Booking[]>(session.access_token),
    refetchInterval: query => {
      const deadlines = query.state.data?.filter(row => row.status === 'held' && row.hold_expires_at)
        .map(row => Date.parse(row.hold_expires_at!)) ?? []
      return deadlines.length ? Math.max(1000, Math.min(60000, Math.min(...deadlines) - Date.now() + 500)) : false
    },
  })
  if (query.isPending) return <p role="status">Loading your bookings…</p>
  if (query.isError) return <><p role="alert">{query.error.message}</p><button onClick={() => void query.refetch()}>Retry bookings</button></>
  if (!query.data.length) return <p>You have no bookings yet. <Link to="/">Find a room</Link></p>
  const rows = selected ? query.data.filter(row => row.id === selected) : query.data
  return <>{selected && <p><Link to="/account/bookings">View all bookings</Link></p>}
    {!rows.length && <p>Booking not found.</p>}
    <ul className="my-bookings">{rows.map(row => <li key={row.id}>
    <h2>{row.room_name}</h2><p>{row.check_in} to {row.check_out} · {row.guests} {row.guests === 1 ? 'guest' : 'guests'}</p>
    <p><strong>{row.status === 'held' ? 'Room held' : row.status.replaceAll('_', ' ')}</strong>
      {row.status === 'held' && row.hold_expires_at && ' until ' + expiry.format(new Date(row.hold_expires_at)) + ' IST'}</p>
    <details open={selected ? true : undefined}><summary>Booking details</summary><p>{row.guest_name} · {row.guest_email}</p>
      {row.special_requirements && <p>Special requirements · {row.special_requirements}</p>}
      {row.quote && <QuoteDetails quote={row.quote} plan={row.meal_plan} />}<p>Reference · {row.id}</p>
    </details>
  </li>)}</ul></>
}

type Review = Reviewed & { selection: Selection; key: string }

export function ReservationForm({ session }: { session: Session }) {
  const [params, setParams] = useSearchParams()
  const { stay, valid } = readStay(params, propertyToday())
  const search = new URLSearchParams(stay).toString()
  const roomId = params.get('room')
  const [review, setReview] = useState<Review | null>(null)
  const [draft, setDraft] = useState<Selection | null>(null)
  const navigate = useNavigate()
  const cache = useQueryClient()
  const availability = useQuery({
    queryKey: ['availability', search], queryFn: ({ signal }) => fetchAvailability(search, signal),
    enabled: valid && Boolean(roomId) && !review, retry: false,
  })
  const preview = useMutation({
    mutationFn: (selection: Selection) => reservations<Reviewed>(session.access_token, { action: 'quote', selection }),
    onSuccess: (result, selection) => setReview({ ...result, selection, key: crypto.randomUUID() }),
  })
  const hold = useMutation({
    mutationFn: (r: Review) => reservations<Booking>(session.access_token, {
      action: 'hold', selection: r.selection, request_id: r.key, version: r.version,
    }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['my-bookings', session.user.id] })
      void cache.invalidateQueries({ queryKey: ['availability'] })
      toast.success('Room held.', { description: 'You can view the hold in My bookings.' })
      navigate('/account/bookings')
    },
  })
  if (!valid || !roomId) return <p>Choose a room and stay dates. <Link to="/">Find a room</Link></p>
  if (review) return <section className="reservation-panel"><h2>Review your quote</h2>
    <p>{review.quote.room_name} · {stay.check_in} to {stay.check_out} · {stay.guests} {stay.guests === '1' ? 'guest' : 'guests'}</p>
    <p>{review.selection.guest_name} · {session.user.email}</p>
    {review.selection.special_requirements && <p>{review.selection.special_requirements}</p>}
    <QuoteDetails quote={review.quote} plan={review.selection.meal_plan} />
    <p>The room will be held for {review.quote.hold_minutes} minutes.</p>
    {hold.isError && <p role="alert">{hold.error.message}</p>}
    <button disabled={hold.isPending} onClick={() => hold.mutate(review)}>{hold.isPending ? 'Holding room…' : 'Hold room'}</button>{' '}
    <button className="secondary-button" disabled={hold.isPending} onClick={() => { hold.reset(); preview.reset(); setReview(null) }}>Edit selection</button>
  </section>
  if (availability.isPending) return <p role="status">Loading room and meals…</p>
  if (availability.isError) return <><p role="alert">{availability.error.message}</p>
    <button onClick={() => void availability.refetch()}>Retry availability</button></>
  const room = availability.data.rooms.find(row => row.id === roomId)
  if (!room) return <p>This room is unavailable. <Link to={'/rooms?' + search}>Search other rooms</Link> or <Link to="/account/bookings">view your bookings</Link>.</p>
  if (!room.advance_booking_enabled) return <p>Contact the hotel to reserve this category. <Link to={'/rooms?' + search}>View other rooms</Link></p>
  const meals = availability.data.meals
  const plan = readMealPlan(params, stay, meals)
  function changeMeals(nextPlan: MealPlan) {
    const next = new URLSearchParams(params)
    writeMealPlan(next, nextPlan)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const selection = { ...stay, room_id: room!.id, guests: Number(stay.guests), meal_plan: plan,
      meals: totalServings(plan, stay.check_in, stay.check_out),
      guest_name: String(fields.get('name')), special_requirements: String(fields.get('requests')) }
    setDraft(selection)
    preview.mutate(selection)
  }
  return <form className="reservation-panel" onSubmit={submit}><fieldset disabled={preview.isPending}>
    <legend>{room.name}</legend><p>{stay.check_in} to {stay.check_out} · {stay.guests} {stay.guests === '1' ? 'guest' : 'guests'} · {money.format(room.nightly_rate_inr)} per night</p>
    <label>Guest name<input name="name" autoComplete="name" required maxLength={150} defaultValue={draft?.guest_name} /></label>
    <p>Booking email · {session.user.email}</p>
    {meals.length > 0 && <fieldset><legend>Meals for your stay</legend>
      <p>Choose meals and servings for each overnight stay.</p>
      <MealPicker meals={meals} plan={plan} stay={stay} onChange={changeMeals} />
    </fieldset>}
    <label>Special requirements (optional)<textarea name="requests" maxLength={2000} rows={3} defaultValue={draft?.special_requirements} /></label>
    {preview.isError && <p role="alert">{preview.error.message}</p>}
    <button>{preview.isPending ? 'Calculating…' : 'Review quote'}</button>
  </fieldset></form>
}
