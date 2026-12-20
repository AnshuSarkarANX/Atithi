import {useLayoutEffect,useRef,useState} from 'react'
import {Link} from 'react-router-dom'
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query'
import type {Session} from '@supabase/supabase-js'
import {toast} from 'sonner'
import {desk,type Desk} from '@/api/frontDesk'
import {rates} from '@/api/rates'
import {propertyToday,nextDay} from '@/lib/stay'
import {NewStay,StayCard,useDeskAction} from './FrontDesk'
import '../styles/calendar.css'

type Access={session:Session;hotel:string}
type Span={id:string|null;line:number|null;guest:string|null;state:string;start:string;end:string}
type Unit={id:string;number:string;name:string;type:string;active:boolean;events:Span[]}
type Board={name:string;today:string;role:string;rooms:Unit[]}
type Picked={room:Unit;day:string;event?:Span}
const shift=(date:string,n:number)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10)
const label=(date:string)=>new Date(date).toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})
const within=(day:string,item:Span)=>item.start<=day&&day<item.end

function StayDetails({access,board,room,event,close}:Picked & {access:Access;board:Board;event:Span;close:()=>void}){
  const {session,hotel}=access
  const move=useDeskAction(access)
  const arrival=event.start<board.today?board.today:event.start
  const departure=event.end>arrival?event.end:nextDay(arrival)
  const query=useQuery({
    queryKey:['front-desk',session.user.id,hotel,arrival,departure],
    queryFn:({signal})=>desk<Desk>(session.access_token,hotel,'read',{arrival,departure},signal),
    retry:false,gcTime:0,refetchInterval:30000,
  })
  if(query.isPending)return <p role="status">Loading booking…</p>
  if(query.isError)return <p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Retry</button></p>
  const data=query.data
  const stay=data.bookings.find(b=>b.id===event.id)
  const line=stay?.rooms.find(r=>r.line===event.line)
  if(!stay||!line||line.number!==room.number)return <p role="alert">Assignment changed. Reopen from calendar.</p>
  const targets=data.units.filter(u=>board.rooms.some(r=>r.id===u.id&&r.type===room.type))
  return <>
    {line.state==='reserved'&&['confirmed','checked_in','partially_completed'].includes(stay.status)&&stay.departure>board.today&&
      (targets.length?<form onSubmit={e=>{
        e.preventDefault()
        const target=new FormData(e.currentTarget).get('target')
        move.mutate({op:'move',args:{id:stay.id,line:line.line,from:room.id,target}},{onSuccess:close})
      }}><fieldset className="team-controls" disabled={move.isPending}>
        <label>Move room {room.number} to<select required name="target" defaultValue="">
          <option value="">Choose another {room.name}</option>
          {targets.map(u=><option key={u.id} value={u.id}>{u.number} · {u.name}</option>)}
        </select></label>
        <button>Move room</button></fieldset></form>:<p>No other {room.name} available for this stay.</p>)}
    {move.isError&&<p role="alert">{move.error.message}</p>}
    <StayCard access={access} data={data} stay={stay}/>
  </>
}

