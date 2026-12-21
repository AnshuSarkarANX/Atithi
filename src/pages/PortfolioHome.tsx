import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { readPortfolio,type Access } from '@/api/team'
import { occupancyBand,occupancyLabel } from '@/lib/occupancy'
import { OccupancyChart } from './OccupancyChart'
import '../styles/workspace.css'

function PortfolioHotel({hotel}:{hotel:Access['hotels'][number]}) {
  const {activity,status}=hotel
  const draft=status==='draft'
  const band=draft?'neutral':occupancyBand(activity.occupied,activity.operational)
  return <article className={'portfolio-hotel occupancy-'+band}>
    <header className="portfolio-hotel-header">
      <div><h2>{hotel.name}</h2><p>{hotel.location||'Location pending'}</p>
        {status!=='published'&&<span className="portfolio-status">{status==='draft'?'Draft':'Paused'}</span>}</div>
      <Link to={'/partner/'+hotel.id+'/dashboard'}>View hotel</Link>
    </header>
    <div className="portfolio-hotel-stats">
      <div className="portfolio-trend"><h3>Occupancy now</h3><strong>{draft?'Unavailable':occupancyLabel(activity.occupied,activity.operational)}</strong>
        {!draft&&<OccupancyChart days={hotel.daily??[]} occupied={activity.occupied} operational={activity.operational} compact/>}</div>
      <div><h3>Guests present</h3><strong>{draft?'—':activity.present??'—'}</strong></div>
      <div><h3>Upcoming bookings</h3><strong>{draft?'—':activity.upcoming??'—'}</strong></div>
    </div>
  </article>
}

export function PortfolioHome({session}:{session:Session}) {
  const query=useQuery({queryKey:['property-team',session.user.id,'portfolio'],queryFn:({signal})=>readPortfolio(session.access_token,signal),
    retry:false,gcTime:0,refetchInterval:30000})
  if(query.isPending)return <section className="portfolio-panel" role="status">Loading hotels…</section>
  if(query.isError)return <section className="portfolio-panel"><p role="alert">{query.error.message}</p><button onClick={()=>void query.refetch()}>Retry</button></section>
  const {hotels,portfolio,as_of}=query.data
  const band=occupancyBand(portfolio.occupied,portfolio.operational)
  return <div className="portfolio-grid">
    <section className="portfolio-panel portfolio-hotels" aria-labelledby="portfolio-hotels-title">
      <div className="portfolio-panel-heading">
        <h1 id="portfolio-hotels-title">Hotels</h1>
        <div className="portfolio-links"><Link className="portfolio-button" to="/partner">View all</Link></div>
      </div>
      {!hotels.length?<p>No hotels yet. Use Add hotel in the navigation.</p>:
        hotels.slice(0,3).map(hotel=><PortfolioHotel key={hotel.id} hotel={hotel}/>)}
      {hotels.length>3&&<p className="portfolio-more"><Link to="/partner">View all {hotels.length} hotels</Link></p>}
    </section>
    <div className="portfolio-overview">
      <div className="portfolio-totals">
        <section className="portfolio-panel"><h2>Guests across hotels</h2><strong>{portfolio.present.toLocaleString('en-IN')}</strong></section>
        <section className="portfolio-panel"><h2>Upcoming bookings</h2><strong>{portfolio.upcoming.toLocaleString('en-IN')}</strong></section>
      </div>
      <section className={'portfolio-panel portfolio-occupancy occupancy-'+band}>
        <div className="portfolio-panel-heading"><h2>Occupancy across hotels</h2><strong>{occupancyLabel(portfolio.occupied,portfolio.operational)}</strong></div>
        <p className="portfolio-current">Current occupancy · {portfolio.occupied} of {portfolio.operational} operational rooms</p>
        <OccupancyChart days={portfolio.daily} occupied={portfolio.occupied} operational={portfolio.operational}/>
        <p className="portfolio-as-of">Updated {new Date(as_of).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})} IST</p>
      </section>
    </div>
  </div>
}
