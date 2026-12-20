import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { rates, type Change, type Preview, type RuleKind } from '@/api/rates'
import { InventoryDenied } from '@/api/propertyInventory'
import '../styles/team.css'
import '../styles/propertyInventory.css'
import '../styles/rates.css'

const actions={rate:'Nightly rate',closure:'Close room type',maintenance:'Room maintenance'}
const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})
const money=(value:string)=>currency.format(Number(value))
const date=(day:string)=>new Date(day+'T00:00:00Z').toLocaleDateString('en-IN',{
  day:'numeric',month:'short',year:'numeric',timeZone:'UTC',
})
function dates(today:string) {
  return <><label>Start date<input required type="date" name="arrival" min={today}/></label>
    <label>End date (excluded)<input required type="date" name="departure" min={today}/></label></>
}
const ages=(text:string)=>text.trim()?text.split(',').map(age=>/^\d{1,2}$/.test(age.trim())?Number(age):-1):[]

export default function Rates({session,propertyId}:{session:Session;propertyId:string}) {
  const cache=useQueryClient()
  const key=['property-rates',session.user.id,propertyId]
  const token=session.access_token
  const [kind,setKind]=useState<RuleKind>('rate')
  const [remove,setRemove]=useState<string>()
  const [groups,setGroups]=useState(0)
  const query=useQuery({
    queryKey:key,queryFn:({signal})=>rates(token,propertyId,undefined,signal),
    retry:false,gcTime:0,refetchOnWindowFocus:false,
  })
  const preview=useMutation({mutationFn:(body:Preview)=>rates(token,propertyId,body)})
  const save=useMutation({
    mutationFn:(body:Change)=>rates(token,propertyId,body),
    onMutate:()=>cache.cancelQueries({queryKey:key}),
    onSuccess:(next,body)=>{
      cache.setQueryData(key,next)
      void cache.invalidateQueries({queryKey:['availability']})
      void cache.invalidateQueries({queryKey:['property-team',session.user.id]})
      preview.reset()
      setRemove(undefined)
      toast.success(body.action==='remove'?'Rule removed.':'Rule saved.')
    },
  })
  const data=query.data
  const back=<Link to={'/partner/'+propertyId+'/dashboard'}>Back to dashboard</Link>
  const denied=[query.error,save.error,preview.error].find(error=>error instanceof InventoryDenied)
  if(query.isPending) return <p role="status">Loading rates…</p>
  if(!data||denied) return <div className="team">{back}<p role="alert">{denied?.message||query.error?.message}</p>
    <button onClick={()=>void query.refetch().then(r=>{if(r.isSuccess){save.reset();preview.reset()}})}>Retry</button></div>
  const busy=save.isPending||preview.isPending
  const options=data.types.map(t=>({id:t.id,label:t.name+' · '+t.capacity+' guests · Base '+money(t.rate)+(t.advance===null?' · Online booking off':'')}))
  const units=data.rooms.map(r=>({id:r.id,label:'Room '+r.number}))
  const targets=kind==='maintenance'?units:options
  function addRule(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    save.mutate({action:kind,target:String(form.get('target')),arrival:String(form.get('arrival')),
      departure:String(form.get('departure')),...(kind==='rate'?{amount:String(form.get('amount'))}:{})})
  }
  function check(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    const adults=form.getAll('adults').map(Number)
    const children=form.getAll('children').map(v=>ages(String(v)))
    const split=groups?adults.map((n,i)=>({adults:n,children:children[i]})):undefined
    preview.mutate({action:'preview',arrival:String(form.get('arrival')),departure:String(form.get('departure')),
      party:{adults:adults.reduce((a,b)=>a+b,0),rooms:groups||Number(form.get('rooms')),children:children.flat(),split}})
  }
  const offer=preview.data?.offer
  return <div className="team stock rates">
    <div className="team-line">{back}<strong>{data.name}</strong>
      <button className="secondary" disabled={busy||query.isFetching} onClick={()=>{preview.reset();void query.refetch()}}>Refresh</button></div>
    {query.isError && <p role="alert">Refresh failed. Showing the last saved rules.</p>}
    <nav aria-label="Rate sections"><a href="#match">Check a stay</a><a href="#change">Set dates</a><a href="#rules">Upcoming rules</a></nav>
    <section id="match"><h2>Check a stay</h2>
      {data.status==='paused'?<p>This hotel is paused. Resume the listing to preview bookable stays.</p>:<>
      <p>Find the lowest room total for the entire stay, including tax. This check does not reserve rooms.</p>
      <form onSubmit={check} onChange={()=>preview.reset()}>
        <fieldset disabled={busy}>
          <div className="stock-fields">{dates(data.today)}</div>
          <label className="stock-active"><input type="checkbox" checked={groups>0}
            onChange={e=>setGroups(e.target.checked?2:0)}/>Specify guests per room</label>
          {Array.from({length:groups||1},(_,i)=><div className="stock-fields" key={groups?'split'+i:'auto'}>
            <label>{groups?'Room '+(i+1)+' · Adults':'Adults'}<input name="adults" type="number" min="1" required defaultValue={groups?1:2}/></label>
            <label>Child ages (optional)<input name="children" placeholder="e.g. 4, 10"/></label>
            {!groups && <label>Rooms<input name="rooms" type="number" min="1" required defaultValue="1"/></label>}
          </div>)}
          <div className="team-controls">
            {!!groups && <><button className="secondary" type="button" onClick={()=>{preview.reset();setGroups(groups+1)}}>Add room</button>
              {groups>1 && <button className="secondary" type="button" onClick={()=>{preview.reset();setGroups(groups-1)}}>Remove last room</button>}</>}
            <button type="submit">{preview.isPending?'Checking…':'Check availability'}</button>
          </div>
        </fieldset>
      </form>
      {preview.isError && <p role="alert">{preview.error.message}</p>}
      {preview.data && <div className="stay-result" role="status">
        {offer?<><div className="team-line"><strong>Full stay · {money(offer.total)}</strong><span>Advance {money(offer.advance)}</span></div>
          {offer.rooms.map(r=><div className="team-line" key={r.index}><div><strong>{r.name}</strong>
            <p>{r.adults} {r.adults===1?'adult':'adults'}{r.children.length?' · Child ages '+r.children.join(', '):''}</p></div>
            <span>{money(r.total)}</span></div>)}</>:<p>No exact match for these dates and guests.
              {preview.data.alternative?' Try '+preview.data.alternative+(preview.data.alternative===1?' room.':' rooms.'):groups?' Try automatic allocation.':''}</p>}
      </div>}
      </>}
    </section>
    <section id="change"><h2>Set dates</h2>
      <p>Start date includes the first night. End date is the first day the rule no longer applies. All dates use IST.</p>
      <form onSubmit={addRule}><fieldset disabled={busy}>
        <div className="stock-fields">
          <label>Rule<select value={kind} onChange={e=>setKind(e.target.value as RuleKind)}>
            {Object.entries(actions).map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select></label>
          <label>{kind==='maintenance'?'Physical room':'Room type'}<select key={kind} required name="target" defaultValue="">
            <option value="">Choose…</option>{targets.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
          </select></label>
          {dates(data.today)}
          {kind==='rate' && <label>Tax-inclusive rate per night (₹)<input name="amount" inputMode="decimal" required/></label>}
        </div>
        {!targets.length?<Link to={'/partner/'+propertyId+'/inventory'}>Add inventory first</Link>:
          <button type="submit">{kind==='rate'?'Save rate':kind==='closure'?'Close for these nights':'Block room'}</button>}
      </fieldset></form>
      {save.isError&&save.variables.action!=='remove'&&<p role="alert">{save.error.message}</p>}
    </section>
    <section id="rules"><h2>Current and upcoming rules</h2>
      {!data.rules.length&&<p>No date rules. Base rates apply.</p>}
      {data.rules.map(rule=><div className="team-line" key={rule.id}>
        <div><strong>{rule.kind==='rate'?money(rule.amount!)+' per night':rule.kind==='closure'?'Closed':'Maintenance'}</strong>
          <p>{(rule.kind==='maintenance'?units:options).find(t=>t.id===rule.target)?.label}</p>
          <p>{date(rule.arrival_date)} until {date(rule.departure_date)} (excluded)</p></div>
        {remove===rule.id?<div className="team-controls"><button disabled={busy} onClick={()=>save.mutate({action:'remove',target:rule.id})}>Confirm removal</button>
          <button disabled={busy} className="secondary" onClick={()=>setRemove(undefined)}>Cancel</button></div>:
          <button disabled={busy} className="secondary" onClick={()=>setRemove(rule.id)}>Remove</button>}
      </div>)}
      {save.isError&&save.variables.action==='remove'&&<p role="alert">{save.error.message}</p>}
    </section>
    {save.isPending&&<p role="status">Saving changes…</p>}
  </div>
}
