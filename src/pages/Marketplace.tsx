import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { searchHotels, type Result } from '@/api/marketplace'
import { useAccountAccess } from '@/lib/useAccountAccess'
import { useMobileMenu } from '@/lib/useMobileMenu'
import { AlertLink } from './Messages'
import HotelSearch, { rememberHotel } from './HotelSearch'
import './guest.css'
import './marketplace.css'

const rupees=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})
const money=(value:string)=>rupees.format(Number(value))
const deadline=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})
const filters={wifi:'Wi-Fi',ac:'Air conditioning',parking:'Parking',restaurant:'Restaurant',breakfast:'Breakfast available',
  free:'Free cancellation',instant:'Instant confirmation'}
const filterKeys=['min','max','kind',...Object.keys(filters)]
const splitLabel=(room:Result['offer']['rooms'][number])=>room.adults+' adult'+(room.adults===1?'':'s')+
  (room.children.length?' · '+room.children.length+' child'+(room.children.length===1?'':'ren'):'')

function HotelCard({hotel,nights,alternative,onSelect}:{hotel:Result;nights:number;alternative:boolean;onSelect:()=>void}) {
  const [failed,setFailed]=useState(false)
  const [params]=useSearchParams()
  const {offer}=hotel
  const [expanded,setExpanded]=useState(false)
  return <article className="market-hotel">
    {hotel.photo&&!failed?<img loading="lazy" src={hotel.photo} alt={hotel.name} onError={()=>setFailed(true)}/>:
      <div className="no-cover">Photo unavailable</div>}
    <div className="market-info">
      <p>{hotel.kind} · {hotel.location}</p><h3>{hotel.name}</h3>
      {!!hotel.facilities.length&&<p>{hotel.facilities.slice(0,5).join(' · ')}</p>}
      <ul>{offer.rooms.map(r=><li key={r.index}><strong>{r.name}</strong> · {splitLabel(r)}</li>)}</ul>
      <p>{hotel.confirmation==='instant'?'Instant confirmation':'Hotel approval required'}{hotel.breakfast?' · Breakfast available':''}</p>
      <p>{hotel.free&&hotel.deadline?'Free cancellation before '+deadline.format(new Date(hotel.deadline))+' IST':
        hotel.cancellation==='non-refundable'?'Non-refundable':'Free cancellation window closed'}</p>
    </div>
    <div className="market-price">
      <p>{nights} night{nights===1?'':'s'} · {offer.rooms.length} room{offer.rooms.length===1?'':'s'}</p>
      <strong>{money(offer.total)}</strong><p>Includes tax</p><p>Advance {money(offer.advance)}</p>
      {!alternative&&<Link className="choose-hotel" to={'/hotels/'+hotel.slug+'?'+params}>See rooms</Link>}
      {alternative?<button onClick={onSelect}>Search this split</button>:<button aria-expanded={expanded} onClick={()=>{
        if(!expanded) rememberHotel(hotel.slug)
        setExpanded(!expanded)
      }}>{expanded?'Hide breakdown':'View breakdown'}</button>}
    </div>
    {expanded&&<div className="breakdown"><strong>Room totals for the entire stay</strong>
      {offer.rooms.map(r=><div key={r.index}><span>{r.name} · {splitLabel(r)}{r.children.length?' (ages '+r.children.join(', ')+')':''}</span>
        <span>{money(r.total)} · Advance {money(r.advance)}</span></div>)}
      <p>Balance {money((Number(offer.total)-Number(offer.advance)).toFixed(2))}</p>
    </div>}
  </article>
}

