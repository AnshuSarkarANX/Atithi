import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { InventoryDenied, propertyInventory, type Change, type Dish, type RoomType, type Unit } from '@/api/propertyInventory'
import '../styles/team.css'
import '../styles/propertyInventory.css'

type Drafts = {type?:RoomType|null;room?:Unit|null;meal?:Dish|null}
type Kind = keyof Drafts
const names = {type:'room type',room:'room',meal:'meal'}
const labels = {type:'Room types',room:'Numbered rooms',meal:'Meals'}
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'})
const price = (value:string)=>money.format(Number(value))
const typeLabel = (t:RoomType)=>t.name+' · '+t.capacity+' guests · '+price(t.rate)

export default function PropertyInventory({session,propertyId}:{session:Session;propertyId:string}) {
  const [drafts,setDrafts]=useState<Drafts>({})
  const [confirm,setConfirm]=useState<string>()
  const cache=useQueryClient()
  const key=['property-inventory',session.user.id,propertyId]
  const token=session.access_token
  const query=useQuery({
    queryKey:key, gcTime:0,retry:false, refetchInterval:120000,
    queryFn:({signal})=>propertyInventory(token,propertyId,undefined,signal),
  })
  const close=(kind:Kind)=>setDrafts(prev=>({...prev,[kind]:undefined}))
  const save=useMutation({
    mutationFn:({body}:{body:Change;kind:Kind|'meal_policy';photo?:boolean})=>propertyInventory(token,propertyId,body),
    onMutate:()=>cache.cancelQueries({queryKey:key}),
    onSuccess:(next,{kind,photo})=>{
      cache.setQueryData(key,next)
      if(!photo&&kind!=='meal_policy') close(kind)
      setConfirm(undefined)
      for(const prefix of ['property-team','availability','owner-inventory','registration'])
        void cache.invalidateQueries({queryKey:[prefix]})
      toast.success(photo?'Gallery updated.':'Inventory saved.')
    },
  })
  const data=query.data
  const back=<Link to={'/partner/'+propertyId+'/dashboard'}>Back to dashboard</Link>
  const denied=query.error instanceof InventoryDenied || save.error instanceof InventoryDenied
  if(query.isPending) return <p role="status">Loading rooms and meals…</p>
  if(!data||denied) return <div className="team">{back}<p role="alert">{query.error?.message || save.error?.message}</p>
    <Link to="/partner">My hotels</Link> <button onClick={()=>void query.refetch().then(result=>{
      if(result.isSuccess) save.reset()
    })}>Retry</button></div>
  const stock=data
  const busy=save.isPending
  const types=new Map(stock.types.map(t=>[t.id,t]))
  function submit(event:FormEvent<HTMLFormElement>,kind:Kind) {
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const item=drafts[kind]
    const body:Record<string,unknown>={kind,...Object.fromEntries(form)}
    if(item) Object.assign(body,{id:item.id,version:item.version})
    if(kind==='type') {
      body.advance=body.advance || null
      const keys=['max_adults','max_children','max_total','included_adults','free_through','adult_from','extra_adult','paid_child','infants_allowed']
      body.child_policy=form.has('child_policy_enabled')?Object.fromEntries(keys.map(key=>[key,key==='infants_allowed'?form.has(key):['extra_adult','paid_child'].includes(key)?String(form.get(key)):Number(form.get(key))])):null
      for(const key of [...keys,'child_policy_enabled'])delete body[key]
    }
    else body.active=form.has('active')
    if(kind==='room') body.numbers=item?[body.numbers]:String(body.numbers).split(/[,\n]/).map(s=>s.trim()).filter(Boolean)
    save.mutate({kind,body})
  }
  function editor(kind:Kind) {
    const type=drafts.type,room=drafts.room,meal=drafts.meal
    const item=drafts[kind]
    if(item===undefined) return null
    return <form key={item?.id??'create'} className="stock-form" onSubmit={e=>submit(e,kind)}>
      <fieldset disabled={busy}>
        <legend>{item?'Edit ':'Add '}{kind==='room'&&!item?'rooms':names[kind]}</legend>
        <div className="stock-fields">
          {kind==='type' && <>
            <label>Type name<input required maxLength={100} name="name" defaultValue={type?.name} placeholder="Deluxe double"/></label>
            <label>Bed layout<input required maxLength={200} name="beds" defaultValue={type?.beds??''} placeholder="1 queen, 1 single"/></label>
            <label>Maximum guests<input required inputMode="numeric" name="capacity" defaultValue={type?.capacity}/></label>
            <label>Nightly rate including tax (₹)<input required inputMode="decimal" name="rate" defaultValue={type?.rate}/></label>
            <label>Advance (%)<input inputMode="decimal" name="advance" defaultValue={type?type.advance??'':'0'}/></label>
            <details className="child-policy" open={!!type?.child_policy}><summary>Child pricing and occupancy</summary>
              <label><input type="checkbox" name="child_policy_enabled" defaultChecked={!!type?.child_policy}/> Enable age-based pricing</label>
              <div className="stock-fields">
                <label>Maximum adults<input name="max_adults" type="number" min="1" defaultValue={type?.child_policy?.max_adults??type?.capacity??2}/></label>
                <label>Maximum children<input name="max_children" type="number" min="0" defaultValue={type?.child_policy?.max_children??type?.capacity??2}/></label>
                <label>Maximum total guests<input name="max_total" type="number" min="1" defaultValue={type?.child_policy?.max_total??type?.capacity??2}/></label>
                <label>Adults included in base rate<input name="included_adults" type="number" min="1" defaultValue={type?.child_policy?.included_adults??1}/></label>
                <label>Free children through age<input name="free_through" type="number" min="-1" max="17" defaultValue={type?.child_policy?.free_through??5}/></label>
                <label>Adult pricing from age<input name="adult_from" type="number" min="0" max="18" defaultValue={type?.child_policy?.adult_from??12}/></label>
                <label>Extra adult per night (₹)<input name="extra_adult" type="number" min="0" step=".01" defaultValue={type?.child_policy?.extra_adult??'0.00'}/></label>
                <label>Paid child per night (₹)<input name="paid_child" type="number" min="0" step=".01" defaultValue={type?.child_policy?.paid_child??'0.00'}/></label>
              </div>
              <label><input type="checkbox" name="infants_allowed" defaultChecked={type?.child_policy?.infants_allowed??true}/> Allow infants under 1</label>
              <p>Free children use existing bedding. Ages between the free and adult bands pay the child rate for an extra bed. All guests count toward maximum total.</p>
            </details>
            <p>Enter 0 for no deposit. Leave blank to disable advance booking. Changes apply to all rooms of this type.</p>
          </>}
          {kind==='room' && <>
            <label>Room type<select name="type_id" required defaultValue={room?.type_id??''}>
              <option value="">Select a type</option>{stock.types.map(t=><option key={t.id} value={t.id}>{typeLabel(t)}</option>)}
            </select></label>
            {room?<label>Room number<input required name="numbers" maxLength={32} defaultValue={room.number}/></label>:
              <label>Room numbers, separated by commas<textarea required name="numbers" rows={2} placeholder="101, 102, 103"/></label>}
            <label>Floor (optional)<input name="floor" maxLength={40} defaultValue={room?.floor}/></label>
            {!room && <p>Add up to 100 rooms on the same floor at once. Each number must be unique in this hotel.</p>}
          </>}
          {kind==='meal' && <>
            {!meal && <label>Meal code<input name="code" required maxLength={32} placeholder="BF01"/></label>}
            <label>Dish name<input name="name" required maxLength={100} defaultValue={meal?.name}/></label>
            <label>Category<select name="category" required defaultValue={meal?.category??''}>
              <option value="">Select a category</option><option>Breakfast</option><option>Lunch</option><option>Dinner</option>
            </select></label>
            <label>Price per serving (₹)<input name="price" inputMode="decimal" required defaultValue={meal?.price}/></label>
          </>}
          {kind!=='type' && <label className="stock-active"><input type="checkbox" name="active"
            defaultChecked={(kind==='room'?room:meal)?.active??true}/>Active</label>}
        </div>
        <div className="team-controls">
          <button type="submit">Save {kind==='room'&&!item?'rooms':names[kind]}</button>
          <button type="button" className="secondary" onClick={()=>close(kind)}>Cancel</button>
        </div>
      </fieldset>
    </form>
  }
  function gallery(type:RoomType) {
    const blocked=busy || drafts.type!==undefined
    return <details className="stock-gallery"><summary>Photos ({type.photos.length}/8)</summary>
      {drafts.type!==undefined && <p>Finish the room type edit before changing photos.</p>}
      <div className="stock-photos">{type.photos.map(({path,url},i)=><div key={path}>
        {url?<img loading="lazy" alt={type.name+' photo '+(i+1)} src={url}/>:<p>Preview unavailable</p>}
        {confirm===path?<div className="team-controls">
          <button disabled={blocked} onClick={()=>save.mutate({kind:'type',photo:true,
            body:{kind:'remove_photo',id:type.id,version:type.version,path}})}>Confirm removal</button>
          <button className="secondary" onClick={()=>setConfirm(undefined)}>Keep</button></div>:
          <button className="secondary" disabled={blocked} onClick={()=>setConfirm(path)}>Remove photo</button>}
      </div>)}</div>
      {type.photos.length<8 && <form className="team-controls" key={type.version} onSubmit={e=>{
        e.preventDefault()
        const body=new FormData(e.currentTarget)
        body.set('id',type.id)
        body.set('version',type.version)
        save.mutate({kind:'type',photo:true,body})
      }}>
        <label>JPEG, PNG or WebP up to 4 MB<input required type="file" name="photo" disabled={blocked} accept="image/jpeg,image/png,image/webp"/></label>
        <button disabled={blocked}>Upload photo</button>
      </form>}
    </details>
  }
  function section(kind:Kind) {
    const rows=kind==='type'?stock.types:kind==='room'?stock.rooms:stock.meals
    const editing=drafts[kind]!==undefined
    const needsType=kind==='room'&&!stock.types.length
    return <section id={'stock-'+kind} key={kind}>
      <div className="team-line"><h2>{labels[kind]} ({rows.length})</h2>
        <button disabled={busy||editing||needsType} onClick={()=>setDrafts({...drafts,[kind]:null})}>
          Add {kind==='room'?'rooms':names[kind]}</button></div>
      {kind==='meal'&&<details className="stock-gallery">
        <summary>Child meal pricing</summary>
        <p>{stock.meal_policy?
          'Free through age '+stock.meal_policy.free_through+', '+stock.meal_policy.child_percent+'% of adult price until age '+stock.meal_policy.adult_from+'.':
          'All guests currently pay the standard meal price.'}</p>
        {stock.meal_policy_revision===undefined?<p>Update the inventory service to configure child meal pricing.</p>:
          <form key={stock.meal_policy_revision} className="stock-form" onSubmit={event=>{
            event.preventDefault()
            const form=new FormData(event.currentTarget)
            save.mutate({kind:'meal_policy',body:{kind:'meal_policy',revision:stock.meal_policy_revision,meal_policy:{
              free_through:Number(form.get('free_through')),adult_from:Number(form.get('adult_from')),child_percent:Number(form.get('child_percent'))
            }}})
          }}>
            <fieldset disabled={busy||editing}>
              <div className="stock-fields">
                <label>Free meals through age<input name="free_through" type="number" required min="-1" max="17" defaultValue={stock.meal_policy?.free_through??5}/></label>
                <label>Adult meal price from age<input name="adult_from" type="number" required min="0" max="18" defaultValue={stock.meal_policy?.adult_from??12}/></label>
                <label>Between bands (% of adult price)<input name="child_percent" type="number" required min="0" max="100" defaultValue={stock.meal_policy?.child_percent??50}/></label>
              </div>
              <p>Enter −1 for no free age band. Applies to all meals at this hotel.</p>
              <div className="team-controls"><button type="submit">Save child meal pricing</button>
                {stock.meal_policy&&<button type="button" className="secondary" onClick={()=>save.mutate({kind:'meal_policy',
                  body:{kind:'meal_policy',revision:stock.meal_policy_revision,meal_policy:null}})}>Use standard meal pricing</button>}</div>
            </fieldset>
          </form>}
        {save.variables?.kind==='meal_policy'&&save.isError&&<p role="alert">{save.error.message}</p>}
      </details>}
      {editing && <p>Save or cancel this {names[kind]} before opening another. Other sections remain available.</p>}
      {save.variables?.kind===kind && save.isError && <p role="alert">{save.error.message}</p>}
      {drafts[kind]===null && editor(kind)}
      {!rows.length && !editing && <p>{needsType?'Add a room type first.':'No '+labels[kind].toLowerCase()+' yet.'}</p>}
      {rows.map(row=><div className="stock-item" key={row.id}>
        <div className="team-line">
          {'capacity' in row?<div><strong>{typeLabel(row)}</strong>
            <p>{row.beds||'Bed layout pending'} · {row.advance===null?'Advance booking off':row.advance+'% advance'}</p></div>:
          'number' in row?<div><strong>Room {row.number} · {types.get(row.type_id)?.name}</strong>
            <p>{row.floor && 'Floor '+row.floor+' · '}{row.active?'Active':'Inactive'}</p></div>:
          <div><strong>{row.name} · {price(row.price)}</strong><p>{row.category||'Choose a category'} · {row.code} · {row.active?'Active':'Unavailable'}</p></div>}
          <button className="secondary" disabled={busy||editing} onClick={()=>setDrafts({...drafts,[kind]:row})}
            aria-label={'Edit '+names[kind]+' '+('number' in row?row.number:row.name)}>Edit</button>
        </div>
        {drafts[kind]?.id===row.id && editor(kind)}
        {'photos' in row && gallery(row)}
      </div>)}
    </section>
  }
  return <div className="team stock">
    <div className="team-line">{back}<strong>{stock.name}</strong>
      <button className="secondary" disabled={query.isFetching||busy} onClick={()=>void query.refetch()}>Refresh</button></div>
    <nav aria-label="Inventory sections"><a href="#stock-type">Room types</a><a href="#stock-room">Numbered rooms</a><a href="#stock-meal">Meals</a></nav>
    {query.isError && <p role="alert">Refresh failed. Showing the last saved inventory.</p>}
    {busy && <p role="status">Saving inventory…</p>}
    {section('type')}{section('room')}{section('meal')}
  </div>
}
