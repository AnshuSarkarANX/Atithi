import {useState} from 'react'
import {Link,useNavigate,useSearchParams} from 'react-router-dom'
import type {Session} from '@supabase/supabase-js'
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {toast} from 'sonner'
import {communications} from '@/api/communications'
import {getBooking} from '@/api/reservations'
import {useAccountAccess} from '@/lib/useAccountAccess'
import type {AccountRole} from '@/lib/useAccountAccess'
import '../styles/team.css'
import '../styles/messages.css'

type Access={session:Session;hotel?:string;role?:AccountRole}
type Thread={id:string;name:string;booking:string|null;sender:string;alternate:string|null;message:string;reply:string|null;resolved_at:string|null;created_at:string}
type Alert={id:string;name:string;property_id?:string;read_at?:string|null;booking:string|null;question:string|null;invitation?:string|null;kind:string;deadline:string|null;created_at:string;delivery:string}
type Page={items:(Thread|Alert)[];unread:number;name:string|null;more:boolean}
type Draft={request:string;message:string;alternate:string}
const date=(value:string)=>new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST'
const prefix=(hotel?:string)=>hotel?'/partner/'+hotel:'/account'
const inbox=(hotel?:string)=>prefix(hotel)+(hotel?'/inquiries':'/messages')
const alerts=(hotel?:string)=>prefix(hotel)+(hotel?'/notifications':'/alerts')
const booking=(ref:string,hotel?:string)=>prefix(hotel)+(hotel?'/front-desk':'/bookings')+'?booking='+ref
const key=({session,hotel,role}:Access)=>['communications',session.user.id,'market',role??'guest',hotel??'account']
const api=<T,>({session,hotel}:Access,op:string,args:Record<string,unknown>={})=>
  communications<T>(session.access_token,'',{action:'market',op,hotel,...args})

export function AlertLink({session,hotel}:Access){
  const {role}=useAccountAccess()
  const access={session,hotel,role}
  const badge=useQuery({queryKey:[...key(access),'badge'],queryFn:()=>api<Page>(access,'badge'),
    retry:false,gcTime:0,refetchInterval:30000})
  const count=badge.isError?undefined:badge.data?.unread
  return <Link className="notification-link" to={alerts(access.hotel)}>Notifications
    <span aria-live="polite">{!!count&&<span className="unread-bubble"> {count>99?'99+':count}</span>}</span>
  </Link>
}

function useAction(access:Access){
  const cache=useQueryClient()
  return useMutation({
    mutationFn:({op,args}:{op:string;args:Record<string,unknown>})=>api<{id:string}>(access,op,args),
    retry:false,onSettled:()=>cache.invalidateQueries({queryKey:['communications',access.session.user.id]}),
  })
}

function Question({access,item}:{access:Access;item:Thread}){
  const action=useAction(access)
  const [resolve,setResolve]=useState(false)
  const [reply,setReply]=useState('')
  const hotel=access.hotel
  return <section>
    <div className="team-line"><h2>{hotel?item.sender:item.name}</h2>
      <strong>{item.resolved_at?'Resolved':item.reply?'Answered':'Open'}</strong></div>
    <p>Inquiry {item.id.slice(0,8)} · {date(item.created_at)}</p>
    {item.booking&&<Link to={booking(item.booking,hotel)}>View booking · {item.booking.slice(0,8)}</Link>}
    {item.alternate&&<p>Alternate contact (unverified) · {item.alternate}</p>}
    <p className="message-copy">{item.message}</p>
    {item.reply&&<blockquote><strong>Hotel reply</strong><p className="message-copy">{item.reply}</p></blockquote>}
    {hotel&&!item.resolved_at&&<fieldset disabled={action.isPending}>
      {!item.reply&&!resolve&&<form onSubmit={e=>{
        e.preventDefault()
        action.mutate({op:'answer',args:{id:item.id,message:reply.trim()}},{onSuccess:()=>toast.success('Reply sent.')})
      }}>
        <label>Reply once<textarea required value={reply} maxLength={2000} onChange={e=>setReply(e.target.value)}/></label>
        <button disabled={!reply.trim()}>Send reply</button>
      </form>}
      {resolve?<><p>Resolve this inquiry? No further reply can be sent.</p>
        <button onClick={()=>action.mutate({op:'resolve_question',args:{id:item.id}},{onSuccess:()=>toast.success('Inquiry resolved.')})}>Confirm resolution</button>
        <button className="secondary" onClick={()=>setResolve(false)}>Back</button></>:
        <button className="secondary" onClick={()=>setResolve(true)}>Resolve inquiry</button>}
    </fieldset>}
    {action.isError&&<p role="alert">{action.error.message}</p>}
  </section>
}

