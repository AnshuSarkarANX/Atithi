import { useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query'
import { pay,payments,type LedgerRow,type PaymentInfo,type Preview } from '@/api/payments'
import { rupees } from './MealPicker'

const money=(v:string)=>rupees.format(Number(v))
const time=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST'

function History({row}:{row:PaymentInfo}){
  return <>
    {row.status==='awaiting_approval'&&row.decision_by&&<p>Hotel decision due {time(row.decision_by)}</p>}
    {row.reason&&<p>Reason · {row.reason}</p>}
    {row.refund!=='none'&&<p role="status">Refund {row.refund==='failed'?'needs review':row.refund}</p>}
    {row.events.length>0&&<details><summary>Payment and booking history</summary>
      {row.events.map(event=><p key={event.kind}>{event.kind.replaceAll('_',' ')} · {time(event.at)}
        {Number(event.amount)>0&&' · '+money(event.amount)}</p>)}
    </details>}
  </>
}

function useAction(session:Session){
  const cache=useQueryClient()
  return useMutation({
    mutationFn:async(body:Record<string,unknown>)=>{
      if(body.action==='pay')return pay(session.access_token,String(body.id))
      return payments<Preview & {verified?:boolean}>(session.access_token,body)
    },
    onSettled:async(_data,_error,body)=>{
      if(body.action==='preview')return
      await Promise.all(['my-bookings','property-team','payment-ledger'].map(key=>
        cache.invalidateQueries({queryKey:[key,session.user.id]})))
    },
  })
}

export function GuestPayment({row,session,advance,deadline}:{
  row:PaymentInfo;session:Session;advance:string;deadline:string|null
}){
  const action=useAction(session)
  const preview=action.variables?.action==='preview'&&action.data
  const busy=action.isPending
  const run=(name:string)=>action.mutate({id:row.id,action:name,...(name==='cancel'?{preview}:{})})
  return <>
    {row.paid_at&&<p><strong>Advance paid · {money(advance)}</strong></p>}
    <History row={row}/>
    {action.isError&&<p role="alert">{action.error.message}</p>}
    {busy&&<p role="status">Checking booking…</p>}
    {action.data?.verified===false&&row.status==='held'&&<p role="status">No capture verified yet. Check again if you completed payment.</p>}
    {['held','awaiting_approval','confirmed'].includes(row.status)&&
      (preview?<div>
        <p>Cancel all rooms? Refund {money(preview.refund)}.</p>
        {deadline&&<p>Free cancellation cutoff for confirmed stays · {time(deadline)}</p>}
        <div className="stay-actions">
          <button onClick={()=>run('cancel')}>Confirm cancellation</button>
          <button className="secondary-button" onClick={()=>action.reset()}>Keep booking</button>
        </div>
      </div>:<div className="stay-actions">
        {row.status==='held'&&Number(advance)>0&&<>
          <button disabled={busy} onClick={()=>run('pay')}>Pay {money(advance)} · Test mode</button>
          {row.ordered&&<button className="secondary-button" disabled={busy} onClick={()=>run('refresh')}>Check payment</button>}
        </>}
        <button className="secondary-button" disabled={busy} onClick={()=>run('preview')}>Review cancellation</button>
      </div>)}
  </>
}

function Decision({row,session,hotel}:{row:LedgerRow;session:Session;hotel:string}){
  const [editing,setEditing]=useState(false)
  const [reason,setReason]=useState('')
  const action=useAction(session)
  const pending=row.status==='awaiting_approval'
  const run=(name:string)=>action.mutate({action:name,reason,hotel,id:row.id})
  return <div className="team-line"><div>
    <strong>{row.name} · {row.status==='awaiting_approval'?'Awaiting approval':row.status.replaceAll('_',' ')}</strong>
    <p>{row.arrival} to {row.departure} · {row.id}</p>
    <p>Advance {money(row.advance)} · {row.paid_at?'Captured':Number(row.advance)?'Unpaid':'None required'}</p>
    <History row={row}/>
    {action.isError&&<p role="alert">{action.error.message}</p>}
    {(pending||row.status==='confirmed')&&(editing?<form onSubmit={e=>{
      e.preventDefault();run(pending?'decline':'hotel_cancel')
    }}>
      {row.deadline&&<p>Guest cancellation cutoff · {time(row.deadline)}</p>}
      <p>All rooms will be released. Refund {row.paid_at?money(row.advance):money('0')}.</p>
      <label>Reason shown to guest<input required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <div className="stay-actions"><button disabled={action.isPending||!reason.trim()}>{pending?'Confirm decline':'Confirm cancellation'}</button>
        <button type="button" className="secondary" onClick={()=>setEditing(false)}>Back</button></div>
    </form>:<div className="stay-actions">
      {pending&&<button disabled={action.isPending} onClick={()=>run('approve')}>Approve</button>}
      <button disabled={action.isPending} className="secondary" onClick={()=>setEditing(true)}>{pending?'Decline':'Cancel booking'}</button>
    </div>)}
  </div></div>
}

export function PaymentLedger({session,hotel}:{session:Session;hotel:string}){
  const query=useQuery({
    queryKey:['payment-ledger',session.user.id,hotel],gcTime:0,retry:false,refetchInterval:30000,
    queryFn:()=>payments<LedgerRow[]>(session.access_token,{action:'ledger',hotel}),
  })
  return <section><h2>Booking decisions and advances</h2>
    {query.isPending?<p role="status">Checking bookings…</p>:query.isError?
      <p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Retry</button></p>:
      query.data.length?query.data.map(row=><Decision key={row.id+row.status} row={row} hotel={hotel} session={session}/>):
        <p>No marketplace bookings yet.</p>}
  </section>
}
