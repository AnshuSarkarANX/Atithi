import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { draftKey, useAccountAccess } from '@/lib/useAccountAccess'
import { OwnerInventory } from './OwnerInventory'
import { MyBookings, ReservationForm } from './Reservations'
import { pendingDraft, Inbox, InquiryForm } from './Inquiries'
import { NotificationLink } from './NotificationLink'

type AccountView = 'account' | 'inventory' | 'reserve' | 'bookings' | 'inquiry' | 'mine' | 'owner_inquiries' | 'notifications' | 'history'
const communicationPaths = ['/inquiry', '/account/inquiries', '/account/owner-inquiries', '/account/notifications', '/account/notifications/history']

function Account({ view, access }: { view: AccountView; access: ReturnType<typeof useAccountAccess> }) {
  const client = supabase
  const { session, profile, role, showGuestActions } = access
  const navigate = useNavigate()
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const reservationKey = ['room', 'check_in', 'check_out', 'guests'].map(key => params.get(key)).join('|')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (view !== 'account' || session === undefined) return
    const url = new URL(window.location.href)
    const fragment = new URLSearchParams(url.hash.slice(1))
    const callbackFailed = url.searchParams.has('error') || fragment.has('error')
    const hasCode = url.searchParams.has('code')
    if (session && !callbackFailed && url.pathname === '/account') {
      const target = sessionStorage.getItem('atithi-return-after-login')
      sessionStorage.removeItem('atithi-return-after-login')
      if (target === '/inquiry') {
        const draft = sessionStorage.getItem(pendingDraft)
        if (draft) sessionStorage.setItem(draftKey(session.user.id), draft)
        sessionStorage.removeItem(pendingDraft)
      }
      if (target && (target.startsWith('/reserve?') || ['/account/bookings', ...communicationPaths].includes(target.split('?')[0]))) {
        navigate(target, { replace: true })
      }
    }
    if (callbackFailed || (hasCode && !session)) {
      setMessage('Google sign-in did not finish. Please try again.')
      window.history.replaceState(window.history.state, '', '/account')
    }
  }, [session, view, navigate])

  async function changeSession() {
    if (!client) return
    setBusy(true)
    setMessage('')
    try {
      if (session) {
        const { error } = await client.auth.signOut({ scope: 'local' })
        if (error) throw error
      } else {
        if (view === 'reserve' || view === 'bookings' || communicationPaths.includes(location.pathname)) {
          sessionStorage.setItem('atithi-return-after-login', location.pathname + location.search)
        } else if (view !== 'account') sessionStorage.removeItem('atithi-return-after-login')
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: new URL('/account', window.location.origin).href },
        })
        if (error) throw error
      }
    } catch {
      setMessage(session ? 'Sign-out failed. Please try again.' : 'Could not start Google sign-in. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!client) return <p>Set the Supabase project URL and publishable key to enable sign-in.</p>
  if (session === undefined) return <p role="status">Checking your session…</p>
  return <>
    {session && <section aria-label="Signed-in account" aria-live="polite">
      <p>Signed in as {session.user.email ?? 'a guest'}.</p>
      {profile.isPending && <p>Loading your account…</p>}
      {profile.isError && <><p>{profile.error.message}</p><button onClick={() => void profile.refetch()} disabled={profile.isFetching}>Retry account</button></>}
      {profile.isSuccess && <p>Account role: {profile.data}</p>}
      {view === 'account' && role === 'guest' && <><p><Link to="/account/bookings">My bookings</Link></p>
        <p><Link to="/account/inquiries">My inquiries</Link></p></>}
      {role && <p><NotificationLink session={session} role={role} /></p>}
      {view === 'account' && role === 'owner' && <p><Link to="/account/owner-inquiries">Guest inquiries</Link></p>}
      {role === 'owner' && view === 'account' && <Link to="/account/inventory">Manage inventory</Link>}
    </section>}
    {view === 'inventory' && profile.isSuccess && session && (profile.data === 'owner'
      ? <OwnerInventory key={session.user.id} session={session} />
      : <p>An owner account is required to manage inventory.</p>)}
    {view === 'reserve' && showGuestActions && (session
      ? <ReservationForm key={session.user.id + reservationKey} session={session} />
      : <p>Sign in to review your quote and hold this room.</p>)}
    {view === 'bookings' && session && role === 'guest' && <MyBookings key={session.user.id} session={session} />}
    {view === 'inquiry' && showGuestActions && <InquiryForm key={session?.user.id ?? 'signed-out'} session={session} busy={busy} signIn={changeSession} />}
    {session && role && ((view === 'mine' && role === 'guest') || view === 'notifications' || view === 'history' || (view === 'owner_inquiries' && role === 'owner')) &&
      <Inbox key={session.user.id + view} view={view === 'history' ? 'notifications' : view} recent={view === 'notifications'} session={session} role={role} />}
    {view === 'owner_inquiries' && profile.isSuccess && profile.data !== 'owner' && <p>Owner access required.</p>}
    {message && <p role="alert">{message}</p>}
    {(view !== 'inquiry' || session) && <button disabled={busy} onClick={() => void changeSession()}>
      {session ? 'Sign out' : 'Continue with Google'}
    </button>}
  </>
}

export function AccountPage({ view = 'account' }: { view?: AccountView }) {
  const access = useAccountAccess()
  const guestView = ['inquiry', 'mine', 'bookings', 'reserve'].includes(view)
  if (guestView && (access.role === 'owner' || access.role === 'staff')) return <Navigate to="/account" replace />
  const titles = { account: 'My account', inventory: 'Inventory', reserve: 'Reserve a room', bookings: 'My bookings',
    inquiry: 'Ask the hotel', mine: 'My inquiries', notifications: 'New notifications', history: 'Notification history', owner_inquiries: 'Guest inquiries' }
  return <main className={view !== 'account' && view !== 'inventory' ? 'booking-page' : undefined}>
    <Link to={view === 'account' ? '/' : '/account'}>{view === 'account' ? 'Back to Atithi' : 'Back to account'}</Link>
    <h1>{guestView && !access.showGuestActions ? 'My account' : titles[view]}</h1>
    <Account view={view} access={access} />
  </main>
}
