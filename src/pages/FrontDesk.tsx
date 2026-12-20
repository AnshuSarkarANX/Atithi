import { useRef,useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Link,useSearchParams } from 'react-router-dom'
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { desk,type Desk,type DeskRoom,type DeskStay } from '@/api/frontDesk'
import { nextDay } from '@/lib/stay'
import { rupees } from './MealPicker'
import '../styles/team.css'
import '../styles/frontDesk.css'

type Access={session:Session;hotel:string}
const money=(value:string)=>rupees.format(Number(value))
const label=(v:string)=>v.replaceAll('_',' ')
const time=(date:string)=>new Date(date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST'
const sources={online:'Online',walk_in:'Walk-in',phone:'Phone',external:'External'}
const field=(form:FormData,key:string)=>String(form.get(key)??'').trim()

export function useDeskAction({session,hotel}:Access){
  const cache=useQueryClient()
  const previous=useRef({payload:'',request:''})
  return useMutation({
    retry:false,
    mutationFn:({op,args}:{op:string;args:Record<string,unknown>})=>{
      const payload=JSON.stringify({op,args})
      if(previous.current.payload!==payload)previous.current={payload,request:crypto.randomUUID()}
      return desk<{id:string}>(session.access_token,hotel,op,{...args,request:previous.current.request})
    },
    onSuccess:()=>{
      previous.current={payload:'',request:''}
      toast.success('Front desk updated.')
    },
    onSettled:()=>Promise.all(['front-desk','property-team','payment-ledger','my-bookings'].map(k=>
      cache.invalidateQueries({queryKey:[k,session.user.id]}))),
  })
}

export function NewStay({access,today,close,start=today,unit}:{access:Access;today:string;close:()=>void;start?:string;unit?:string}){
  const [source,setSource]=useState(start===today?'walk_in':'phone')
  const [arrival,setArrival]=useState(start)
  const [departure,setDeparture]=useState(nextDay(start))
  const [chosen,setChosen]=useState<string[]>(unit?[unit]:[])
  const change=useDeskAction(access)
  const valid=arrival>=today&&departure>arrival
  const rooms=useQuery({
    queryKey:['front-desk',access.session.user.id,access.hotel,arrival,departure],
    queryFn:({signal})=>desk<Desk>(access.session.access_token,access.hotel,'read',{arrival,departure},signal),
    enabled:valid,retry:false,gcTime:0,
  })
  const units=rooms.data?.units??[]
  const unavailable=chosen.some(id=>!units.some(u=>u.id===id))
  return <section><h2>New stay</h2>
    <form onSubmit={e=>{
      e.preventDefault()
      const f=new FormData(e.currentTarget)
      const lines=chosen.map(unit=>({unit,adults:Number(f.get(unit+'adults')),children:Number(f.get(unit+'children')),price:field(f,unit+'price')}))
      change.mutate({op:'create',args:{source,arrival,departure,name:field(f,'name'),phone:field(f,'phone'),rooms:lines}},{onSuccess:close})
    }}>
      <fieldset disabled={change.isPending}>
        <div className="desk-fields">
          <label>Source<select value={source} onChange={e=>{
            setSource(e.target.value)
            if(e.target.value==='walk_in'){setArrival(today);setChosen([])}
          }}>{Object.entries(sources).filter(([k])=>k!=='online').map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <label>Guest name<input name="name" maxLength={150} required/></label>
          <label>Phone (+91)<input name="phone" type="tel" pattern="[0-9]{10}" required/></label>
          <label>Arrival<input type="date" min={today} required value={arrival} disabled={source==='walk_in'}
            onChange={e=>{setArrival(e.target.value);setChosen([])}}/></label>
          <label>Departure<input type="date" required value={departure} min={arrival?nextDay(arrival):today}
            onChange={e=>{setDeparture(e.target.value);setChosen([])}}/></label>
        </div>
        <h3>Available rooms</h3>
        {!valid?<p role="alert">Departure must follow arrival.</p>:rooms.isError?
          <p role="alert">{rooms.error.message} <button type="button" onClick={()=>void rooms.refetch()}>Retry</button></p>:
          rooms.isPending?<p role="status">Checking rooms…</p>:!units.length?<p>No free rooms for these dates.</p>:
          units.map(u=><div key={u.id} className="desk-unit">
            <label className="desk-check"><input type="checkbox" checked={chosen.includes(u.id)}
              onChange={e=>setChosen(e.target.checked?[...chosen,u.id]:chosen.filter(id=>id!==u.id))}/>
              {u.number} · {u.name} · Sleeps {u.capacity} · {money(u.price)}</label>
            {chosen.includes(u.id)&&<div className="desk-fields">
              <label>Adults<input name={u.id+'adults'} type="number" min={1} max={u.capacity} required defaultValue={1}/></label>
              <label>Children<input name={u.id+'children'} type="number" min={0} max={u.capacity-1} required defaultValue={0}/></label>
              <label>Agreed stay total (₹)<input name={u.id+'price'} required type="number" min="0" step="0.01" defaultValue={u.price}/></label>
            </div>}
          </div>)}
        {unavailable&&<p role="alert">Selection changed. <button type="button" onClick={()=>setChosen(chosen.filter(id=>units.some(u=>u.id===id)))}>Remove unavailable rooms</button></p>}
        {change.isError&&<p role="alert">{change.error.message}</p>}
        <div className="team-controls">
          <button disabled={!valid||!chosen.length||rooms.isError||unavailable||rooms.isFetching}>{source==='walk_in'?'Check in now':'Confirm stay'}</button>
          <button className="secondary" type="button" onClick={close}>Close</button>
        </div>
      </fieldset>
    </form>
  </section>
}

type Context={access:Access;data:Desk;stay:DeskStay}
function RoomAction({room,stay,data,access}:Context & {room:DeskRoom}){
  const change=useDeskAction(access)
  const [op,setOp]=useState('')
  const live=room.state==='in house'
  const canArrive=stay.arrival<=data.today&&stay.departure>data.today
  const canEdit=live||(room.state==='reserved'&&stay.arrival<=data.today&&['confirmed','checked_in','partially_completed'].includes(stay.status))
  const final=stay.rooms.filter(r=>['in house','reserved'].includes(r.state)).length===1
  const exception=op!=='arrive'&&final&&Number(stay.due)>0&&(op==='depart'||stay.rooms.some(r=>r.departed))
  return <div className="desk-unit">
    <strong>{room.number?'Room '+room.number:'Room '+room.line} · {room.type} · {room.state}</strong>
    {room.overdue&&<strong className="desk-warning"> · Overdue departure</strong>}
    <p>Adults {room.adults} · Children {room.children}</p>
    {room.arrived&&<p>Arrived {time(room.arrived)}</p>}
    {room.departed&&<p>Departed {time(room.departed)}</p>}
    {canEdit&&(!op?<div className="team-controls">
      {live?<button onClick={()=>setOp('depart')}>Check out</button>:<>
        {canArrive&&<button onClick={()=>setOp('arrive')}>Check in</button>}
        <button className="secondary" onClick={()=>setOp('no_show')}>No-show</button>
      </>}
    </div>:<form onSubmit={e=>{
      e.preventDefault()
      const f=new FormData(e.currentTarget)
      const fields=op==='arrive'?{adults:Number(f.get('adults')),children:Number(f.get('children'))}:{reason:field(f,'reason')}
      const expected=op==='depart'?{}:{expectedRoom:room.number}
      change.mutate({op,args:{id:stay.id,line:room.line,...expected,...fields}},{onSuccess:()=>setOp('')})
    }}>
      <fieldset disabled={change.isPending}>
        {op==='arrive'?<div className="desk-fields">
          <label>Actual adults<input type="number" name="adults" required min={1} max={room.capacity} defaultValue={room.adults}/></label>
          <label>Actual children<input type="number" name="children" required min={0} max={room.capacity-1} defaultValue={room.children}/></label>
        </div>:<>
          <p>Release room {room.number}? Booking balance {money(stay.due)}.</p>
          {exception&&(data.role==='receptionist'?<p>Record payment or ask a manager to approve the balance.</p>:
            <label>Reason for outstanding balance<input name="reason" required maxLength={500}/></label>)}
        </>}
        {change.isError&&<p role="alert">{change.error.message}</p>}
        <div className="team-controls"><button disabled={exception&&data.role==='receptionist'}>Confirm {op==='arrive'?'check-in':op==='depart'?'checkout':'no-show'}</button>
          <button className="secondary" type="button" onClick={()=>{setOp('');change.reset()}}>Back</button></div>
      </fieldset>
    </form>)}
  </div>
}

export function StayCard(props:Context){
  const {stay,access}=props
  const change=useDeskAction(access)
  const billable=['confirmed','checked_in','partially_completed','completed'].includes(stay.status)
  return <section>
    <div className="team-line"><h2>{stay.name}</h2><strong>{label(stay.status)} · {label(stay.source)}</strong></div>
    <p>{stay.arrival} to {stay.departure} · +91 {stay.phone}</p>
    <p>Reference · {stay.id}</p>
    {stay.requests&&<p>Requests · {stay.requests}</p>}
    {stay.rooms.map(r=><RoomAction key={r.line+'-'+r.number} room={r} {...props}/>)}
    <p>Agreed total {money(stay.total)} · Online paid {money(stay.paid)}</p>
    {stay.refund!=='none'&&<p>Refund {stay.refund}</p>}
    {billable&&<strong>Outstanding {money(stay.due)}</strong>}
    {billable&&Number(stay.due)>0&&<form onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget
      const f=new FormData(form)
      change.mutate({op:'receipt',args:{id:stay.id,amount:field(f,'amount'),method:field(f,'method')}},{onSuccess:()=>form.reset()})
    }}>
      <fieldset className="team-controls" disabled={change.isPending}>
        <label>Received (₹)<input type="number" name="amount" required step="0.01" min="0.01" max={stay.due}/></label>
        <label>Method<select name="method"><option value="cash">Cash</option><option value="upi">UPI</option>
          <option value="card">Card</option><option value="bank">Bank transfer</option></select></label>
        <button>Record receipt</button>
      </fieldset>
      {change.isError&&<p role="alert">{change.error.message}</p>}
    </form>}
    {!!stay.history.length&&<details><summary>Desk activity and receipts</summary>
      {stay.history.map((h,i)=><p key={i}>{time(h.at)} · {label(h.action)}
        {h.line&&' · Room '+(stay.rooms.find(r=>r.line===h.line)?.number??h.line)}
        {h.method&&' · '+h.method.toUpperCase()+' '+money(h.amount)}{h.reason&&' · '+h.reason}</p>)}
    </details>}
  </section>
}

