import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { selection, type Choice } from '@/api/selection'
import { nextDay, propertyToday } from '@/lib/stay'
import { rupees } from './MealPicker'

export function plansForDates(choices:Choice[],arrival:string,departure:string):Choice[] {
  return choices.map(choice=>({...choice,plan:Object.fromEntries(
    Object.entries(choice.plan).filter(([day])=>day==='daily'||(day>=arrival&&day<departure)),
  )}))
}

export function HotelDates({search,arrival,departure,choices,close,confirm}:{
  search:string;arrival:string;departure:string;choices:Choice[];close:()=>void
  confirm:(search:string,choices:Choice[])=>void
}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const today=propertyToday()
  const [start,setStart]=useState(arrival)
  const [end,setEnd]=useState(departure)
  const [debounced,setDebounced]=useState({start,end})
  const [useRecommended,setUseRecommended]=useState(false)
  const valid=!!start&&!!end&&start>=today&&end>start
  const settled=start===debounced.start&&end===debounced.end
  useLayoutEffect(()=>{
    const element=dialog.current!
    element.showModal()
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{element.close();document.body.style.overflow=overflow}
  },[])
  useEffect(()=>{
    const timer=setTimeout(()=>setDebounced({start,end}),280)
    return ()=>clearTimeout(timer)
  },[start,end])
  const params=new URLSearchParams(search)
  params.set('check_in',debounced.start)
  params.set('check_out',debounced.end)
  const previewSearch=params.toString()
  const hotel=useQuery({
    queryKey:['hotel-dates',previewSearch],queryFn:({signal})=>selection(previewSearch,signal),
    enabled:valid&&settled,retry:false,gcTime:0,
  })
  const published=hotel.data?.status==='published'?hotel.data:undefined
  const nextChoices=useRecommended||!choices.length?published?.choices??[]:
    plansForDates(choices,debounced.start,debounced.end)
  const estimate=useQuery({
    queryKey:['hotel-date-estimate',previewSearch,nextChoices],
    queryFn:({signal})=>selection(previewSearch,signal,nextChoices),
    enabled:valid&&settled&&!!published&&nextChoices.length>0,retry:false,gcTime:0,
  })
  const total=valid&&settled&&!estimate.isFetching?estimate.data:undefined
  const empty=valid&&settled&&!!published&&!nextChoices.length
  const canConfirm=valid&&settled&&!hotel.isFetching&&!!published&&(!!total&&!estimate.isError||empty)
  return <dialog ref={dialog} className="hotel-date-dialog" aria-labelledby="date-dialog-title"
    onCancel={close} onClick={event=>{if(event.target===event.currentTarget)close()}}>
    <div className="hotel-date-content">
      <div className="hotel-section-heading"><h2 id="date-dialog-title">Change dates</h2>
        <button type="button" className="hotel-secondary" aria-label="Close change dates" onClick={close}>Close</button></div>
      <div className="date-dialog-fields">
        <label>Check-in<input type="date" min={today} value={start} onChange={e=>{
          const value=e.target.value
          setStart(value);setUseRecommended(false)
          if(value&&end<=value)setEnd(nextDay(value))
        }}/></label>
        <label>Check-out<input type="date" min={nextDay(start)} value={end} onChange={e=>{
          setEnd(e.target.value);setUseRecommended(false)
        }}/></label>
      </div>
      {!valid&&<p role="alert">Choose check-in today or later and a later check-out.</p>}
      {valid&&(!settled||hotel.isFetching||estimate.isFetching)&&<p role="status">Checking rooms and prices…</p>}
      {valid&&settled&&hotel.isError&&<p role="alert">{hotel.error.message} <button type="button" onClick={()=>void hotel.refetch()}>Retry</button></p>}
      {valid&&settled&&hotel.data&&hotel.data.status!=='published'&&<p role="alert">This hotel is unavailable for online booking.</p>}
      {valid&&settled&&published&&estimate.isError&&<div role="alert"><p>{estimate.error.message}</p>
        <button type="button" className="hotel-secondary" onClick={()=>void estimate.refetch()}>Retry price</button>
        {!useRecommended&&<button type="button" className="hotel-secondary" onClick={()=>setUseRecommended(true)}>Check recommended rooms</button>}
      </div>}
      {empty&&<p role="status">No rooms fit your party on these dates.</p>}
      {total&&!estimate.isError&&<div className="date-preview" role="status">
        <p>{(Date.parse(end)-Date.parse(start))/86400000} nights · {nextChoices.length} rooms</p>
        <div className="stay-line"><span>Rooms</span><strong>{rupees.format(Number(total.rooms))}</strong></div>
        <div className="stay-line"><span>Meals</span><strong>{rupees.format(Number(total.meals))}</strong></div>
        <div className="stay-line stay-sum"><span>Total with tax</span><strong>{rupees.format(Number(total.total))}</strong></div>
        {useRecommended&&<p>Confirming will use the available recommended rooms and reset meal selections.</p>}
      </div>}
      <button type="button" className="hotel-action" disabled={!canConfirm}
        onClick={()=>confirm(previewSearch,nextChoices)}>Confirm dates</button>
    </div>
  </dialog>
}
