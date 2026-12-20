import { PaymentLedger } from './Payments'
import { AlertLink } from './Messages'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { changeTeam, readTeam, type Access, type TeamAction, type TeamRole, type Period } from '@/api/team'
import '../styles/team.css'
import { Dashboard, MyHotels } from './HotelWorkspace'

const roles = { owner: 'Owner', manager: 'Manager', receptionist: 'Receptionist' }
const messages = {
  invite: 'Invitation created.', accept: 'Invitation accepted.', decline: 'Invitation declined.',
  cancel: 'Invitation cancelled.', revoke: 'Access removed.', change_role: 'Role updated.',
}
const teamPath = (id: string) => '/partner/' + id + '/team'
const expires = (date: string) => new Date(date).toLocaleDateString('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
})

function RoleOptions() {
  return <><option value="receptionist">Receptionist</option><option value="manager">Manager</option></>
}

export default function PropertyTeam({ session, propertyId, dashboard }: { session: Session; propertyId?: string; dashboard:boolean }) {
  const navigate = useNavigate()
  const cache = useQueryClient()
  const [email, setEmail] = useState('')
  const [removing, setRemoving] = useState<string>()
  const key = ['property-team', session.user.id]
  const [range,setRange]=useState<Period>({period:'week'})
  const period=dashboard?range:undefined
  const query = useQuery<Access>({
    queryKey: [...key, propertyId,period], retry: false, gcTime: 0, refetchInterval: 30000,
    placeholderData: (previous,prior) => dashboard && prior?.queryKey[1]===session.user.id &&
      prior.queryKey[2]===propertyId ? previous : undefined,
    queryFn: ({ signal }) => readTeam(session.access_token, propertyId, signal,period),
  })
  const mutation = useMutation({
    mutationFn: (action: TeamAction) => changeTeam(session.access_token, action),
    onSuccess: (_, action) => {
      if (action.action === 'invite') setEmail('')
      setRemoving(undefined)
      toast.success(messages[action.action])
    },
    onSettled: () => cache.invalidateQueries({ queryKey: key }),
  })
  const data = query.data
  const hotel = data?.hotels.find(item => item.id === propertyId)
  const back = propertyId && <Link to="/partner">All my hotels</Link>
  if (query.isPending) return <p role="status">Checking hotel access…</p>
  if (!data || data.denied || (propertyId && !hotel)) return <div className="team">
    {back}<p role="alert">{query.error?.message ?? data?.denied ?? 'You no longer have access to this hotel.'}</p>
    <button onClick={() => void query.refetch()}>Retry</button>
    {dashboard&&range.period!=='week'&&<button onClick={()=>setRange({period:'week'})}>Reset dates</button>}</div>
  const busy = mutation.isPending
  const submit = mutation.mutate
  return <div className="team">
    <div className="team-line">{back}<span>Signed in as {session.user.email}</span></div>
    {mutation.isError && <p role="alert">{mutation.error.message}</p>}
    {query.isError && <p role="alert">Refresh failed. Showing the last saved view. <button onClick={()=>void query.refetch()}>Retry</button></p>}
    {data.as_of && <p>Updated {new Date(data.as_of).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})} IST</p>}
    {dashboard&&hotel&&hotel.status!=='draft'&&<nav className="team-line" aria-label="Hotel inbox">
      <Link to={'/partner/'+hotel.id+'/inquiries'}>Guest inquiries</Link>
      <AlertLink session={session} hotel={hotel.id}/>
    </nav>}
    {dashboard && hotel ? <><Dashboard hotel={hotel} hotels={data.hotels} range={range} onChange={setRange} loading={query.isPlaceholderData}/>
      {hotel.status!=='draft'&&hotel.role!=='receptionist'&&<PaymentLedger session={session} hotel={hotel.id}/>}</> : !hotel ? <>
      {data.invitations.length > 0 && <section><h2>Invitations</h2>
        {data.invitations.map(invite => <div className="team-line" key={invite.id}>
          <div><strong>{invite.name}</strong><p>{roles[invite.role]} · Expires {expires(invite.expires_at)}</p></div>
          <div className="team-controls">{(['accept','decline'] as const).map(action =>
            <button key={action} disabled={busy} className={action === 'decline' ? 'secondary' : ''}
              onClick={() => submit({ action, property_id: invite.property_id, invitation_id: invite.id })}>
              {action === 'accept' ? 'Accept' : 'Decline'}</button>)}</div>
        </div>)}</section>}
      <MyHotels hotels={data.hotels}/>
    </> : <>
      <section><div className="team-line"><div><h2>{hotel.name}</h2><p>{hotel.locality} · {roles[hotel.role]}</p></div>
        {data.hotels.length > 1 && <label>Switch hotel<select value={hotel.id} disabled={busy}
          onChange={event => navigate(teamPath(event.target.value))}>
          {data.hotels.map(h => <option value={h.id} key={h.id}>{h.name} · {h.locality}</option>)}
        </select></label>}</div>
        {hotel.role !== 'owner' && <p>Only owners can invite people or change team access.</p>}
      </section>
      {hotel.role === 'owner' && <>
        <section><h2>Invite a team member</h2>
          <p>Invitations appear in My hotels for seven days. Ask the recipient to sign in with this Google account.</p>
          <form className="team-controls" onSubmit={event => {
            event.preventDefault()
            const role = new FormData(event.currentTarget).get('role') as TeamRole
            submit({ action: 'invite', property_id: hotel.id, email, role })
          }}>
            <label>Google account email<input type="email" autoComplete="off" required maxLength={254}
              value={email} onChange={event => setEmail(event.target.value)} disabled={busy} /></label>
            <label>Role<select name="role" disabled={busy}><RoleOptions /></select></label>
            <button disabled={busy}>Create invitation</button>
          </form>
        </section>
        {!!data.pending?.length && <section><h2>Pending invitations</h2>
          {data.pending.map(item => <div className="team-line" key={item.id}>
            <div><strong>{item.email}</strong><p>{roles[item.role]} · Expires {expires(item.expires_at)}</p></div>
            <button className="secondary" disabled={busy} onClick={() => submit({ action: 'cancel',
              property_id: hotel.id, invitation_id: item.id })}>Cancel invitation</button>
          </div>)}</section>}
        <section><h2>Team members</h2>
          {data.members?.map(member => <div key={member.id} className="team-line">
            <strong>{member.email}</strong>
            {member.role === 'owner' ? <span>Owner</span> : removing === member.id ? <div className="team-controls">
              <button disabled={busy} onClick={() => submit({ action: 'revoke', property_id: hotel.id,
                member_id: member.id })}>Confirm removal</button>
              <button className="secondary" onClick={() => setRemoving(undefined)} disabled={busy}>Cancel</button>
            </div> : <div className="team-controls">
              <select aria-label={'Role for ' + member.email} value={member.role} disabled={busy}
                onChange={event => submit({ action: 'change_role', property_id: hotel.id,
                  member_id: member.id, role: event.target.value as TeamRole })}><RoleOptions /></select>
              <button className="secondary" disabled={busy} onClick={() => setRemoving(member.id)}>Remove access</button>
            </div>}
          </div>)}
        </section>
      </>}
    </>}
  </div>
}
