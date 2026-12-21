import { Link, NavLink } from 'react-router-dom'
import { useAccountAccess } from '@/lib/useAccountAccess'
import { roleHome } from '@/lib/roleNavigation'
import { AlertLink } from './Messages'

export function RoleNavLinks() {
  const {session,role,account}=useAccountAccess()
  if(session&&!role)return <NavLink to="/account" end>My account</NavLink>
  return <>
    {role==='owner'?<NavLink to="/partner">My hotels</NavLink>:
      role==='staff'?<NavLink to={roleHome(account)}>Hotel dashboard</NavLink>:
      <><Link className="list-property-link" to="/partner/register">List your property</Link>
        {session&&<NavLink to="/account/bookings">My bookings</NavLink>}</>}
    {session&&role&&<AlertLink session={session}/>}
    <NavLink to="/account" end>{session?'My account':'Sign in'}</NavLink>
  </>
}