export default function FrontDesk(access:Access){
  const {session,hotel}=access
  const [creating,setCreating]=useState(false)
  const [params]=useSearchParams()
  const [term,setTerm]=useState(()=>params.get('booking')??'')
  const [status,setStatus]=useState('')
  const [source,setSource]=useState('')
  const [arrival,setArrival]=useState('')
  const [departure,setDeparture]=useState('')
  const query=useQuery({
    queryKey:['front-desk',session.user.id,hotel],
    queryFn:({signal})=>desk<Desk>(session.access_token,hotel,'read',{},signal),
    gcTime:0,retry:false,refetchInterval:30000,
  })
  const back=<Link to={'/partner/'+hotel+'/dashboard'}>Back to dashboard</Link>
  if(query.isPending)return <p role="status">Loading stays…</p>
  if(query.isError)return <div>{back}<p role="alert">{query.error.message}</p><button onClick={()=>void query.refetch()}>Retry</button></div>
  const data=query.data
  const rows=data.bookings.filter(b=>(!arrival||arrival===b.arrival)&&(!departure||departure===b.departure)&&
    (!status||b.status===status)&&(!source||b.source===source)&&
    [b.name,b.phone,b.id,...b.rooms.map(r=>r.number)].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
  if(params.has('directory')){
    const visits=rows.filter(b=>['confirmed','checked_in','partially_completed','completed','no_show'].includes(b.status))
    return <div className="team front-desk">{back} · <Link to={'/partner/'+hotel+'/front-desk'}>All stays</Link>
      <h2>{data.name} · Guest directory</h2>
      <label>Guest, phone, room or reference<input type="search" value={term} onChange={e=>setTerm(e.target.value)}/></label>
      <p>One entry per stay. Search a phone number to compare visits.</p>
      {!visits.length&&<p role="status">No matching guests.</p>}
      {visits.map(b=>{
        const present=b.rooms.filter(r=>r.state==='in house').map(r=>r.number)
        return <div className="team-line" key={b.id}><div>
          <strong>{b.name} · +91 {b.phone}</strong>
          <p>{b.arrival} to {b.departure} · {label(b.status)}</p>
          {!!present.length&&<p>Current rooms · {present.join(', ')}</p>}
          {b.status!=='no_show'&&<p>Outstanding · {money(b.due)}</p>}
        </div><Link to={'/partner/'+hotel+'/front-desk?booking='+b.id}>View stay</Link></div>
      })}
    </div>
  }
  const overdue=data.bookings.flatMap(b=>b.rooms).filter(r=>r.overdue)
  return <div className="team front-desk">
    {back} · <Link to={'/partner/'+hotel+'/calendar'}>Room calendar</Link>
    <div className="team-line"><h2>{data.name}</h2>
      <button onClick={()=>setCreating(!creating)}>{creating?'Back to stays':'New stay'}</button>
    </div>
    <div className="desk-totals" role="status"><strong>{data.occupied} {data.occupied===1?'room':'rooms'} occupied</strong><strong>{data.present} {data.present===1?'guest':'guests'} present</strong>
      <span>{data.today} IST</span></div>
    {!!overdue.length&&<p className="desk-warning">Overdue departures · {overdue.map(r=>r.number).join(', ')}</p>}
    {creating?<NewStay access={access} today={data.today} close={()=>{setCreating(false);setTerm('');setStatus('');setArrival('');setDeparture('');setSource('')}}/>:<>
      <div className="desk-fields desk-filters">
        <label>Guest, phone, room or reference<input type="search" value={term} onChange={e=>setTerm(e.target.value)}/></label>
        <label>Source<select value={source} onChange={e=>setSource(e.target.value)}><option value="">All sources</option>
          {Object.entries(sources).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>
          {Array.from(new Set(data.bookings.map(b=>b.status))).map(k=><option key={k} value={k}>{label(k)}</option>)}</select></label>
        <label>Arrival<input type="date" value={arrival} onChange={e=>setArrival(e.target.value)}/></label>
        <label>Departure<input type="date" value={departure} onChange={e=>setDeparture(e.target.value)}/></label>
        <button className="secondary" onClick={()=>{setTerm('');setStatus('');setSource('');setArrival('');setDeparture('')}}>Clear filters</button>
      </div>
      {!rows.length&&<p role="status">{data.bookings.length?'No matching stays.':'No stays yet. Add a walk-in or future booking.'}</p>}
      {rows.map(stay=><StayCard key={stay.id} stay={stay} data={data} access={access}/>)}
    </>}
  </div>
}
