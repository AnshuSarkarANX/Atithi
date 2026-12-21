import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { registration, type Details, type Listing, type Policies } from '@/api/registration'
import '../styles/team.css'
import '../styles/registration.css'

const steps = ['Property', 'Location', 'Room and cover', 'Optional details', 'Review']
const labels = {
  name: 'Hotel name', kind: 'Property type', phone: 'Contact phone (10 digits)', description: 'Description',
  address: 'Street address', locality: 'Locality', city: 'City or town', district: 'District', state: 'State', pin: 'PIN code',
  room_type: 'Room type', room_number: 'Room number', capacity: 'Maximum guests', rate: 'Nightly rate (₹)',
  cover: 'Cover photo', room: 'Room type, number, capacity and price', active_room: 'One active priced room',
}
type Action = 'save' | 'publish' | 'pause' | 'resume'
type Props = { session: Session; propertyId?: string }

export default function Registration({ session, propertyId }: Props) {
  const query = useQuery({
    queryKey: ['registration',session.user.id,propertyId], gcTime: 0, retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => registration(session.access_token,propertyId,undefined,signal),
  })
  if (query.isPending) return <p role="status">Loading listing…</p>
  if (query.isError) return <><p role="alert">{query.error.message}</p>
    <button onClick={() => void query.refetch()}>Retry</button></>
  return <Editor initial={query.data} session={session} />
}

