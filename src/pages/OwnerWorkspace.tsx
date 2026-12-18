import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ownerInventory } from '@/api/inventory'
import { supabase } from '@/lib/supabase'
import { NotificationLink } from './NotificationLink'

const icons = {
  dashboard: 'M3 10 12 3l9 7v10h-6v-6H9v6H3z',
  inquiries: 'M4 5h16v11H9l-5 4z',
  notifications: 'M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5z M10 20h4',
  rooms: 'M3 19v-8h18v8 M3 15h18 M5 11V7h6v4 M13 11V7h6v4',
  meals: 'M5 3v7m-2-7v4a2 2 0 0 0 4 0V3M5 10v11M15 3v18M15 3c4 1 5 4 5 8h-5',
  categories: 'M12 3 3 8l9 5 9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
} as const

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>
}

export function OwnerAccountMenu({ mobile = false }: { mobile?: boolean }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        menuRef.current?.querySelector<HTMLButtonElement>('.owner-account-trigger')?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  async function signOut() {
    if (!supabase) return
    setBusy(true)
    setError('')
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
      if (signOutError) throw signOutError
      toast.success('Signed out.')
    } catch {
      setError('Sign-out failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (mobile) return <div className="owner-mobile-signout">
    <button type="button" disabled={busy} onClick={() => void signOut()}>{busy ? 'Signing out…' : 'Sign out'}</button>
    {error && <p role="alert">{error}</p>}
  </div>

  return <div className="owner-account-menu" ref={menuRef}>
    <button className="owner-account-trigger" type="button" aria-expanded={open} aria-controls="owner-account-options"
      onClick={() => setOpen(!open)}>Owner</button>
    <div className="owner-account-options" id="owner-account-options" hidden={!open}>
      <button type="button" disabled={busy} onClick={() => void signOut()}>{busy ? 'Signing out…' : 'Sign out'}</button>
      {error && <p role="alert">{error}</p>}
    </div>
  </div>
}

export function OwnerNavigation({ view, section, session, open, onNavigate }: {
  view: string; section: string | null; session: Session; open: boolean; onNavigate: () => void
}) {
  const link = (label: string, to: string, icon: keyof typeof icons, active: boolean) =>
    <Link className={active ? 'owner-nav-item is-current' : 'owner-nav-item'} to={to}
      aria-current={active ? 'page' : undefined} onClick={onNavigate}><Icon name={icon} />{label}</Link>
  return <nav className={open ? 'owner-sidebar navigation-open' : 'owner-sidebar'} id="owner-navigation" aria-label="Owner navigation" onClick={event => {
    if (event.target instanceof Element && event.target.closest('a')) onNavigate()
  }}>
    <div className="owner-nav-group">
      {link('My hotels', '/partner', 'categories', false)}
      {link('Dashboard', '/account', 'dashboard', view === 'account')}
      <div className={view === 'notifications' || view === 'history' ? 'owner-nav-item is-current' : 'owner-nav-item'}>
        <Icon name="notifications" /><NotificationLink session={session} role="owner" current={view === 'notifications'} />
      </div>
      {link('Inquiries', '/account/owner-inquiries', 'inquiries', view === 'owner_inquiries')}
    </div>
    <div className="owner-nav-group">
      <p>Inventory</p>
      {link('Rooms', '/account/inventory?section=rooms', 'rooms', view === 'inventory' && section === 'rooms')}
      {link('Meals', '/account/inventory?section=meals', 'meals', view === 'inventory' && section === 'meals')}
      {link('Categories', '/account/inventory?section=categories', 'categories', view === 'inventory' && section === 'categories')}
    </div>
    <Link className="owner-property-link" to="/property" onClick={onNavigate}>Browse property <span aria-hidden="true">↗</span></Link>
    <OwnerAccountMenu mobile />
  </nav>
}

export function OwnerDashboard({ session }: { session: Session }) {
  const inventory = useQuery({
    queryKey: ['owner-inventory', session.user.id],
    queryFn: () => ownerInventory(session.access_token), retry: false, gcTime: 0,
  })
  return <div className="owner-dashboard">
    <p className="owner-welcome">Signed in as {session.user.email ?? 'owner'}</p>
    <section aria-labelledby="owner-inventory-heading">
      <div className="owner-section-heading"><div><p className="owner-eyebrow">YOUR PROPERTY</p><h2 id="owner-inventory-heading">Inventory</h2></div>
        <Link to="/account/inventory">View all inventory</Link></div>
      {inventory.isPending && <p role="status">Loading inventory…</p>}
      {inventory.isError && <div><p role="alert">{inventory.error.message}</p><button onClick={() => void inventory.refetch()}>Retry inventory</button></div>}
      {inventory.data && <div className="owner-dashboard-grid">
        <Link className="owner-stat" to="/account/inventory?section=rooms"><Icon name="rooms" /><span><strong>{inventory.data.rooms.length}</strong><span>Rooms</span></span><span aria-hidden="true">→</span></Link>
        <Link className="owner-stat" to="/account/inventory?section=meals"><Icon name="meals" /><span><strong>{inventory.data.meals.length}</strong><span>Meal options</span></span><span aria-hidden="true">→</span></Link>
        <Link className="owner-stat" to="/account/inventory?section=categories"><Icon name="categories" /><span><strong>{inventory.data.categories.length}</strong><span>Room categories</span></span><span aria-hidden="true">→</span></Link>
      </div>}
    </section>
    <section className="owner-dashboard-inbox" aria-labelledby="owner-inbox-heading">
      <p className="owner-eyebrow">GUEST COMMUNICATION</p><h2 id="owner-inbox-heading">Stay in touch</h2>
      <p>Review guest questions and keep track of your notifications.</p>
      <div><Link to="/account/owner-inquiries">View inquiries</Link><NotificationLink session={session} role="owner" /></div>
    </section>
  </div>
}