function SearchResults({params}:{params:URLSearchParams}) {
  const [,setParams]=useSearchParams()
  const query=useQuery({queryKey:['marketplace',params.toString()],queryFn:({signal})=>searchHotels(params,signal),
    retry:false,refetchInterval:300000})
  const data=query.data
  const nights=(Date.parse(params.get('check_out')??'')-Date.parse(params.get('check_in')??''))/86400000
  function update(next:URLSearchParams,page=1) {
    if(page===1) next.delete('page')
    else next.set('page',String(page))
    setParams(next)
  }
  function apply(e?:FormEvent<HTMLFormElement>) {
    e?.preventDefault()
    const next=new URLSearchParams(params)
    for(const key of filterKeys) next.delete(key)
    if(e) for(const [key,v] of new FormData(e.currentTarget)) if(v) next.set(key,String(v))
    update(next)
  }
  function select(hotel:Result) {
    const next=new URLSearchParams(params)
    next.set('rooms',String(hotel.offer.rooms.length))
    next.set('split',JSON.stringify(hotel.offer.rooms.map(r=>({adults:r.adults,children:r.children}))))
    update(next)
  }
  const current=params.get('kind')
  const kinds=new Set([...(data?.kinds??[]),...(current?[current]:[])])
  const active=filterKeys.filter(k=>params.has(k)).length
  return <div className="market-results">
    <aside><details open={typeof window!=='undefined'&&window.matchMedia('(min-width: 58rem)').matches}>
      <summary>Filters{active?' ('+active+')':''}</summary>
      <form key={params.toString()} onSubmit={apply}>
        <fieldset><legend>Full stay price (₹)</legend><div className="price-filter">
          <label>Min<input name="min" type="number" min="0" step=".01" defaultValue={params.get('min')??''}/></label>
          <label>Max<input name="max" type="number" min="0" step=".01" defaultValue={params.get('max')??''}/></label>
        </div></fieldset>
        <label>Property type<select name="kind" key={[...kinds].join()} defaultValue={current??''}><option value="">All types</option>
          {[...kinds].map(k=><option key={k}>{k}</option>)}</select></label>
        {Object.entries(filters).map(([key,label])=><label className="check" key={key}>
          <input type="checkbox" name={key} value="1" defaultChecked={params.has(key)}/>{label}</label>)}
        <button>Apply filters</button> <button type="button" className="reset" onClick={()=>apply()}>Clear</button>
      </form>
    </details></aside>
    <section aria-label="Search results">
      <div className="result-line">
        <h2>{params.get('q')?.split(', ')[0]||'Search India'}</h2>
        <label>Sort by<select value={params.get('sort')??'relevance'} onChange={e=>{
          const next=new URLSearchParams(params)
          next.set('sort',e.target.value)
          update(next)
        }}><option value="relevance">Relevance</option><option value="low">Lowest price</option><option value="high">Highest price</option></select></label>
      </div>
      {query.isPending&&<p role="status">Checking rooms for every night…</p>}
      {query.isError&&<p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Retry</button></p>}
      {data&&<>
        <p role="status">{data.total?data.total+' '+(data.total===1?'property':'properties')+' available for your stay':
          'No exact matches. Try other dates, a different destination or fewer filters.'}</p>
        {data.hotels.map(h=><HotelCard key={h.slug} hotel={h} nights={nights} alternative={false} onSelect={()=>select(h)}/>)}
        {!!data.alternatives.length&&<section className="other-splits"><h2>Other room combinations</h2>
          <p>Same dates and guests, with a different room count or split.</p>
          {data.alternatives.map(h=><HotelCard key={h.slug} hotel={h} nights={nights} alternative onSelect={()=>select(h)}/>)}
        </section>}
        {data.pages>1&&<nav aria-label="Result pages" className="result-line">
          <button disabled={data.page===1} onClick={()=>update(new URLSearchParams(params),data.page-1)}>Previous</button>
          <span>Page {data.page} of {data.pages}</span>
          <button disabled={data.page===data.pages} onClick={()=>update(new URLSearchParams(params),data.page+1)}>Next</button>
        </nav>}
      </>}
    </section>
  </div>
}

export default function Marketplace({results=false}:{results?:boolean}) {
  const [params]=useSearchParams()
  const {session}=useAccountAccess()
  const {headerRef,menuOpen,setMenuOpen}=useMobileMenu()
  return <div className={'guest-site marketplace'+(results?'':' guest-site-home')}>
    <header className="guest-nav" ref={headerRef}>
      <Link className="guest-brand" to="/">Atithi</Link>
      <button className="mobile-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="guest-navigation" onClick={()=>setMenuOpen(!menuOpen)}>
        <span className="menu-icon" aria-hidden="true"/><span className="menu-toggle-label">Menu</span></button>
      <nav id="guest-navigation" className={menuOpen?'navigation-open':''} aria-label="Guest navigation" onClick={()=>setMenuOpen(false)}>
        <Link to="/partner/register">List your property</Link>
        {session&&<Link to="/account/bookings">My bookings</Link>}
        {session&&<Link to="/partner">My hotels</Link>}
        {session&&<AlertLink session={session}/>}
        <Link to="/account">{session?'My account':'Sign in'}</Link>
      </nav>
    </header>
    <main className="guest-main">
      {results?<h1>Find a stay</h1>:<div className="guest-hero"><h1>Where in<br/><em>India?</em></h1></div>}
      <HotelSearch key={'form-'+params.toString()} params={params} home={!results}/>
      {results&&params.has('q')&&<SearchResults key={'results-'+params.toString()} params={params}/>}
    </main>
  </div>
}