function Editor({ initial, session }: { initial: Listing; session: Session }) {
  const [params,setParams] = useSearchParams()
  const navigate = useNavigate()
  const cache = useQueryClient()
  const [id] = useState(() => initial.property_id ?? crypto.randomUUID())
  const [record,setRecord] = useState(initial)
  const [details,setDetails] = useState<Details>(initial.details ?? {})
  const [file,setFile] = useState<File>()
  const [preview,setPreview] = useState(initial.preview)
  const [confirm,setConfirm] = useState(false)
  const published = record.status === 'published'
  const draft = !record.status || record.status === 'draft'
  const stepIndex = Number(params.get('step') ?? (initial.property_id ? 4 : 0))
  const param = params.get('section')
  const section = !draft && (param==='facilities' || param==='meal' || param==='policies') ? param : null
  const step = section ? 3 : published ? 4 : steps[stepIndex] ? stepIndex : 0
  const policy = details.policies ?? initial.defaults
  const missing = record.missing ?? []
  const token = session.access_token
  const move = (to: number) => {
    setParams({ step: String(to) }, { replace:true })
    window.scrollTo(0,0)
  }
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  },[file])

  const mutation = useMutation({
    mutationFn: async ({action}: {action: Action; next?: number}) => {
      if (action !== 'save') return registration(token,id,{action,property_id:id,revision:record.revision})
      if (section) {
        if (details[section]===undefined) throw new Error('Complete the section or return to the dashboard.')
        return registration(token,id,{action:'complete',property_id:id,revision:record.revision,details:{[section]:details[section]}})
      }
      const saved = await registration(token,id,record.property_id
        ? {action,property_id:id,revision:record.revision,details}
        : {action:'create',property_id:id,details})
      setRecord(saved)
      if (!file) return saved
      const data = new FormData()
      data.set('cover',file)
      data.set('property_id',id)
      data.set('revision',String(saved.revision))
      return registration(token,id,data)
    },
    onSuccess: async (saved,{action,next}) => {
      setRecord(saved)
      setDetails(saved.details ?? {})
      if (file) {
        setFile(undefined)
        void registration(token,id).then(r => setPreview(r.preview)).catch(() => setPreview(null))
      }
      setConfirm(false)
      void cache.invalidateQueries({queryKey:['property-team',session.user.id]})
      void cache.invalidateQueries({queryKey:['availability']})
      toast.success(action === 'save' ? 'Listing saved.' : action === 'pause' ? 'Listing paused.' : 'Hotel published.')
      if (!initial.property_id) await cache.invalidateQueries({queryKey:['account-profile',session.user.id]})
      if (section) navigate('/partner/'+id+'/dashboard',{replace:true})
      else if (!initial.property_id) navigate('/partner/' + id + '/registration?step=' + (next ?? 4), {replace:true})
      else move(next ?? 4)
    },
  })
  function field(name: keyof Omit<Details,'meal'|'facilities'|'policies'>, hint = '') {
    const numeric = ['rate','capacity','pin','phone'].includes(name)
    const props = {value:details[name] ?? '',placeholder:hint,onChange:(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDetails({...details,[name]:event.target.value})}
    return <label key={name}>{labels[name]}{name === 'description' ? <textarea {...props} rows={4} maxLength={2000}/> :
      <input {...props} inputMode={name === 'rate' ? 'decimal' : numeric ? 'numeric' : 'text'} required={name==='name'} />}</label>
  }
  function setPolicy(change:Partial<Policies>) { setDetails({...details,policies:{...policy,...change}}) }
  const save = (next:number) => mutation.mutate({action:'save',next})
  const cover = preview ? <img className="listing-cover" src={preview} alt="Hotel cover preview" /> :
    record.cover_path ? <p>Cover saved. Preview unavailable.</p> : null

  return <div className="team registration">
    <div className="team-line"><Link to="/partner">My hotels</Link><span>{record.status ?? 'New listing'} · {session.user.email}</span></div>
    <form onSubmit={event => {event.preventDefault(); if (step<4) save(step+1)}}>
      <fieldset disabled={mutation.isPending}>
        {!section && step<4 && <p>Step {step+1} of 5 · {steps[step]}</p>}
        {step===0 && <section><h2>About your property</h2>
          <p>Start with a name. You can save now and return from My hotels.</p>
          <div className="registration-fields">{field('name')}{field('kind','Hotel, lodge or homestay')}
            {field('phone')}{field('description')}</div>
        </section>}
        {step===1 && <section><h2>Where is the property?</h2><p>Guests will use this address to find your hotel in India.</p>
          <div className="registration-fields">{field('address')}{field('locality')}{field('city')}{field('district')}{field('state')}{field('pin')}</div>
        </section>}
        {step===2 && <section><h2>Room and cover photo</h2>
          {draft ? <><p>Enter one physical room. Nightly rate includes tax.</p>
            <div className="registration-fields">{field('room_type','Deluxe double')}{field('room_number','101')}{field('capacity')}{field('rate')}</div></>
            : <p>Existing room inventory and rates will be preserved.</p>}
          <label>Cover photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
            const picked = e.target.files?.[0]
            if (picked) setFile(picked)
          }} /></label>
          <p>JPEG, PNG or WebP up to 4 MB.</p>{cover}
        </section>}
        {step===3 && <section><h2>{section ? details.name : 'Optional details'}</h2>
          {!section && <p>You can leave these sections blank and still publish.</p>}
          {(!section || section==='facilities') && <>
          <label className="custom-policy"><input type="checkbox" checked={details.facilities?.length===0}
            onChange={e=>setDetails({...details,facilities:e.target.checked?[]:undefined})}/> No facilities offered</label>
          {details.facilities?.length!==0 && <label>Facilities, separated by commas<input defaultValue={details.facilities?.join(', ')} placeholder="Wi-Fi, parking"
            onChange={e=>{
              const facilities=e.target.value.split(',').map(x=>x.trim()).filter(Boolean)
              setDetails({...details,facilities:facilities.length?facilities:undefined})
            }}/></label>}
          </>}
          {(section==='meal' || (!section && draft)) && <>
          <label>Meals<select value={details.meal === undefined ? '' : details.meal ? 'dish':'none'}
            onChange={e=>setDetails({...details,meal:e.target.value==='dish'?{name:'',category:'Breakfast',price:''}:e.target.value==='none'?null:undefined})}>
            <option value="">Decide later</option><option value="none">No meals offered</option><option value="dish">Add a dish</option></select></label>
          {details.meal && <div className="registration-fields">
            <label>Dish name<input value={details.meal.name} onChange={e=>setDetails({...details,meal:{...details.meal!,name:e.target.value}})} /></label>
            <label>Category<select value={details.meal.category} onChange={e=>setDetails({...details,meal:{...details.meal!,category:e.target.value}})}>
              <option>Breakfast</option><option>Lunch</option><option>Dinner</option></select></label>
            <label>Price per serving (₹)<input inputMode="decimal" value={details.meal.price} onChange={e=>setDetails({...details,meal:{...details.meal!,price:e.target.value}})}/></label>
          </div>}
          </>}
          {(section==='policies' || (!section && draft)) && <>
          <label className="custom-policy"><input type="checkbox" checked={!!details.policies}
            onChange={e=>setDetails({...details,policies:e.target.checked?initial.defaults:undefined})}/> Review or customize booking policies</label>
          {details.policies && <div className="registration-fields">
            <label>Confirmation<select value={policy.confirmation} onChange={e=>setPolicy({confirmation:e.target.value as Policies['confirmation']})}>
              <option value="instant">Instant</option><option value="approval">Hotel approval</option></select></label>
            <label>Advance (%)<input inputMode="decimal" value={policy.advance} onChange={e=>setPolicy({advance:e.target.value})}/></label>
            <label>Cancellation<select value={policy.cancellation} onChange={e=>setPolicy({cancellation:e.target.value as Policies['cancellation']})}>
              <option value="flexible">Free before arrival day</option><option value="moderate">48 hours</option>
              <option value="strict">7 days</option><option value="non-refundable">Non-refundable</option></select></label>
            <label>Check-in<input type="time" value={policy.arrival} onChange={e=>setPolicy({arrival:e.target.value})}/></label>
            <label>Checkout<input type="time" value={policy.departure} onChange={e=>setPolicy({departure:e.target.value})}/></label>
          </div>}</>}
        </section>}
        {step===4 && record.property_id && <Link to={'/partner/'+id+'/dashboard'}>View dashboard</Link>}
        {step===4 && <section><h2>{details.name || 'Review your listing'}</h2>
          {published && <p role="status">Published</p>}
          {record.status==='paused' && <p>{record.platform_paused?'Paused by Atithi. Contact support for clearance.':'Paused by owner.'} Existing bookings remain active.</p>}
          {cover}
          {missing.length>0 && !published && <p><strong>Still needed</strong> · {missing.map(k=>labels[k as keyof typeof labels]).join(', ')}</p>}
          <div className="team-line"><div><strong>Property</strong><p>{[details.kind,details.phone].filter(Boolean).join(' · ')}</p><p>{details.description}</p></div>
            {!published && <button type="button" className="secondary" onClick={()=>move(0)}>Edit property</button>}</div>
          <div className="team-line"><div><strong>Address</strong><p>{[details.address,details.locality,details.city,details.district,details.state,details.pin].filter(Boolean).join(', ')}</p></div>
            {!published && <button type="button" className="secondary" onClick={()=>move(1)}>Edit location</button>}</div>
          <div className="team-line"><div><strong>{draft?'Room and cover':'Inventory'}</strong>
            {draft?<p>{[details.room_type,details.room_number,details.capacity && details.capacity+' guests',details.rate && '₹'+details.rate+' per night'].filter(Boolean).join(' · ')}</p>:
              <p><Link to={'/partner/'+id+'/inventory'}>View current rooms, rates and meals</Link></p>}</div>
            {!published && <button type="button" className="secondary" onClick={()=>move(2)}>{draft?'Edit room and cover':'Edit cover'}</button>}</div>
          <div className="team-line"><div><strong>Booking terms</strong>
            {details.room_type || draft ? <><p>{policy.confirmation==='instant'?'Instant confirmation':'Hotel approval'} · {draft?policy.advance+'% advance':'Advance set by room type'}</p>
              <p>{({flexible:'Free cancellation before arrival day',moderate:'Free cancellation up to 48 hours before check-in',strict:'Free cancellation up to 7 days before check-in','non-refundable':'Non-refundable'})[policy.cancellation]}</p>
              <p>Check-in {policy.arrival} · Checkout {policy.departure} IST</p></> : <p>Existing category policies apply.</p>}
            {details.facilities && <p>{details.facilities.join(', ') || 'No facilities offered'}</p>}
            {draft && details.meal===null && <p>No meals offered</p>}
            {draft && details.meal && <p>{details.meal.category} · {details.meal.name} · ₹{details.meal.price}</p>}
          </div>{!published && <button type="button" className="secondary" onClick={()=>move(3)}>Optional details</button>}</div>
          {published ? confirm ? <><p>Pause new online bookings? Existing reservations will be kept.</p>
            <div className="team-controls"><button type="button" onClick={()=>mutation.mutate({action:'pause'})}>Confirm pause</button>
              <button type="button" className="secondary" onClick={()=>setConfirm(false)}>Cancel</button></div></> :
            <button type="button" onClick={()=>setConfirm(true)}>Pause listing</button> :
            <button type="button" disabled={!!missing.length || record.platform_paused || !record.property_id}
              onClick={()=>mutation.mutate({action:draft?'publish':'resume'})}>{draft?'Publish hotel':'Resume listing'}</button>}
        </section>}
        {section && <div className="team-controls">
          <button type="submit">Save section</button><Link to={'/partner/'+id+'/dashboard'}>Back to dashboard</Link>
        </div>}
        {!section && step<4 && <div className="team-controls">
          {step>0 && <button type="button" className="secondary" onClick={()=>move(step-1)}>Back</button>}
          <button type="button" className="secondary" onClick={()=>save(4)}>{draft?'Save draft':'Save changes'}</button>
          <button type="submit">{step===3?'Review listing':'Save and continue'}</button>
        </div>}
      </fieldset>
      {mutation.isPending && <p role="status">Saving listing…</p>}
      {mutation.isError && <p role="alert">{mutation.error.message} <button type="button" className="secondary"
        onClick={()=>window.location.reload()}>Reload saved version</button></p>}
    </form>
  </div>
}
