import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Access } from '@/api/team'
import './workspace.css'

type Hotel = Access['hotels'][number]
const roles = { owner:'Owner', manager:'Manager', receptionist:'Receptionist' }
const sections = { facilities:'Facilities', meal:'Meals', policies:'Booking policies' }
const path = (id:string) => '/partner/'+id

function Summary({ hotel, detail=false }: { hotel:Hotel; detail?:boolean }) {
  const { id, name, activity, location, role, status, rooms, photo, missing } = hotel
  const owner = role==='owner'
  const draft = status==='draft'
  const base = path(id)
  return <article className="hotel-row">
    <div className="hotel-heading">
      {photo && <img src={photo} alt="" loading="lazy" onError={event=>{event.currentTarget.hidden=true}}/>}
      <div><p className={'hotel-status '+status}>{status} · {roles[role]}</p>
        <h2>{name}</h2><p>{location || 'Location pending'}</p></div>
    </div>
    {draft ? <p>{missing?.length ? 'Still needed · '+missing.join(', ') : 'Ready for owner review'}</p> :
      <>
        {status==='paused' && <p>{hotel.platform_paused?'Paused by Atithi. Contact support for clearance.':'Paused by owner. Existing bookings remain active.'}</p>}
        <dl className="hotel-counts">
          <div><dt>Active rooms</dt><dd>{rooms}</dd></div>
          <div><dt>Reserved tonight</dt><dd>{activity.reserved}</dd></div>
          <div><dt>Arrivals today</dt><dd>{activity.arrivals}</dd></div>
          <div><dt>Arrivals tomorrow</dt><dd>{activity.tomorrow}</dd></div>
          <div><dt>Departures today</dt><dd>{activity.departures}</dd></div>
          <div><dt>Pending decisions</dt><dd>{activity.pending}</dd></div>
        </dl>
        {detail && <p>Counts use confirmed bookings in IST. Occupancy and guests on site will appear when check-ins are recorded.</p>}
      </>}
    <div className="hotel-actions">
      {!detail && <Link className="hotel-primary" to={base+'/dashboard'}>View dashboard</Link>}
      {detail && !draft && role!=='receptionist' && <Link className="hotel-primary" to={base+'/inventory'}>Rooms and meals</Link>}
      {detail && !draft && role!=='receptionist' && <Link to={base+'/rates'}>Rates and availability</Link>}
      {owner && <Link to={base+'/registration'}>{draft?'Continue registration':status==='paused' && !hotel.platform_paused?'Review and resume':'Manage listing'}</Link>}
      <Link to={base+'/team'}>{owner?'Manage team':'View access'}</Link>
    </div>
  </article>
}

export function MyHotels({ hotels }: {hotels:Hotel[]}) {
  const [search,setSearch] = useState('')
  const filtered = hotels.filter(h=>(h.name+' '+h.location).toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    <div className="team-line hotel-search">
      <label>Search hotels<input type="search" placeholder="Hotel name or location" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <Link className="hotel-primary" to="/partner/register">Add hotel</Link>
    </div>
    {!hotels.length ? <p>No hotels linked yet. Add a hotel or sign in with the account that received an invitation.</p> :
      !filtered.length ? <p role="status">No matching hotels. <button onClick={()=>setSearch('')}>Clear search</button></p> :
      filtered.map(h=><Summary key={h.id} hotel={h}/>)}
  </>
}

export function Dashboard({ hotel, hotels }: {hotel:Hotel;hotels:Hotel[]}) {
  const navigate=useNavigate()
  const percent=70+10*hotel.completed.length
  return <>
    {hotels.length>1 && <label>Switch hotel<select value={hotel.id}
      onChange={event=>navigate(path(event.target.value)+'/dashboard')}>
      {hotels.map(h=><option key={h.id} value={h.id}>{h.name} · {h.location || h.status}</option>)}
    </select></label>}
    <Summary hotel={hotel} detail/>
    {hotel.status!=='draft' && percent<100 && <section className="profile-progress">
      <div className="team-line"><h2>Profile completeness</h2><strong>{percent}%</strong></div>
      <progress aria-label="Profile completeness" value={percent} max={100}/>
      <p>Each optional section adds 10% the first time it’s saved.</p>
      {Object.entries(sections).map(([key,name])=><div key={key} className="team-line">
        <strong>{name}</strong>{hotel.completed.includes(key)?<span>Complete</span>:
          hotel.role==='owner'?<Link to={path(hotel.id)+'/registration?section='+key}>Add {name.toLowerCase()}</Link>:<span>Awaiting owner</span>}
      </div>)}
    </section>}
  </>
}
