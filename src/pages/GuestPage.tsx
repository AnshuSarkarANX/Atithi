import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchAvailability, type GuestRoom } from '@/api/availability'
import { nextDay, propertyToday, readStay, type Stay } from '@/lib/stay'
import { useAccountAccess } from '@/lib/useAccountAccess'
import { NotificationLink } from './NotificationLink'
import { MealPicker, rupees } from './MealPicker'
import { readMealPlan, writeMealPlan, describeMealPlan, totalServings, type MealPlan } from '@/lib/mealPlan'
import landscape from '@/assets/valley.jpg'
import './guest.css'

const displayDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
const hotel = 'Moi Achhin Hotel & Lodging'
type View = 'home' | 'rooms' | 'property'

function SearchForm({ initial, today }: { initial: Stay; today: string }) {
  const [stay, setStay] = useState(initial)
  const navigate = useNavigate()
  const cache = useQueryClient()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const search = new URLSearchParams(stay).toString()
    if (window.location.pathname === '/rooms' && window.location.search === '?' + search) {
      void cache.invalidateQueries({ queryKey: ['availability', search] })
    } else navigate('/rooms?' + search)
  }
  return <form className="stay-search" aria-label="Search availability" onSubmit={submit}>
    <label>Check-in<input type="date" required min={today} value={stay.check_in}
      onChange={event => {
        const check_in = event.target.value
        setStay({ ...stay, check_in, check_out: check_in && check_in >= stay.check_out ? nextDay(check_in) : stay.check_out })
      }} /></label>
    <label>Check-out<input type="date" required min={nextDay(stay.check_in || today)} value={stay.check_out}
      onChange={event => setStay({ ...stay, check_out: event.target.value })} /></label>
    <label>Guests<input type="number" inputMode="numeric" min="1" max="32767" step="1" required value={stay.guests}
      onChange={event => setStay({ ...stay, guests: event.target.value })} /></label>
    <button type="submit">Search rooms</button>
  </form>
}

function RoomList({ rooms, search, nights, selected, showGuestActions }: {
  rooms: GuestRoom[]; search: string; nights: number; selected: string | null; showGuestActions: boolean
}) {
  return <ul className="guest-rows">{rooms.map(room => <li key={room.id}>
    <div><h3>{selected ? room.name : <Link to={'/property?' + search + '&room=' + encodeURIComponent(room.id)}>{room.name}</Link>}</h3>
      <p>{room.category_name} · Up to {room.capacity} {room.capacity === 1 ? 'guest' : 'guests'}</p>
      <p>{room.advance_booking_enabled ? `${room.advance_percent}% advance` : showGuestActions ? 'Contact the hotel to reserve' : 'Online booking closed'}</p></div>
    <div className="guest-price"><span>{rupees.format(room.nightly_rate_inr)} per night</span>
      <strong>{rupees.format(room.room_total_inr)}</strong><small>Room total for {nights} {nights === 1 ? 'night' : 'nights'}</small></div>
    {!selected && <Link className="room-action" aria-label={'Select room: ' + room.name}
      to={'/property?' + search + '&room=' + encodeURIComponent(room.id)}>Select room</Link>}
  </li>)}</ul>
}