function Drawer({access,board,pick,close}:{access:Access;board:Board;pick:Picked;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const {room,day,event}=pick
  const {session,hotel}=access
  const cache=useQueryClient()
  const [creating,setCreating]=useState(false)
  // Close before React detaches the dialog so the browser restores trigger focus.
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  const block=useMutation({
    mutationFn:(departure:string)=>rates(session.access_token,hotel,{action:'maintenance',arrival:day,departure,target:room.id}),
    onSuccess:()=>{toast.success('Room blocked.');close()},
    onSettled:()=>Promise.all(['front-desk','property-rates','property-team','availability'].map(key=>cache.invalidateQueries({queryKey:[key]}))),
    retry:false,
  })
  return <dialog className="room-drawer front-desk" ref={dialog} aria-labelledby="room-heading" onCancel={close}>
    <div className="team-line"><h2 id="room-heading">Room {room.number}</h2><button className="secondary" onClick={close}>Close</button></div>
    <p>{room.name} · {event?event.state+' · '+label(event.start)+' to '+label(event.end):label(day)}</p>
    {event?event.id?<StayDetails {...pick} event={event} access={access} board={board} close={close}/>:
      ['Maintenance','Closed'].includes(event.state)?board.role!=='receptionist'&&<Link to={'/partner/'+hotel+'/rates'}>Manage blocks</Link>:
        <p>Legacy booking. Use original booking controls.</p>:
      creating?<NewStay access={access} today={board.today} start={day} unit={room.id} close={close}/>:
      <><div className="team-controls"><button onClick={()=>setCreating(true)}>New stay</button></div>
        {board.role!=='receptionist'&&<form onSubmit={e=>{
          e.preventDefault()
          block.mutate(String(new FormData(e.currentTarget).get('end')))
        }}>
          <fieldset disabled={block.isPending} className="team-controls">
            <label>Maintenance until (excluded)<input type="date" required name="end" min={nextDay(day)} defaultValue={nextDay(day)}/></label>
            <button className="secondary">Block room</button>
          </fieldset>
          {block.isError&&<p role="alert">{block.error.message}</p>}
        </form>}</>}
  </dialog>
}

export default function Calendar(access:Access){
  const {session,hotel}=access
  const [start,setStart]=useState(()=>propertyToday())
  const [days,setDays]=useState(()=>window.matchMedia('(max-width: 640px)').matches?1:7)
  const [type,setType]=useState('')
  const [pick,setPick]=useState<Picked>()
  const valid=/^\d{4}-\d\d-\d\d$/.test(start)&&start>='0001-01-01'&&start<='9999-11-30'
  const dates=valid?Array.from({length:days},(_,i)=>shift(start,i)):[]
  const query=useQuery({
    queryKey:['front-desk',session.user.id,hotel,'calendar',start,days],
    queryFn:({signal})=>desk<Board>(session.access_token,hotel,'calendar',{arrival:start,departure:shift(start,days)},signal),
    enabled:valid,gcTime:0,retry:false,refetchInterval:30000,
  })
  const board=query.isError?undefined:query.data
  const rooms=board?.rooms.filter(r=>!type||r.type===type)??[]
  const types=new Map(board?.rooms.map(r=>[r.type,r.name]))
  const base='/partner/'+hotel
  return <div className="team room-calendar">
    <nav><Link to={base+'/dashboard'}>Back to dashboard</Link> · <Link to={base+'/front-desk'}>Front desk</Link></nav>
    <h2>{board?.name}</h2>
    <div className="calendar-tools">
      <label>Room type<select value={type} onChange={e=>setType(e.target.value)}>
        <option value="">All types</option>{Array.from(types,([key,name])=><option key={key} value={key}>{name}</option>)}
      </select></label>
      <label>Start date (IST)<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>View<select value={days} onChange={e=>setDays(Number(e.target.value))}>
        {[1,7,14,30].map(n=><option key={n} value={n}>{n===1?'Day list':n+' days'}</option>)}
      </select></label>
      <div><button disabled={!valid} aria-label="Previous dates" onClick={()=>setStart(shift(start,-days))}>‹</button>
        <button onClick={()=>setStart(propertyToday())}>Today</button>
        <button disabled={!valid} aria-label="Next dates" onClick={()=>setStart(shift(start,days))}>›</button></div>
    </div>
    {!valid?<p role="alert">Choose a valid start date.</p>:query.isPending?<p role="status">Loading rooms…</p>:
      query.isError?<p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Retry</button></p>:
      board&&!rooms.length?<p role="status">{type?'No matching rooms.':'No rooms added yet.'}</p>:
      board&&<div key={start+days} className="room-scroll" role="region" aria-label="Room availability" tabIndex={0}>
        <table className={days===1?'day-list':''}>
          <thead><tr><th scope="col">Room</th>{dates.map(day=><th scope="col" key={day} aria-current={day===board.today?'date':undefined}>{label(day)}</th>)}</tr></thead>
          <tbody>{rooms.map(room=><tr key={room.id}><th scope="row">{room.number}<small>{room.name}</small></th>
            {dates.map(day=>{
              const items=room.events.filter(item=>within(day,item))
              const free=room.active&&items.every(item=>item.state==='Completed')
              return <td key={day}>
                {items.map((item,i)=><button key={i} data-state={item.state} onClick={()=>setPick({room,day,event:item})}
                  aria-label={[room.number,label(day),item.state,item.guest].join(' ').trim()}>
                  {item.state}{item.guest&&<small>{item.guest}</small>}</button>)}
                {free&&(day>=board.today?<button className="vacant" aria-label={room.number+' '+label(day)+' Available'}
                  onClick={()=>setPick({room,day})}>Available</button>:!items.length&&'Available')}
                {!room.active&&<small>Inactive</small>}
              </td>
            })}
          </tr>)}</tbody>
        </table>
      </div>}
    {pick&&board&&<Drawer access={access} board={board} pick={pick} close={()=>setPick(undefined)}/>}
  </div>
}
