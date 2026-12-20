import {useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {Link} from 'react-router-dom'
import {useMutation,useQuery} from '@tanstack/react-query'
import {operations,type Statement} from '@/api/operations'
import {propertyToday} from '@/lib/stay'
import '../styles/team.css'
import '../styles/operations.css'

const money=(value:string|null)=>{
  if(value===null)return 'Unavailable'
  const [whole,fraction='00']=value.split('.')
  return '₹'+BigInt(whole).toLocaleString('en-IN')+'.'+fraction.padEnd(2,'0')
}
const label=(s:string)=>s.replaceAll('_',' ')

export default function Reports({session,hotel}:{session:Session;hotel:string}){
  const today=propertyToday()
  const [period,setPeriod]=useState({start:today.slice(0,8)+'01',end:today})
  const [invalid,setInvalid]=useState(false)
  const query=useQuery({
    queryKey:['operations',session.user.id,hotel,period],gcTime:0,retry:false,
    queryFn:({signal})=>operations<Statement>(session.access_token,'report',{hotel,...period},signal),
  })
  const download=useMutation({
    mutationFn:async()=>{
      const {csv}=await operations<{csv:string}>(session.access_token,'export',{hotel,...period})
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
      const a=document.createElement('a')
      a.href=url
      a.download='atithi-'+hotel+'-'+period.start+'-'+period.end+'.csv'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
    },retry:false,
  })
  const data=query.isSuccess&&query.data.hotel===hotel?query.data:null
  const base='/partner/'+hotel
  return <div className="team ops">
    <Link to={base+'/dashboard'}>Back to dashboard</Link>
    <div className="team-line"><h2>{data?.name}</h2>
      {data&&<button className="secondary" disabled={download.isPending} onClick={()=>download.mutate()}>
        {download.isPending?'Preparing CSV…':'Export ledger CSV'}</button>}</div>
    <form onSubmit={e=>{
      e.preventDefault()
      const f=new FormData(e.currentTarget)
      const start=String(f.get('start')),end=String(f.get('end'))
      if(end<start||Date.parse(end)-Date.parse(start)>365*86400000){setInvalid(true);return}
      setInvalid(false)
      download.reset()
      if(start===period.start&&end===period.end)void query.refetch()
      else setPeriod({start,end})
    }}>
      <fieldset className="team-controls" disabled={download.isPending}>
        <label>From<input name="start" type="date" required defaultValue={period.start}/></label>
        <label>Through<input name="end" type="date" required defaultValue={period.end}/></label>
        <button>Run report</button>
      </fieldset>
    </form>
    {invalid&&<p role="alert">Choose one to 366 days in chronological order.</p>}
    {download.isError&&<p role="alert">{download.error.message}</p>}
    {query.isPending?<p role="status">Calculating stay nights and payments…</p>:!data?
      <p role="alert">{query.error?.message??'Hotel details unavailable.'} <button onClick={()=>void query.refetch()}>Retry</button></p>:<>
      <p className="ops-period">{data.start} through {data.end} · IST · Marketplace and front desk</p>
      <h2>Room performance</h2>
      <p>Past nights use recorded stays. Forecast includes today and confirmed future nights. Room revenue excludes meals.</p>
      {data.performance.map(row=><div key={row.basis} className="ops-band">
        <div><small>{row.basis} occupancy</small><strong>{row.occupancy===null?'Unavailable':row.occupancy+'%'}</strong>
          <small>{row.used} of {row.capacity} room nights</small></div>
        <div><small>Room revenue</small><strong>{money(row.revenue)}</strong></div>
        <div><small>Average daily rate</small><strong>{money(row.adr)}</strong></div>
        <div><small>Revenue per available room</small><strong>{money(row.revpar)}</strong></div>
      </div>)}
      <details><summary>Room nights by source and type</summary>
        {!data.mix.length&&<p>No room nights in this range.</p>}
        {data.mix.map((m,i)=><div className="team-line" key={i}><span>{label(m.source)} · {m.room_type}</span>
          <span>{m.nights} room nights · {money(m.revenue)}</span></div>)}
      </details>
      <h2>Arrival ledger</h2>
      <p>All payments and refunds for stays starting in the selected dates. Net receipts deduct processed refunds only.</p>
      <dl className="ops-stats">
        <div><dt>Online advances</dt><dd>{money(data.totals.advance)}</dd></div>
        <div><dt>Offline receipts</dt><dd>{money(data.totals.offline)}</dd></div>
        <div><dt>Refunded</dt><dd>{money(data.totals.refunded)}</dd></div>
        <div><dt>Net receipts</dt><dd>{money(data.totals.net)}</dd></div>
        <div><dt>Outstanding</dt><dd>{money(data.totals.due)}</dd></div>
        <div><dt>Failed payments</dt><dd>{data.totals.failures}</dd></div>
        <div><dt>Cancelled bookings</dt><dd>{data.totals.cancelled}</dd></div>
        <div><dt>No-show rooms</dt><dd>{data.totals.no_shows}</dd></div>
      </dl>
      {!data.rows.length&&<p role="status">No bookings start in these dates.</p>}
      {data.rows.map(row=><details key={row.id}>
        <summary>{row.arrival} · {label(row.source)} · {label(row.status)} · {row.id.slice(0,8)}</summary>
        <p>{row.types} · Agreed {money(row.total)} · Due {money(row.due)}</p>
        <p>Advance {money(row.advance)} · Offline {money(row.offline)} · Refund {row.refund_state} {money(row.refunded)}</p>
        <p>{row.failures} failed payments · {row.no_shows} no-show rooms</p>
        <Link to={base+'/front-desk?booking='+row.id}>View booking</Link>
      </details>)}
    </>}
  </div>
}
