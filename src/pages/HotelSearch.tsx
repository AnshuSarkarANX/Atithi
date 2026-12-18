import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { directory, type Suggestion } from '@/api/marketplace'
import { nextDay, propertyToday } from '@/lib/stay'

const recentKey='atithi.recent-hotels'
function recentHotels():string[] {
  try {
    const values=JSON.parse(localStorage.getItem(recentKey)??'[]')
    return Array.isArray(values)?values.filter(v=>typeof v==='string'&&/^[a-z0-9-]+$/.test(v)).slice(0,5):[]
  } catch {return []}
}
export function rememberHotel(slug:string) {
  try {localStorage.setItem(recentKey,JSON.stringify([slug,...recentHotels().filter(s=>s!==slug)].slice(0,5)))}
  catch { /* Search still works without device history. */ }
}
type Group={adults:string;ages:string}
function initialGroups(params:URLSearchParams):Group[] {
  try {
    const split=JSON.parse(params.get('split')??'null')
    if(Array.isArray(split)&&split.length) return split.map(g=>({adults:String(g.adults),ages:g.children.join(', ')}))
  } catch { /* Invalid shared links remain editable. */ }
  return [{adults:params.get('adults')??'2',ages:params.get('ages')??''}]
}

export default function HotelSearch({params,home}:{params:URLSearchParams;home:boolean}) {
  const navigate=useNavigate()
  const today=propertyToday()
  const [arrival,setArrival]=useState(params.get('check_in')||today)
  const [departure,setDeparture]=useState(params.get('check_out')||nextDay(today))
  const [q,setQ]=useState(params.get('q')??'')
  const [hotel,setHotel]=useState(params.get('hotel'))
  const [term,setTerm]=useState('')
  const [open,setOpen]=useState(false)
  const [active,setActive]=useState(-1)
  const [expanded,setExpanded]=useState(false)
  const [groups,setGroups]=useState(()=>initialGroups(params))
  const [manual,setManual]=useState(params.has('split'))
  const [rooms,setRooms]=useState(params.get('rooms')??'1')
  const [error,setError]=useState('')
  const [recent]=useState(recentHotels)
  const adults=groups.reduce((sum,g)=>sum+Number(g.adults),0)
  const count=manual?groups.length:Number(rooms)
  const children=groups.reduce((sum,g)=>sum+(g.ages.trim()?g.ages.split(',').length:0),0)
  const popular=useQuery({queryKey:['places',recent],queryFn:({signal})=>directory('',recent,signal),retry:false,enabled:home||open})
  useEffect(()=>{
    const id=setTimeout(()=>setTerm(q.trim()),220)
    return ()=>clearTimeout(id)
  },[q])
  const matches=useQuery({queryKey:['suggest',term],queryFn:({signal})=>directory(term,[],signal),enabled:open&&!!term,retry:false})
  const list=term?matches:popular
  const options=term===q.trim()?list.data?.suggestions??[]:[]
  function choose(option:Suggestion) {
    setQ(option.slug?option.name:option.label)
    setHotel(option.slug)
    setOpen(false)
    setActive(-1)
    setError('')
  }
  function update(i:number,fields:Partial<Group>) {
    setGroups(prev=>prev.map((g,n)=>n===i?{...g,...fields}:g))
  }
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if(!q.trim()) return setError('Enter a city, locality or hotel.')
    if(arrival<today||departure<=arrival) return setError('Choose a future checkout after check-in.')
    const split=groups.map(g=>({adults:Number(g.adults),children:g.ages.trim()?g.ages.split(',').map(v=>/^\d{1,2}$/.test(v.trim())?Number(v):-1):[]}))
    if(!Number.isSafeInteger(count)||count<1||adults<count||split.some(g=>!Number.isSafeInteger(g.adults)||g.adults<1||
      g.children.some(age=>age<0||age>17))) {
      setExpanded(true)
      return setError('Each room needs at least one adult. Enter child ages from 0 to 17, separated by commas.')
    }
    const next=new URLSearchParams({q:q.trim(),check_in:arrival,check_out:departure,adults:String(adults),rooms:String(count)})
    if(!home&&q.trim()===params.get('q')) {
      for(const key of ['min','max','kind','wifi','ac','parking','restaurant','breakfast','free','instant','sort']) {
        if(params.has(key)) next.set(key,params.get(key)!)
      }
    }
    if(hotel) next.set('hotel',hotel)
    if(children) next.set('ages',split.flatMap(g=>g.children).join(','))
    if(manual) next.set('split',JSON.stringify(split))
    setExpanded(false)
    setError('')
    navigate('/search?'+next)
  }
  return <section className="guest-search-section" aria-label="Search hotels">
    <form onSubmit={submit}>
      <div className="market-fields">
        <div className="destination" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}>
          <label htmlFor="destination">Destination</label>
          <input id="destination" placeholder="City, locality or hotel" type="search" required autoComplete="off" maxLength={500} title={q}
            role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls="destinations"
            aria-activedescendant={open&&options[active]?'place-'+active:undefined}
            value={q} onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)}
            onChange={e=>{setQ(e.target.value);setHotel(null);setOpen(true);setActive(-1)}}
            onKeyDown={e=>{
              if(e.key==='Escape') {setOpen(false);setActive(-1)}
              if(e.key==='ArrowDown'||e.key==='ArrowUp'){
                e.preventDefault()
                setOpen(true)
                const next=e.key==='ArrowDown'?Math.min(active+1,options.length-1):Math.max(active-1,0)
                setActive(next)
                document.getElementById('place-'+next)?.scrollIntoView({block:'nearest'})
              }
              if(open&&e.key==='Enter'&&options[active]) {e.preventDefault();choose(options[active])}
            }}/>
          {open&&<div className="places" id="destinations" role="listbox" aria-label="Destinations in India">
            {options.map((option,i)=><div role="option" id={'place-'+i} key={option.slug??option.label} aria-selected={i===active}
              onMouseDown={e=>e.preventDefault()} onClick={()=>choose(option)}>{option.label}
              {option.slug&&<small>Hotel</small>}</div>)}
            {!options.length&&<p>{list.isError?'Suggestions unavailable. Search by name.':list.isFetching||term!==q.trim()?'Looking up places…':'No suggestions. Try searching by name.'}</p>}
          </div>}
        </div>
        <label>Check-in<input type="date" required min={today} value={arrival} onChange={e=>{
          setArrival(e.target.value)
          if(departure<=e.target.value) setDeparture(nextDay(e.target.value))
        }}/></label>
        <label>Check-out<input type="date" required min={nextDay(arrival)} value={departure} onChange={e=>setDeparture(e.target.value)}/></label>
        <div className="party"><span>Guests and rooms</span>
          <button type="button" aria-expanded={expanded} aria-controls="party-fields" onClick={()=>setExpanded(!expanded)}>
            {adults} adult{adults===1?'':'s'}{children?' · '+children+' child'+(children===1?'':'ren'):''} · {count} room{count===1?'':'s'}</button></div>
        <button type="submit">Search</button>
      </div>
      {expanded&&<div className="party-fields" id="party-fields">
        <label className="check"><input type="checkbox" checked={manual} onChange={e=>{
          if(e.target.checked) {
            const n=Number(rooms)
            if(!Number.isSafeInteger(n)||n<1||n>adults) return setError('Enter at least one adult per room before splitting guests.')
            if(n>100) return setError('For more than 100 rooms, use automatic allocation.')
            setGroups(Array.from({length:n},(_,i)=>({adults:String(Math.floor(adults/n)+(i<adults%n?1:0)),ages:i?'':groups[0].ages})))
          } else {
            setRooms(String(groups.length))
            setGroups([{adults:String(adults),ages:groups.map(g=>g.ages).filter(Boolean).join(',')}])
          }
          setError('')
          setManual(e.target.checked)
        }}/>Specify guests per room</label>
        {groups.map((group,i)=><div className="party-row" key={i}>
          <label>{manual?'Room '+(i+1)+' · Adults':'Adults'}<input type="number" min={1} required value={group.adults} onChange={e=>update(i,{adults:e.target.value})}/></label>
          {!manual&&<label>Rooms<input type="number" required min={1} value={rooms} onChange={e=>setRooms(e.target.value)}/></label>}
          <label>Child ages (optional)<input placeholder="e.g. 4, 10" value={group.ages} onChange={e=>update(i,{ages:e.target.value})}/></label>
        </div>)}
        {manual&&<><button type="button" onClick={()=>setGroups([...groups,{adults:'1',ages:''}])}>Add room</button>
          {groups.length>1&&<button type="button" onClick={()=>setGroups(groups.slice(0,-1))}>Remove last room</button>}</>}
        <button type="button" onClick={()=>setExpanded(false)}>Done</button>
      </div>}
      {error&&<p role="alert">{error}</p>}
    </form>
    {home&&popular.data&&<div className="quick-places">
      <div><strong>Popular destinations</strong>{popular.data.suggestions.slice(0,5).map(p=><button key={p.label} onClick={()=>choose(p)}>{p.name}</button>)}</div>
      {!!popular.data.recent.length&&<div><strong>Recently viewed</strong>{popular.data.recent.map(p=><button key={p.slug} onClick={()=>choose(p)}>{p.name}</button>)}</div>}
    </div>}
  </section>
}