export function Messages({session,hotel,notifications}:{session:Session;hotel?:string;notifications:boolean}){
  const [params]=useSearchParams()
  const navigate=useNavigate()
  const {role}=useAccountAccess()
  const access={session,hotel,role}
  const id=notifications?null:params.get('id')
  const op=notifications?(params.has('history')?'history':params.has('unread')?'unread':'all'):'questions'
  const page=id?0:Number(params.get('page')??0)
  const link=(n:number)=>(notifications?alerts(hotel):inbox(hotel))+'?'+(op==='history'?'history=1&':op==='unread'?'unread=1&':'')+'page='+n
  const query=useQuery({queryKey:[...key(access),op,id,page],queryFn:()=>api<Page>(access,op,id?{id}:{page}),
    gcTime:0,retry:false,refetchInterval:30000})
  const open=useAction(access)
  function destination(item:Alert){
    if(item.invitation)return '/account/invitation?id='+encodeURIComponent(item.invitation)
    const property=hotel??(role==='guest'?undefined:item.property_id)
    return item.question?inbox(property)+'?id='+item.question:booking(item.booking!,property)
  }
  return <div className="team messages">
    {notifications?<nav className="notification-filters" aria-label="Notification status">
      <Link aria-current={op==='all'?'page':undefined} to={alerts(hotel)}>All</Link>
      <Link aria-current={op==='unread'?'page':undefined} to={alerts(hotel)+'?unread=1'}>Unread{query.isSuccess?' ('+query.data.unread+')':''}</Link>
      <Link aria-current={op==='history'?'page':undefined} to={alerts(hotel)+'?history=1'}>Read</Link>
    </nav>:<nav className="team-line" aria-label="Inquiries">
      <Link to={inbox(hotel)}>All inquiries</Link>
    </nav>}
    {query.isPending?<p role="status">Loading inbox…</p>:query.isError?
      <p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Retry</button></p>:<>
      <h2>{query.data.name&&query.data.name+' · '}{op==='history'?'Read history':op==='unread'?'Unread notifications':op==='all'?'All notifications':id?'Inquiry':'All inquiries'}</h2>
      {open.isError&&<p role="alert">{open.error.message}</p>}
      {!query.data.items.length&&<p role="status">{id?'Inquiry unavailable.':page?'No more items.':notifications?'No notifications here.':'No inquiries yet.'}</p>}
      {query.data.items.map(item=>'message' in item?<Question key={item.id} item={item} access={access}/>:
        <article key={item.id} className="team-line notification-row">
          <div><strong>{item.kind}</strong>{!item.read_at&&<span className="notification-unread">Unread</span>}<p>{item.name}</p>
            <p>{date(item.created_at)}</p>
            {item.deadline&&<p>Decision deadline · {date(item.deadline)}</p>}
            {item.delivery==='failed'&&<p role="alert">Test email failed. Inbox copy retained.</p>}</div>
          {op==='history'||item.read_at?<Link to={destination(item)}>View details</Link>:
            <button disabled={open.isPending} onClick={()=>open.mutate({op:'open_alert',args:{id:item.id}},
              {onSuccess:()=>navigate(destination(item))})}>Open {item.invitation?'invitation':item.question?'inquiry':'booking'}</button>}
        </article>)}
      {(page>0||query.data.more)&&<nav className="team-line" aria-label="Pages">
        {page>0&&<Link to={link(page-1)}>Previous</Link>}Page {page+1}
        {query.data.more&&<Link to={link(page+1)}>Next</Link>}
      </nav>}
    </>}
  </div>
}

export function AskHotel({session,signIn,busy}:{session:Session|null;signIn:()=>void;busy:boolean}){
  const [params]=useSearchParams()
  const navigate=useNavigate()
  const cache=useQueryClient()
  const ref=params.get('booking')
  const slug=params.get('hotel')
  const stay=useQuery({
    queryKey:['my-bookings',session?.user.id,ref],
    enabled:!!session&&!!ref,
    queryFn:()=>getBooking(session!.access_token,ref!),
    retry:false,gcTime:0,
  })
  const suffix=ref?'booking:'+ref:'hotel:'+slug
  const draftKey='atithi-question:'+(session?.user.id??'visitor')+':'+suffix
  const [draft,setDraft]=useState<Draft>(()=>{
    try {
      const saved=JSON.parse(sessionStorage.getItem(draftKey)??'null')
      if(typeof saved?.message==='string'&&typeof saved.alternate==='string'&&typeof saved.request==='string')return saved
    } catch { /* Storage unavailable. Keep the form editable. */ }
    return {request:crypto.randomUUID(),message:'',alternate:''}
  })
  const [warning,setWarning]=useState(false)
  function change(fields:Partial<Draft>){
    const next={...draft,...fields,request:crypto.randomUUID()}
    setDraft(next)
    try {sessionStorage.setItem(draftKey,JSON.stringify(next))}catch {setWarning(true)}
  }
  const send=useMutation({
    mutationFn:()=>api<{id:string}>({session:session!},'ask',{...(ref?{booking:ref}:{slug}),
      request:draft.request,message:draft.message.trim(),alternate:draft.alternate.trim()||null}),
    retry:false,onSuccess:({id})=>{
      try {sessionStorage.removeItem(draftKey)}catch { /* A repeated request returns the original question. */ }
      void cache.invalidateQueries({queryKey:['communications',session!.user.id]})
      toast.success('Inquiry sent.')
      navigate(inbox()+'?id='+id,{replace:true})
    },
  })
  if(!ref&&!slug)return <Link to="/">Choose a hotel</Link>
  return <div className="team messages"><h2>{ref?(stay.data?.hotel || 'Your booking'):slug}</h2>
    {ref&&session&&stay.isError&&<p role="alert">Couldn’t load the hotel name. <button onClick={()=>void stay.refetch()}>Retry</button></p>}
    <form onSubmit={e=>{e.preventDefault();if(session)send.mutate();else signIn()}}>
      <fieldset disabled={busy||send.isPending}>
        <label>Your question<textarea value={draft.message} required maxLength={2000} onChange={e=>change({message:e.target.value})}/></label>
        <label>Alternate email (optional)<input type="email" maxLength={254} value={draft.alternate} onChange={e=>change({alternate:e.target.value})}/></label>
        <p>{session?'Sending from '+session.user.email:'Sign in to review and send your question.'} Replies appear in My inquiries.</p>
        {warning&&<p role="alert">Draft storage unavailable. Copy your question before leaving.</p>}
        {send.isError&&<p role="alert">{send.error.message}</p>}
        <button disabled={!draft.message.trim()}>{session?'Send inquiry':'Continue with Google'}</button>
      </fieldset>
    </form></div>
}
