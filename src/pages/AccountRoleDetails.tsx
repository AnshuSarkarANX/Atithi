import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { changeTeam, readInvitation } from '@/api/team'
import { staffActiveStays } from '@/api/reservations'
import '../styles/team.css'

const day=(value:string)=>new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const designation={manager:'Manager',receptionist:'Receptionist'}

export function InvitationDetails({session,id}:{session:Session;id:string}) {
  const cache=useQueryClient()
  const navigate=useNavigate()
  const [acknowledged,setAcknowledged]=useState(false)
  const query=useQuery({queryKey:['invitation-preview',session.user.id,id],retry:false,gcTime:0,
    queryFn:({signal})=>readInvitation(session.access_token,id,signal)})
  const invitation=query.data
  const decision=useMutation({
    mutationFn:(action:'accept'|'decline')=>changeTeam(session.access_token,action==='accept'
      ? {action,property_id:invitation!.property_id,invitation_id:id,acknowledge_bookings:acknowledged}
      : {action,property_id:invitation!.property_id,invitation_id:id}),
    onSuccess:async(_,action)=>{
      await Promise.all([
        cache.invalidateQueries({queryKey:['account-profile',session.user.id]}),
        cache.invalidateQueries({queryKey:['property-team',session.user.id]}),
        cache.invalidateQueries({queryKey:['communications',session.user.id]}),
      ])
      navigate(action==='accept'?'/partner/'+invitation!.property_id+'/dashboard':'/account/alerts',{replace:true})
    },
    onError:()=>{void query.refetch()},
  })
  if(query.isPending)return <p role="status">Loading invitation…</p>
  if(!invitation||query.isError)return <div className="team"><p role="alert">{query.error?.message??'Invitation unavailable.'}</p>
    <Link to="/account/alerts">Back to notifications</Link></div>
  return <div className="team invitation-preview">
    <section>
      <div className="team-line"><div><h2>{invitation.name}</h2><p>{invitation.location}</p></div>
        <p>{designation[invitation.role]} · Expires {day(invitation.expires_at)}</p></div>
      {!!invitation.photos.length&&<div className="invitation-photos">{invitation.photos.map((photo,index)=>
        <img key={photo} src={photo} alt={invitation.name+' photo '+(index+1)} loading={index?'lazy':'eager'}/>)}</div>}
      <h3>Description</h3><p>{invitation.description||'Description unavailable.'}</p>
      {!!invitation.facilities.length&&<><h3>Amenities</h3><p>{invitation.facilities.join(' · ')}</p></>}
      {(invitation.address||invitation.phone)&&<><h3>Location and contact</h3>
        <p>{invitation.address}</p>{invitation.phone&&<p>{invitation.phone}</p>}</>}
    </section>
    <section>
      <h2>Accept staff access</h2><p>Your account will switch to staff at {invitation.name}. Use a separate guest account to book stays.</p>
      {invitation.has_active_bookings&&<fieldset>
        <legend>Existing bookings</legend>
        <p>Your booking history will be hidden. Active stays remain read-only in My account. You can ask the hotel for booking details when you arrive.</p>
        <label className="invitation-consent"><input type="checkbox" checked={acknowledged} onChange={event=>setAcknowledged(event.target.checked)}/> I understand how my booking access will change.</label>
      </fieldset>}
      {decision.isError&&<p role="alert">{decision.error.message}</p>}
      <div className="team-controls">
        <button disabled={decision.isPending||(invitation.has_active_bookings&&!acknowledged)} onClick={()=>decision.mutate('accept')}>Accept invitation</button>
        <button className="secondary" disabled={decision.isPending} onClick={()=>decision.mutate('decline')}>Decline</button>
      </div>
    </section>
  </div>
}

export function StaffBookings({session}:{session:Session}) {
  const query=useQuery({queryKey:['staff-active',session.user.id],queryFn:()=>staffActiveStays(session.access_token),retry:false,gcTime:0})
  if(query.isPending)return <p role="status">Checking active bookings…</p>
  if(query.isError)return <p role="alert">{query.error.message} <button onClick={()=>void query.refetch()}>Retry</button></p>
  if(!query.data.length)return null
  return <section className="team"><h2>Active personal bookings</h2><p>Read-only. Contact the hotel for help with your stay.</p>
    {query.data.map(stay=><article key={stay.id} className="team-line">
      <div><strong>{stay.hotel}</strong><p>{day(stay.check_in)} – {day(stay.check_out)} · {stay.guests} guest{stay.guests===1?'':'s'}</p></div>
      <span>{stay.status.replaceAll('_',' ')}</span></article>)}
  </section>
}
