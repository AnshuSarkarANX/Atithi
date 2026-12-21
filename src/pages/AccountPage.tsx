import { AlertLink,AskHotel,Messages } from './Messages'
import { Checkout } from './Checkout'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { draftKey, useAccountAccess } from '@/lib/useAccountAccess'
import { useMobileMenu } from '@/lib/useMobileMenu'
import { OwnerInventory } from './OwnerInventory'
import { MyBookings, ReservationForm } from './Reservations'
import { pendingDraft, Inbox, InquiryForm } from './Inquiries'
import { OwnerNavigation } from './OwnerWorkspace'
import { InvitationDetails, StaffBookings } from './AccountRoleDetails'
import { roleHome } from '@/lib/roleNavigation'

const PortfolioHome = lazy(() => import('./PortfolioHome').then(module => ({default:module.PortfolioHome})))
const Reports = lazy(() => import('./Reports'))
const Platform = lazy(() => import('./Platform'))
const Calendar = lazy(() => import('./Calendar'))
const FrontDesk = lazy(() => import('./FrontDesk'))
const Rates = lazy(() => import('./Rates'))
const PropertyInventory = lazy(() => import('./PropertyInventory'))
const PropertyTeam = lazy(() => import('./PropertyTeam'))
const Registration = lazy(() => import('./Registration'))
type AccountView = 'portfolio' | 'invitation' | 'platform' | 'reports' | 'ask' | 'messages' | 'alerts' | 'calendar' | 'desk' | 'checkout' | 'account' | 'inventory' | 'reserve' | 'bookings' | 'inquiry' | 'mine' | 'owner_inquiries' | 'team' | 'registration' | 'dashboard' | 'property_inventory' | 'rates'
const communicationPaths = ['/admin', '/ask', '/account/messages', '/account/alerts', '/account/invitation', '/inquiry', '/account/inquiries', '/account/owner-inquiries']

