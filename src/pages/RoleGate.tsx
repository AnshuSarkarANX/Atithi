import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAccountAccess } from '@/lib/useAccountAccess'
import { roleAllows,roleHome } from '@/lib/roleNavigation'

export function RoleGate({children}:{children:ReactNode}) {
  const access=useAccountAccess()
  const location=useLocation()
  if(access.session===undefined)return <main className="booking-page"><p role="status">Checking your session…</p></main>
  if(access.session&&!access.account) {
    if(access.profile.isError)return location.pathname==='/account'?children:<Navigate to="/account" replace/>
    return <main className="booking-page"><p role="status">Loading your account…</p></main>
  }
  if(access.account&&!roleAllows(access.account,location.pathname)) {
    const home=roleHome(access.account)
    return <Navigate to={home} replace/>
  }
  return children
}
