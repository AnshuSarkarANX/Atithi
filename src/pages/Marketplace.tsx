import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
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
function HotelCard({hotel,nights}:{hotel:Result;nights:number}) {
  const [failed,setFailed]=useState(false)
  const [params]=useSearchParams()
  const {offer}=hotel
  const next=new URLSearchParams(params)
  next.set("rooms",String(offer.rooms.length))
  next.set("split",JSON.stringify(offer.rooms.map(r=>({adults:r.adults,children:r.children}))))
  next.delete("page")
  next.set("room_types",JSON.stringify(offer.rooms.map(r=>r.type)))
  const combination=new Map<string,number>()
  for(const room of offer.rooms) combination.set(room.name,(combination.get(room.name)??0)+1)
  return <article className="market-hotel">
    {hotel.photo&&!failed?<img loading="lazy" src={hotel.photo} alt={hotel.name} onError={()=>setFailed(true)}/>:
      <div className="no-cover">Photo unavailable</div>}
    <div className="market-info">
      <p>{hotel.kind} · {hotel.location}</p><h3>{hotel.name}</h3>
      {!!hotel.facilities.length&&<p>{hotel.facilities.slice(0,5).join(' · ')}</p>}
      <p className="room-combination">{[...combination].map(([name,count])=>count+"x "+name).join(" + ")}</p>
      <p>{hotel.confirmation==='instant'?'Instant confirmation':'Hotel approval required'}{hotel.breakfast?' · Breakfast available':''}</p>
      <p>{hotel.free&&hotel.deadline?'Free cancellation before '+deadline.format(new Date(hotel.deadline))+' IST':
        hotel.cancellation==='non-refundable'?'Non-refundable':'Free cancellation window closed'}</p>
    </div>
    <div className="market-price">
      <p>{nights} night{nights===1?'':'s'} · {offer.rooms.length} room{offer.rooms.length===1?'':'s'}</p>
      <strong>{money(offer.total)}</strong><p>Includes tax</p><p>Advance {money(offer.advance)}</p>
      <Link className="choose-hotel" to={'/hotels/'+hotel.slug+'?'+next} state={{resultsSearch:params.toString()}} onClick={()=>rememberHotel(hotel.slug)}>See rooms</Link>
    </div>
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
    setDrawerOpen(false)
    update(next)
  }
  const drawer=useRef<HTMLDialogElement>(null)
  const [drawerOpen,setDrawerOpen]=useState(false)
  useLayoutEffect(()=>{
    if(!drawerOpen)return
    const dialog=drawer.current!
    dialog.showModal()
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{dialog.close();document.body.style.overflow=overflow}
  },[drawerOpen])
  const current=params.get('kind')
  const kinds=new Set([...(data?.kinds??[]),...(current?[current]:[])])
  const active=filterKeys.filter(k=>params.has(k)).length
  const fields=<form key={params.toString()} onSubmit={apply}>
        <fieldset><legend>Full stay price (₹)</legend><div className="price-filter">
          <label>Min<input name="min" type="number" min="0" step=".01" defaultValue={params.get('min')??''}/></label>
          <label>Max<input name="max" type="number" min="0" step=".01" defaultValue={params.get('max')??''}/></label>
        </div></fieldset>
        <label>Property type<select name="kind" key={[...kinds].join()} defaultValue={current??''}><option value="">All types</option>
          {[...kinds].map(k=><option key={k}>{k}</option>)}</select></label>
        {Object.entries(filters).map(([key,label])=><label className="check" key={key}>
          <input type="checkbox" name={key} value="1" defaultChecked={params.has(key)}/>{label}</label>)}
        <footer className="filter-actions"><button>Apply filters</button> <button type="button" className="reset" onClick={()=>apply()}>Clear</button></footer>
      </form>
  return <div className="market-results">
    <aside className="desktop-filters"><details open><summary>Filters{active?" ("+active+")":""}</summary>{fields}</details></aside>
    <button className="mobile-filters" onClick={()=>setDrawerOpen(true)}>Filters{active?" ("+active+")":""}</button>
    {drawerOpen&&<dialog className="filter-drawer" ref={drawer} aria-labelledby="filter-heading" onCancel={()=>setDrawerOpen(false)} onClick={e=>{if(e.target===e.currentTarget)setDrawerOpen(false)}}><div className="filter-content"><header><h2 id="filter-heading">Filters</h2><button type="button" aria-label="Close filters" onClick={()=>setDrawerOpen(false)}>Close</button></header>{fields}</div></dialog>}
    <section aria-label="Search results">
      <div className="result-line">
        <h2>Available stays</h2>
        <label>Sort by<select value={params.get('sort')??'relevance'} onChange={e=>{
          const next=new URLSearchParams(params)
          next.set('sort',e.target.value)
          update(next)
        }}><option value="relevance">Relevance</option><option value="low">Lowest price</option><option value="high">Highest price</option></select></label>
      </div>
      {query.isPending&&<p role="status">Checking rooms for every night…</p>}
      {query.isError&&<p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Retry</button></p>}
      {data&&<>
        <p role="status">{data.total||data.alternatives.length?(data.total+data.alternatives.length)+' '+(data.total+data.alternatives.length===1?'property':'properties')+' available for your stay':
          'No exact matches available'}</p>
        {[...data.hotels,...data.alternatives].map(h=><HotelCard key={h.slug} hotel={h} nights={nights}/>)}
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
  const address=(params.get('q')??'India').split(',').map(part=>part.trim()).filter(Boolean)
  const place=address.shift()??'India'
  const secondary=address.filter(part=>part.toLowerCase()!=='india').join(', ')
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
      {results?<div className="search-title"><h1>Find a Stay<span className="title-in"> in</span></h1><div className="destination-title min-w-0"><strong className="truncate" title={place}>{place}</strong>{secondary&&<small className="truncate" title={secondary}>{secondary}</small>}</div><Link to="/">Change destination</Link></div>:<div className="guest-hero"><h1>Where in<br/><em>India?</em></h1></div>}
      <HotelSearch key={'form-'+params.toString()} params={params} home={!results}/>
      {results&&params.has('q')&&<SearchResults key={'results-'+params.toString()} params={params}/>}
    </main>
  </div>
}