function Account({ view, access }: { view: AccountView; access: ReturnType<typeof useAccountAccess> }) {
  const client = supabase
  const { propertyId } = useParams()
  const { session, profile, role, legacyOwner, showGuestActions } = access
  const navigate = useNavigate()
  const location = useLocation()
  const partner = location.pathname==='/partner'||location.pathname.startsWith('/partner/')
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
    if (session && role && !callbackFailed && url.pathname === '/account') {
      const target = sessionStorage.getItem('atithi-return-after-login')
      sessionStorage.removeItem('atithi-return-after-login')
      if(target?.startsWith('/ask?')){
        const question=new URLSearchParams(target.split('?')[1])
        const suffix=question.get('booking')?'booking:'+question.get('booking'):'hotel:'+question.get('hotel')
        const pending='atithi-question:visitor:'+suffix
        const draft=sessionStorage.getItem(pending)
        if(draft)sessionStorage.setItem('atithi-question:'+session.user.id+':'+suffix,draft)
        sessionStorage.removeItem(pending)
      }
      if (target === '/inquiry') {
        const draft = sessionStorage.getItem(pendingDraft)
        if (draft) sessionStorage.setItem(draftKey(session.user.id), draft)
        sessionStorage.removeItem(pendingDraft)
      }
      if (target && (target==='/' || target.startsWith('/checkout?') || target.startsWith('/reserve?') || /^\/partner(?:\/register|\/[a-f\d-]{36}\/(?:team|registration|dashboard|inventory|rates|calendar|reports|front-desk|inquiries|notifications))?$/i.test(target.split('?')[0]) || ['/account/bookings', ...communicationPaths].includes(target.split('?')[0]))) {
        navigate(target, { replace: true })
      }
    }
    if (callbackFailed || (hasCode && !session)) {
      setMessage('Google sign-in did not finish. Please try again.')
      window.history.replaceState(window.history.state, '', '/account')
    }
  }, [session, role, view, navigate])

  async function changeSession() {
    if (!client) return
    setBusy(true)
    setMessage('')
    try {
      if (session) {
        const { error } = await client.auth.signOut({ scope: 'local' })
        if (error) throw error
        toast.success('Signed out.')
      } else {
        if (partner) {
          sessionStorage.setItem('atithi-return-after-login', location.pathname + location.search)
        } else if (view === 'checkout' || view === 'reserve' || view === 'bookings' || communicationPaths.includes(location.pathname)) {
          sessionStorage.setItem('atithi-return-after-login', location.pathname + location.search)
        } else if (view === 'account') sessionStorage.setItem('atithi-return-after-login','/')
        else sessionStorage.removeItem('atithi-return-after-login')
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
    {view==='portfolio'&&session&&role==='owner'&&<Suspense fallback={<p role="status">Loading hotels...</p>}><PortfolioHome session={session}/></Suspense>}
    {view==='reports'&&propertyId&&(session?<Suspense fallback={<p role="status">Loading report…</p>}>
      <Reports key={session.user.id+propertyId} session={session} hotel={propertyId}/></Suspense>:<p>Sign in with your hotel account.</p>)}
    {view==='platform'&&(session?<Suspense fallback={<p role="status">Loading platform…</p>}>
      <Platform key={session.user.id} session={session}/></Suspense>:<p>Sign in with your platform account.</p>)}
    {view==='invitation'&&(session&&params.get('id')?<InvitationDetails key={params.get('id')} session={session} id={params.get('id')!}/>:<p>Sign in to open your invitation.</p>)}
    {view==='ask'&&<AskHotel key={(session?.user.id??'visitor')+location.search} session={session} busy={busy} signIn={changeSession}/>}
    {(view==='messages'||view==='alerts')&&(session?<Messages session={session} hotel={propertyId}
      key={session.user.id+location.pathname+location.search} notifications={view==='alerts'}/>:<p>Sign in to open this inbox.</p>)}
    {(view === 'team' || view === 'dashboard') && (session ? <Suspense fallback={<p role="status">Loading hotels…</p>}>
      <PropertyTeam dashboard={view === 'dashboard'} key={session.user.id + propertyId} session={session} propertyId={propertyId} />
    </Suspense> : <p>Sign in with the Google account that received your invitation.</p>)}
    {view === 'calendar' && propertyId && (session ? <Suspense fallback={<p role="status">Loading calendar…</p>}>
      <Calendar key={session.user.id+propertyId} session={session} hotel={propertyId}/>
    </Suspense> : <p>Sign in with your hotel account to open the calendar.</p>)}
    {view === 'desk' && propertyId && (session ? <Suspense fallback={<p role="status">Loading front desk…</p>}>
      <FrontDesk key={session.user.id+propertyId+location.search} session={session} hotel={propertyId}/>
    </Suspense> : <p>Sign in with your hotel account to open the front desk.</p>)}
    {view === 'rates' && propertyId && (session ? <Suspense fallback={<p role="status">Loading rates…</p>}>
      <Rates key={session.user.id + propertyId} session={session} propertyId={propertyId} />
    </Suspense> : <p>Sign in with your hotel account to manage rates.</p>)}
    {view === 'property_inventory' && propertyId && (session ? <Suspense fallback={<p role="status">Loading inventory…</p>}>
      <PropertyInventory key={session.user.id + propertyId} session={session} propertyId={propertyId} />
    </Suspense> : <p>Sign in with your hotel account to manage rooms and meals.</p>)}
    {view === 'registration' && (session ? <Suspense fallback={<p role="status">Loading registration…</p>}>
      <Registration key={session.user.id + propertyId} session={session} propertyId={propertyId} />
    </Suspense> : <p>Sign in with Google to save your listing and manage this hotel.</p>)}
    {session && !partner && !['platform','ask','messages','alerts','invitation','portfolio'].includes(view) && (!legacyOwner||view==='account') && <section className={view === 'account' ? 'account-summary account-summary-home' : 'account-summary'} aria-label="Signed-in account" aria-live="polite">
      <p>Signed in as {session.user.email ?? 'a guest'}.</p>
      {profile.isPending && <p>Loading your account…</p>}
      {profile.isError && <><p>{profile.error.message}</p><button onClick={() => void profile.refetch()} disabled={profile.isFetching}>Retry account</button></>}
      {profile.isSuccess && <p>Account role: {role}</p>}
      {view === 'account' && role==='owner' && <p><Link to="/partner">My hotels</Link></p>}
      {view === 'account' && role==='staff' && <p><Link to={roleHome(access.account)}>Hotel dashboard</Link></p>}
      {view === 'account' && legacyOwner && <p><Link to="/account/inventory">Legacy hotel inventory</Link> · <Link to="/account/owner-inquiries">Legacy hotel inquiries</Link></p>}
      {view === 'account' && role === 'guest' && <><p><Link to="/account/bookings">My bookings</Link></p>
        <p><Link to="/account/inquiries">Legacy inquiries</Link></p></>}
      {view==='account'&&role==='guest'&&<><p><Link to="/account/messages">My inquiries</Link></p><p><AlertLink session={session}/></p></>}
    </section>}
    {view === 'account' && role==='staff' && session && <StaffBookings session={session}/>}
    {view === 'inventory' && profile.isSuccess && session && (legacyOwner
      ? <OwnerInventory key={session.user.id} session={session} />
      : <p>Owner access to Moi Achhin Hotel &amp; Lodging is required.</p>)}
    {view === 'reserve' && showGuestActions && (session
      ? <ReservationForm key={session.user.id + reservationKey} session={session} />
      : <p>Sign in to review your quote and hold this room.</p>)}
    {view === 'checkout' && (session ? <Checkout session={session} key={session.user.id+location.search} /> : <p>Continue with Google to review your stay. Your room and meal selections will be kept in this tab.</p>)}
    {view==='bookings'&&session&&<p><Link to="/account/messages">My inquiries</Link> · <AlertLink session={session}/></p>}
    {view === 'bookings' && session && <MyBookings key={session.user.id} session={session} />}
    {view === 'inquiry' && showGuestActions && <InquiryForm key={session?.user.id ?? 'signed-out'} session={session} busy={busy} signIn={changeSession} />}
    {session && role && ((view === 'mine' && role === 'guest') || (view === 'owner_inquiries' && legacyOwner)) &&
      <Inbox key={session.user.id + view} view={view} session={session} role={role} />}
    {view === 'owner_inquiries' && profile.isSuccess && !legacyOwner && <p>Owner access to Moi Achhin Hotel &amp; Lodging is required.</p>}
    {message && <p role="alert">{message}</p>}
    {(session ? view === 'account' : !['ask','inquiry'].includes(view)) && <button className="account-session-button" disabled={busy} onClick={() => void changeSession()}>
      {session ? 'Sign out' : 'Continue with Google'}
    </button>}
  </>
}

export function AccountPage({ view = 'account' }: { view?: AccountView }) {
  const access = useAccountAccess()
  const location = useLocation()
  const partner = location.pathname==='/partner'||location.pathname.startsWith('/partner/')
  const { headerRef, menuOpen, setMenuOpen } = useMobileMenu()
  const guestView = ['inquiry', 'mine', 'reserve'].includes(view)
  if (guestView && (access.role === 'owner' || access.role === 'staff')) return <Navigate to="/account" replace />
  const marketplace = ['platform','ask','messages','alerts'].includes(view)||view==='checkout'||view==='bookings'
  const brand = view==='portfolio' || view === 'invitation' || view === 'account' || partner || marketplace ? 'Atithi' : 'Moi Achhin Hotel & Lodging'
  const titles = { portfolio:'Hotels',invitation:'Staff invitation',platform:'Platform operations',reports:'Hotel reports',ask:'Ask the hotel',messages:partner?'Guest inquiries':'My inquiries',alerts:'Notifications', calendar:'Room calendar', desk: 'Front desk', checkout:'Guest details', rates: 'Rates and availability', property_inventory: 'Rooms and meals', dashboard: 'Hotel dashboard', account: 'My account', registration: location.pathname === '/partner/register' ? 'List your property' : 'Manage listing', team: location.pathname === '/partner' ? 'My hotels' : 'Hotel access', inventory: 'Inventory', reserve: 'Reserve a room', bookings: 'My bookings',
    inquiry: 'Ask the hotel', mine: 'My inquiries', owner_inquiries: 'Guest inquiries' }
  if (view!=='account' && view!=='portfolio' && !marketplace && !partner && access.legacyOwner && access.session) {
    const section = new URLSearchParams(location.search).get('section')
    const inventoryTitles: Record<string, string> = { rooms: 'Rooms', meals: 'Meal options', categories: 'Room categories' }
    const title = view === 'inventory' && section ? inventoryTitles[section] ?? titles.inventory : titles[view]
    return <div className="owner-workspace">
      <header className="owner-header" ref={headerRef}>
        <div className="owner-topbar"><Link className="owner-brand" to="/account">{brand}</Link>
          <div className="owner-topbar-actions"><Link className="owner-add-hotel" to="/partner/register">Add hotel</Link>
          <button className="mobile-menu-toggle owner-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="owner-navigation" onClick={() => setMenuOpen(!menuOpen)}>
            <span className="menu-icon" aria-hidden="true" />Menu
          </button>
          </div>
        </div>
        <OwnerNavigation view={view} section={section} session={access.session} open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      </header>
      <main className={`owner-main account-view-${view}`}>
        <div className="owner-page-heading"><p>Moi Achhin Hotel &amp; Lodging</p><h1>{title}</h1></div>
        <Account view={view} access={access} />
      </main>
    </div>
  }
  return <div className="account-site">
    <header className="account-nav" ref={headerRef}><Link className="account-brand" to="/">{brand}</Link>
      <button className="mobile-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="account-navigation" onClick={() => setMenuOpen(!menuOpen)}>
        <span className="menu-icon" aria-hidden="true" /><span className="menu-toggle-label">Menu</span>
      </button>
      <nav id="account-navigation" className={menuOpen ? 'navigation-open' : ''} aria-label="Main navigation" onClick={() => setMenuOpen(false)}>
        {access.role==='owner'?<><Link to="/">Dashboard</Link><Link to="/partner">My hotels</Link><Link className="owner-add-hotel" to="/partner/register">Add hotel</Link></>:
          access.role==='staff'?<><Link to={roleHome(access.account)}>Hotel dashboard</Link>
            {access.session&&access.account?.assigned_hotel_id&&<AlertLink session={access.session} hotel={access.account.assigned_hotel_id}/>}</>:
          <Link to="/">Find a stay</Link>}
        <Link to="/account">{access.session?'My account':'Sign in'}</Link>
      </nav>
    </header>
    <main className={`booking-page account-main account-view-${view}`}>
      {view!=='portfolio'&&<div className="account-heading"><div className="account-heading-inner">
        <Link className="account-back" to={view === 'account' ? '/' : '/account'}>{view === 'account' ? 'Back to Atithi' : 'Back to account'}</Link>
        <h1>{guestView && !access.showGuestActions ? 'My account' : titles[view]}</h1>
      </div></div>}
      <div className="account-content"><Account view={view} access={access} /></div>
    </main>
  </div>
}