function StayInventory({ stay, property, selected, showGuestActions }: { stay: Stay; property: boolean; selected: string | null; showGuestActions: boolean }) {
  const [params, setParams] = useSearchParams()
  const search = new URLSearchParams(stay).toString()
  const query = useQuery({
    queryKey: ['availability', search], queryFn: ({ signal }) => fetchAvailability(search, signal), retry: false,
  })
  if (query.isPending) return <p role="status">Checking availability…</p>
  if (query.isError) return <div><p role="alert">{query.error.message}</p>
    <button disabled={query.isFetching} onClick={() => void query.refetch()}>Retry search</button></div>
  const { rooms, meals, nights } = query.data
  const visible = property && selected ? rooms.filter(room => room.id === selected) : rooms
  const room = selected ? visible[0] : undefined
  const plan = readMealPlan(params, stay, meals)
  const counts = totalServings(plan, stay.check_in, stay.check_out)
  const requestedMeals = describeMealPlan(plan, meals)
  const inquiryMessage = room && `Is ${room.name} available from ${stay.check_in} to ${stay.check_out} for ${stay.guests} ${stay.guests === '1' ? 'guest' : 'guests'}?` +
    (requestedMeals.length ? '\n' + requestedMeals.join('\n') : '')
  const mealTotal = meals.reduce((sum, meal) =>
    sum + (counts[meal.id] || 0) * Math.round(meal.price_per_serving_inr * 100), 0) / 100
  const reservation = new URLSearchParams(stay)
  if (room) reservation.set('room', room.id)
  writeMealPlan(reservation, plan)
  function changeMeals(nextPlan: MealPlan) {
    const next = new URLSearchParams(params)
    writeMealPlan(next, nextPlan)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  return <>
    <section aria-label="Room availability">
      <h2>{property && selected ? 'Selected room' : 'Available rooms'}</h2>
      <p className="stay-summary">{displayDate.format(new Date(stay.check_in + 'T00:00Z'))} – {displayDate.format(new Date(stay.check_out + 'T00:00Z'))} · {stay.guests} {stay.guests === '1' ? 'guest' : 'guests'}</p>
      {visible.length ? <RoomList rooms={visible} search={search} nights={nights} selected={selected} showGuestActions={showGuestActions} />
        : <p role="status">{selected ? 'This room is unavailable for your stay.' : 'No rooms match this stay. Try different dates or fewer guests.'}</p>}
      {property && <Link className="guest-return" to={'/rooms?' + search}>{selected ? 'Change room' : 'View all search results'}</Link>}
    </section>
    {property && <section aria-label="Meal options"><h2>Meal options</h2>
      {showGuestActions && meals.length > 0 && <p>{room ? 'Choose meals and servings for each overnight stay.' : 'Select an available room to add meals.'}</p>}
      {meals.length ? <MealPicker meals={meals} plan={plan} stay={stay} onChange={showGuestActions && room ? changeMeals : undefined} />
        : <p>No meal options are available.</p>}</section>}
    {showGuestActions && room && <section className="stay-total" aria-label="Selected stay">
      <div aria-live="polite"><h2>Stay total</h2>
        <p>{rupees.format(room.room_total_inr)} room · {rupees.format(mealTotal)} meals · Tax included</p>
        <strong>{rupees.format(room.room_total_inr + mealTotal)}</strong></div>
      {room.advance_booking_enabled ? <Link className="room-action" to={'/reserve?' + reservation}>Reserve this room</Link>
        : <Link className="room-action" to="/inquiry" state={{ inquiryMessage }}>Ask about this stay</Link>}
    </section>}
  </>
}

export function GuestPage({ view }: { view: View }) {
  const { session, role, showGuestActions } = useAccountAccess()
  const [params] = useSearchParams()
  const today = propertyToday()
  const { stay, valid } = readStay(params, today)
  const search = new URLSearchParams(stay).toString()
  const home = view === 'home'
  const property = view === 'property'
  return <div className="guest-site">
    <header className="guest-nav"><Link className="guest-brand" to="/">Atithi</Link>
      <nav aria-label="Guest navigation"><Link aria-current={property ? 'page' : undefined} to={home ? '/property' : '/property?' + search}>Property</Link>
        {session && role && <NotificationLink session={session} role={role} />}
        <Link to="/account">My account</Link></nav></header>
    <main className="guest-main">
      {home ? <div className="guest-hero"><div><p>Tenga, Arunachal Pradesh</p><h1>{hotel}</h1></div>
        <img src={landscape} alt="Illustration of a river winding through forested mountain ridges" width="1586" height="992" /></div>
        : <div className="guest-heading">{property && <p>Tenga, Arunachal Pradesh</p>}
          <h1>{property ? hotel : 'Room search'}</h1>{property && showGuestActions && <Link to="/inquiry">Ask the hotel</Link>}</div>}
      <section className="guest-search-section" aria-label="Stay dates and guests">
        {home && <h2>Find a room</h2>}
        <SearchForm key={search} initial={stay} today={today} />
      </section>
      {!home && <div className="guest-inventory">{valid
        ? <StayInventory stay={stay} property={property} selected={property ? params.get('room') : null} showGuestActions={showGuestActions} />
        : <p role="alert">Choose valid stay dates and a whole guest count to search.</p>}</div>}
    </main>
  </div>
}
