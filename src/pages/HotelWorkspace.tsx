import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Access,Period,Report } from '@/api/team'
import { occupancyLabel } from '@/lib/occupancy'
import { CapacityPie, HotelLiveCharts, OccupancyChart } from './OccupancyChart'
import { rupees } from './MealPicker'
import '../styles/workspace.css'

type Hotel = Access['hotels'][number]
const roles = { owner:'Owner', manager:'Manager', receptionist:'Receptionist' }
const sections = { facilities:'Facilities', meal:'Meals', policies:'Booking policies' }
const path = (id:string) => '/partner/'+id

function HotelActions({hotel,detail}:{hotel:Hotel;detail:boolean}) {
  const base=path(hotel.id)
  const owner=hotel.role==='owner'
  const draft=hotel.status==='draft'
  return <details className="hotel-action-menu" onBlur={event=>{
    if(!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false
  }} onKeyDown={event=>{
    if(event.key==='Escape'){
      event.currentTarget.open=false
      event.currentTarget.querySelector('summary')?.focus()
    }
  }}>
    <summary aria-label={'Actions for '+hotel.name}><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><circle cx="4" cy="10" r="1.7"/><circle cx="10" cy="10" r="1.7"/><circle cx="16" cy="10" r="1.7"/></svg></summary>
    <nav aria-label={'Hotel actions for '+hotel.name} onClick={event=>{if((event.target as Element).closest('a'))event.currentTarget.parentElement!.removeAttribute('open')}}>
      {!detail&&<Link to={base+'/dashboard'}>View dashboard</Link>}
      {detail&&!draft&&<><Link to={base+'/front-desk'}>Front desk</Link><Link to={base+'/calendar'}>Room calendar</Link>
        <Link to={base+'/front-desk?directory=1'}>Guest directory</Link><Link to={base+'/inquiries'}>Guest inquiries</Link>
        {hotel.role!=='receptionist'&&<><Link to={base+'/reports'}>Reports</Link><Link to={base+'/inventory'}>Rooms and meals</Link><Link to={base+'/rates'}>Rates and availability</Link></>}
      </>}
      {owner&&<Link to={base+'/registration'}>{draft?'Continue registration':hotel.status==='paused'&&!hotel.platform_paused?'Review and resume':'Manage listing'}</Link>}
      <Link to={base+'/team'}>{owner?'Manage team':'View access'}</Link>
    </nav>
  </details>
}

function Summary({ hotel, detail=false }: { hotel:Hotel; detail?:boolean }) {
  const { name, activity, location, role, status, photo, missing } = hotel
  const draft = status==='draft'
  return <article className={'hotel-row'+(detail?' hotel-dashboard-summary':' hotel-list-row')}>
    <div className="hotel-heading">
      {photo && <img src={photo} alt="" loading="lazy" onError={event=>{event.currentTarget.hidden=true}}/>}
      <div className="hotel-identity"><p className={'hotel-status '+status}>{status} · {roles[role]}</p>
        <h2>{name}</h2><p>{location || 'Location pending'}</p></div>
      <HotelActions hotel={hotel} detail={detail}/>
    </div>
    {draft ? <p>{missing?.length ? 'Still needed · '+missing.join(', ') : 'Ready for owner review'}</p> :
      <>
        {status==='paused' && <p>{hotel.platform_paused?'Paused by Atithi. Contact support for clearance.':'Paused by owner. Existing bookings remain active.'}</p>}
        <dl className={detail?'hotel-counts':'hotel-counts hotel-list-counts'}>
          <div className="hotel-list-trend"><dt>Occupancy now</dt><dd>{occupancyLabel(activity.occupied,activity.operational)}
            {!detail&&<OccupancyChart days={hotel.daily??[]} occupied={activity.occupied} operational={activity.operational} compact/>}</dd></div>
          <div className="hotel-list-rooms"><dt>Rooms occupied</dt><dd>{detail?`${activity.occupied??'—'} / ${activity.operational??'—'}`:
            <CapacityPie title="Occupied and available rooms" used={activity.occupied} capacity={activity.operational} unit="Rooms" compact/>}</dd></div>
          <div><dt>Guests present</dt><dd>{activity.present??'—'}</dd></div>
          <div><dt>Vacant now</dt><dd>{activity.vacant??'—'}</dd></div>
          <div><dt>Arrivals left today</dt><dd>{activity.arrivals}</dd></div>
          <div><dt>Arrivals tomorrow</dt><dd>{activity.tomorrow}</dd></div>
          <div><dt>Upcoming bookings</dt><dd>{activity.upcoming??'—'}</dd></div>
          <div><dt>Departures left today</dt><dd>{activity.departures}</dd></div>
          <div><dt>Pending decisions</dt><dd>{activity.pending}</dd></div>
          <div><dt>Reserved tonight</dt><dd>{activity.reserved}</dd></div>
        </dl>
        {detail && <p>Live counts use check-ins. Vacant rooms may be reserved for later. All dates use IST.</p>}
      </>}
  </article>
}

export function MyHotels({ hotels,canAdd }: {hotels:Hotel[];canAdd:boolean}) {
  const [search,setSearch] = useState('')
  const filtered = hotels.filter(h=>(h.name+' '+h.location).toLowerCase().includes(search.trim().toLowerCase()))
  return <>
    <div className="team-line hotel-search">
      <label>Search hotels<input type="search" placeholder="Hotel name or location" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      {canAdd&&<Link className="hotel-primary" to="/partner/register">Add hotel</Link>}
    </div>
    {!hotels.length ? <p>No hotels linked yet.</p> :
      !filtered.length ? <p role="status">No matching hotels. <button onClick={()=>setSearch('')}>Clear search</button></p> :
      <div className="hotel-list-grid">{filtered.map(h=><Summary key={h.id} hotel={h}/>)}</div>}
  </>
}

type Filters={range:Period;onChange:(period:Period)=>void;loading:boolean}
export function Dashboard({ hotel, hotels,range,onChange,loading }: {hotel:Hotel;hotels:Hotel[]}&Filters) {
  const navigate=useNavigate()
  const percent=70+10*hotel.completed.length
  return <>
    {hotels.length>1 && <label>Switch hotel<select value={hotel.id}
      onChange={event=>navigate(path(event.target.value)+'/dashboard')}>
      {hotels.map(h=><option key={h.id} value={h.id}>{h.name} · {h.location || h.status}</option>)}
    </select></label>}
    <div className={hotel.status==='draft'?'hotel-dashboard-grid hotel-dashboard-draft':'hotel-dashboard-grid'}>
      <Summary hotel={hotel} detail/>
      {hotel.status!=='draft'&&<div className="hotel-dashboard-charts">
      <HotelLiveCharts present={hotel.activity.present} guestCapacity={hotel.activity.guest_capacity}
        occupied={hotel.activity.occupied} operational={hotel.activity.operational}/>
      <section className="hotel-history"><h2>Occupancy history</h2><OccupancyChart days={hotel.daily??[]}
        occupied={hotel.activity.occupied} operational={hotel.activity.operational}/></section>
      </div>}
    </div>
    {hotel.status!=='draft'&&(hotel.activity.report?
      <Operations report={hotel.activity.report} hotel={hotel.id} range={range} onChange={onChange} loading={loading} occupied={hotel.activity.occupied} operational={hotel.activity.operational}/>:
      <p role="alert">Forecast unavailable. Refresh to check hotel data.</p>)}
    {hotel.role==='owner' && hotel.status!=='draft' && percent<100 && <section className="profile-progress">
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
const dateLabel=(day:string)=>new Date(day).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const percentage=(used:number,total:number)=>total?(100*used/total).toLocaleString('en-IN',{maximumFractionDigits:1})+'%':'Unavailable'
const names={today:'Today',tomorrow:'Tomorrow',week:'Next 7 days',month:'Next 30 days',custom:'Custom dates'}
const booking=(hotel:string,ref:string)=>path(hotel)+'/front-desk?booking='+encodeURIComponent(ref)

function Operations({report,hotel,range,onChange,loading,occupied,operational}:Filters & {report:Report;hotel:string;occupied?:number;operational?:number}){
  const [choice,setChoice]=useState(range.period)
  const [invalid,setInvalid]=useState(false)
  const {days,first,last,today}=report
  const used=days.reduce((sum,d)=>sum+d.used,0)
  const capacity=days.reduce((sum,d)=>sum+d.capacity,0)
  const groups={
    arrivals:last<today?'Arrivals':first<today?'Arrivals and expected arrivals':'Expected arrivals',
    departures:last<today?'Departures':first<today?'Departures and expected departures':'Expected departures',
    pending:'Awaiting approval',held:'Awaiting payment',present:'Guests in house now',tomorrow:'Arrivals tomorrow',
  }
  function parties(kind:keyof typeof groups){
    const list=report.parties.filter(p=>p.kind===kind)
    const units=list.reduce((n,p)=>n+p.rooms.length,0)
    const guests=list.reduce((n,p)=>n+p.guests,0)
    return <details className="metric-group">
      <summary><strong>{groups[kind]}</strong>
        <span>{list.length} {list.length===1?'booking':'bookings'} · {units} {units===1?'room':'rooms'} · {guests} {guests===1?'guest':'guests'}</span>
      </summary>
      {!list.length&&<p>No matching bookings.</p>}
      {list.map(p=><div key={p.ref} className="metric-entry">
        {p.legacy?<strong>{p.guest} · Legacy booking</strong>:<Link to={booking(hotel,p.ref)}>{p.guest} · {p.ref.slice(0,8)}</Link>}
        <span>{kind!=='present'&&dateLabel(p.day)+' · '}{p.rooms.join(', ')} · {p.guests} {p.guests===1?'guest':'guests'}</span>
      </div>)}
    </details>
  }
  return <div className="operations">
    <div className="team-line">
      <h2>Occupancy by date</h2>
      <label>Period<select value={choice} disabled={loading} onChange={e=>{
        const value=e.target.value as Period['period']
        setChoice(value)
        setInvalid(false)
        if(value!=='custom')onChange({period:value})
      }}>
        {Object.entries(names).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select></label>
    </div>
    {choice==='custom'&&<form className="team-controls" onSubmit={e=>{
      e.preventDefault()
      const fields=new FormData(e.currentTarget)
      const start=String(fields.get('start')),end=String(fields.get('end'))
      if(end<start||Date.parse(end)-Date.parse(start)>365*86400000){setInvalid(true);return}
      setInvalid(false)
      onChange({period:'custom',start,end})
    }}>
      <label>From<input type="date" name="start" required defaultValue={first}/></label>
      <label>Through<input type="date" name="end" required defaultValue={last}/></label>
      <button disabled={loading}>Apply dates</button>
    </form>}
    {invalid&&<p role="alert">Choose one to 366 days. End date must be on or after start date.</p>}
    {loading&&<p role="status">Updating dates. Previous period shown below.</p>}
    <div className="metric-total">
      <div><strong>{percentage(used,capacity)}</strong>
        <span>{used} of {capacity} operational room nights</span></div>
      <span>{dateLabel(first)}{last!==first&&' – '+dateLabel(last)}</span>
    </div>
    <p>{first<today?'Past nights use recorded stays. ':''}{last>=today?'Today and future nights use confirmed rooms. ':''}Maintenance reduces capacity.</p>
    <OccupancyChart days={days} occupied={occupied} operational={operational} selectedDates/>
    <div className="metric-days metric-figures" tabIndex={0} role="region" aria-label="Daily room occupancy">
      {days.map(d=><div key={d.day}>
        <time dateTime={d.day}>{dateLabel(d.day)}</time>
        <span>{d.used} / {d.capacity}</span><strong>{percentage(d.used,d.capacity)}</strong>
      </div>)}
    </div>
    <p>Today’s arrivals and departures show bookings still expected. Open a row to see matching stays.</p>
    {parties('arrivals')}{parties('departures')}{parties('pending')}{parties('held')}
    <h2>Current activity</h2>
    {parties('present')}{parties('tomorrow')}
    <details className="metric-group">
      <summary><strong>Outstanding across all stays</strong><span>{rupees.format(Number(report.due))}</span></summary>
      {!report.balances.length&&<p>No outstanding balances.</p>}
      {report.balances.map(b=><div className="metric-entry" key={b.ref}>
        <Link to={booking(hotel,b.ref)}>{b.guest} · {b.ref.slice(0,8)}</Link><span>{rupees.format(Number(b.amount))}</span>
      </div>)}
    </details>
  </div>
}
