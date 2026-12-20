import {useRef,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {toast} from 'sonner'
import {operations,type Overview,type Account} from '@/api/operations'
import '../styles/team.css'
import '../styles/operations.css'

const panels=['Listings','Accounts','Locations','Payments','Audit log']
type Pending={op:string;title:string;args:Record<string,unknown>}

export default function Platform({session}:{session:Session}){
  const cache=useQueryClient()
  const [panel,setPanel]=useState('Listings')
  const [search,setSearch]=useState('')
  const [email,setEmail]=useState('')
  const [pending,setPending]=useState<Pending>()
  const dialog=useRef<HTMLDialogElement>(null)
  const key=['operations',session.user.id]
  const load=useQuery({
    queryKey:[...key,'overview'],gcTime:0,retry:false,
    queryFn:({signal})=>operations<Overview>(session.access_token,'overview',{},signal),
  })
  const account=useQuery({
    queryKey:[...key,'account',email],gcTime:0,retry:false,enabled:!!email&&load.isSuccess&&panel==='Accounts',
    queryFn:({signal})=>operations<Account>(session.access_token,'account',{email},signal),
  })
  const change=useMutation({
    mutationFn:({op,args}:Pending)=>operations(session.access_token,op,args),
    retry:false,
    onSuccess:()=>{
      dialog.current?.close()
      setPending(undefined)
      toast.success('Action recorded.')
    },
    onSettled:()=>Promise.all(['operations','property-team','marketplace'].map(k=>cache.invalidateQueries({queryKey:[k]}))),
  })
  function confirm(op:string,title:string,args:Record<string,unknown>){
    change.reset()
    setPending({op,title,args:{...args,request:crypto.randomUUID()}})
    dialog.current?.showModal()
  }
  if(load.isPending)return <p role="status">Checking platform access…</p>
  if(load.isError)return <div className="team"><p role="alert">{load.error.message}</p><button onClick={()=>void load.refetch()}>Retry</button></div>
  const {hotels,accounts,bookings,exceptions,events,destinations,failed_mail}=load.data
  const found=hotels.filter(h=>(h.name+' '+h.location+' '+h.id).toLowerCase().includes(search.trim().toLowerCase()))
  const user=account.isSuccess?account.data:null
  return <div className="team ops">
    <div className="team-line"><h2>Marketplace overview</h2><button className="secondary" onClick={()=>void load.refetch()}>Refresh</button></div>
    <dl className="ops-stats">
      <div><dt>Published hotels</dt><dd>{hotels.filter(h=>h.status==='published').length} / {hotels.length}</dd></div>
      <div><dt>Verified accounts</dt><dd>{accounts}</dd></div>
      <div><dt>Confirmed or served</dt><dd>{bookings}</dd></div>
      <div><dt>Payment exceptions</dt><dd>{exceptions.length}</dd></div>
    </dl>
    {!!failed_mail&&<p role="alert">{failed_mail} test emails exhausted retries. Review the private queue.</p>}
    <nav className="ops-nav" aria-label="Platform sections">{panels.map(name=>
      <button key={name} aria-pressed={panel===name} className={name===panel?'':'secondary'} onClick={()=>setPanel(name)}>{name}</button>)}</nav>
    {panel==='Listings'&&<>
      <label>Find a listing<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Hotel, location or reference"/></label>
      {!found.length&&<p>No matching hotels.</p>}
      {found.map(h=>{
        const base={hotel:h.id,revision:h.revision}
        return <details key={h.id}><summary>{h.name} · {h.location||'Location pending'} · {h.paused?'Platform pause':h.status}{h.original&&' · Duplicate flagged'}</summary>
          <p>Reference · {h.id}</p>
          {h.status!=='draft'&&<button onClick={()=>confirm(h.paused?'clear':'pause',h.paused?
            'Clear platform pause for '+h.name+'? Owner must resume listing.':'Pause '+h.name+'? Existing stays remain active.',base)}>
            {h.paused?'Clear platform pause':'Enforce pause'}</button>}
          {h.original?<><p>Possible duplicate of {hotels.find(x=>x.id===h.original)?.name} · {h.original}</p>
            <button className="secondary" onClick={()=>confirm('dismiss','Dismiss duplicate flag for '+h.name+'?',{...base,target:h.original})}>Dismiss flag</button></>:
            hotels.length>1&&<form className="team-controls" onSubmit={e=>{
              e.preventDefault()
              const target=String(new FormData(e.currentTarget).get('original'))
              confirm('flag','Flag '+h.name+' as a possible duplicate of '+hotels.find(x=>x.id===target)?.name+'?',{...base,target})
            }}>
              <label>Possible original<select name="original" required defaultValue=""><option value="">Select listing</option>
                {hotels.filter(x=>x.id!==h.id).map(x=><option key={x.id} value={x.id}>{x.name} · {x.id.slice(0,8)}</option>)}
              </select></label><button className="secondary">Flag duplicate</button>
            </form>}
        </details>
      })}
    </>}
    {panel==='Accounts'&&<>
      <form className="team-controls" onSubmit={e=>{e.preventDefault();setEmail(String(new FormData(e.currentTarget).get('email')).trim())}}>
        <label>Verified email<input required type="email" name="email" maxLength={254}/></label><button>Find account</button>
      </form>
      {email&&(account.isPending?<p role="status">Checking account…</p>:account.isError?<p role="alert">{account.error.message}</p>:
        !user?.id?<p>No verified match.</p>:<div className="team-line">
          <strong>{user.email} · {user.enabled?'Active':'Suspended'}</strong>
          {user.protected?<p>Protected operator account</p>:<button onClick={()=>confirm(user.enabled?'suspend':'restore',
            (user.enabled?'Suspend':'Restore')+' app access for '+user.email+'?',{target:user.id})}>{user.enabled?'Suspend access':'Restore access'}</button>}
        </div>)}
    </>}
    {panel==='Locations'&&<>
      <form className="ops-location" onSubmit={e=>{
        e.preventDefault()
        const f=new FormData(e.currentTarget)
        const city=String(f.get('City')).trim(),district=String(f.get('District')).trim(),state=String(f.get('State')).trim()
        const priority=Number(f.get('Priority'))
        confirm('destination','Save '+city+', '+district+', '+state+' at priority '+priority+'?',{city,district,state,priority})
      }}>
        {['City','District','State'].map(k=><label key={k}>{k}<input required name={k} maxLength={100}/></label>)}
        <label>Priority<input required type="number" min={1} max={99999} name="Priority"/></label><button>Save location</button>
      </form>
      {destinations.map(d=><div key={JSON.stringify(d)} className="team-line"><span>{d.priority} · {d.city}, {d.district}, {d.state}</span>
        <button className="secondary" onClick={()=>confirm('remove','Remove '+d.city+' from curated destinations?',d)}>Remove</button></div>)}
    </>}
    {panel==='Payments'&&<>
      <p>Compare each exception with Razorpay test records before retrying. Existing refund references are checked again by the payment worker.</p>
      {!exceptions.length&&<p>No unresolved payment exceptions.</p>}
      {exceptions.map(x=><article className="team-line" key={x.id}><div><strong>{x.hotel} · ₹{x.advance} advance</strong>
        <p>{x.id} · {x.failures} failed payments</p><p>Refund {x.refund} · {x.provider??'No provider reference'} · {x.attempts} attempts</p></div>
        {x.refund==='failed'&&<button onClick={()=>confirm('retry','Queue another refund check for '+x.id+'?',{target:x.id})}>Queue retry</button>}</article>)}
    </>}
    {panel==='Audit log'&&<>
      <p>Latest 50 interventions</p>
      {!events.length&&<p>No interventions recorded.</p>}
      {events.map((x,i)=><details key={x.recorded_at+i}><summary>{x.action} · {new Date(x.recorded_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</summary>
        <p>{x.reason}</p><p>Operator · {x.actor}</p>
        {Object.entries(x.details).map(([k,v])=><p key={k}>{k} · {String(v)}</p>)}</details>)}
    </>}
    <dialog ref={dialog} className="ops-confirm" aria-labelledby="decision-title" onCancel={e=>{if(change.isPending)e.preventDefault();else setPending(undefined)}}>
      {pending&&<form key={String(pending.args.request)} onSubmit={e=>{
        e.preventDefault()
        change.mutate({...pending,args:{...pending.args,reason:String(new FormData(e.currentTarget).get('reason')).trim()}})
      }}><fieldset disabled={change.isPending}>
        <h2 id="decision-title">{pending.title}</h2>
        <label>Reason for audit log<input name="reason" required maxLength={500} pattern=".*\S.*"/></label>
        {change.isError&&<p role="alert">{change.error.message}</p>}
        <div className="team-controls"><button>Confirm action</button>
          <button className="secondary" type="button" onClick={()=>{dialog.current?.close();setPending(undefined)}}>Cancel</button></div>
      </fieldset></form>}
    </dialog>
  </div>
}
