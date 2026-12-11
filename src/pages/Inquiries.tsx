import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { communications, type Inquiry, type Notice } from '@/api/communications'
import { draftKey, type AccountRole } from '@/lib/useAccountAccess'

export const pendingDraft = 'atithi-inquiry-before-login'
type Draft = { message: string; contact: string; key: string }
function loadDraft(key: string): Draft {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (data && typeof data.message === 'string' && typeof data.contact === 'string' &&
      typeof data.key === 'string' && Date.now() < data.expires) return data
  } catch { /* A missing or obsolete draft starts a fresh form. */ }
  return { message: '', contact: '', key: crypto.randomUUID() }
}

export function InquiryForm({ session, signIn, busy }: { session: Session | null; signIn: () => Promise<void>; busy: boolean }) {
  const storage = session ? draftKey(session.user.id) : pendingDraft
  const location = useLocation()
  const [draft, setDraft] = useState(() => {
    const message = location.state?.inquiryMessage
    return typeof message === 'string'
      ? { message, contact: '', key: crypto.randomUUID() }
      : loadDraft(storage)
  })
  const navigate = useNavigate()
  const cache = useQueryClient()
  const send = useMutation({
    mutationFn: () => communications<{ id: string }>(session!.access_token, '', {
      action: 'create', request_id: draft.key, message: draft.message, contact_email: draft.contact.trim() || null,
    }),
    onSuccess: ({ id }) => {
      sessionStorage.removeItem(storage)
      void cache.invalidateQueries({ queryKey: ['communications', session!.user.id] })
      toast.success('Inquiry sent.')
      navigate('/account/inquiries?id=' + id, { replace: true })
    },
  })
  function submit(event: FormEvent) {
    event.preventDefault()
    sessionStorage.setItem(storage, JSON.stringify({ ...draft, expires: Date.now() + 3600000 }))
    if (session) send.mutate()
    else void signIn()
  }
  return <form className="reservation-panel" onSubmit={submit}><fieldset disabled={busy || send.isPending}>
    <p>{session ? 'The hotel will see your Google account email with this inquiry.' : 'Write your question, then sign in with Google to send it.'}</p>
    <label>Your question<textarea required maxLength={2000} rows={5} value={draft.message}
      onChange={e => setDraft({ ...draft, message: e.target.value, key: crypto.randomUUID() })} /></label>
    <label>Other contact email (optional)<input type="email" maxLength={254} value={draft.contact}
      onChange={e => setDraft({ ...draft, contact: e.target.value, key: crypto.randomUUID() })} /></label>
    {send.isError && <p role="alert">{send.error.message}</p>}
    {draft.message.length > 2000 && <p role="alert">Shorten your question to 2,000 characters before sending.</p>}
    <button disabled={!draft.message.trim() || draft.message.length > 2000}>{session ? (send.isPending ? 'Sending…' : 'Send inquiry') : 'Continue with Google'}</button>
  </fieldset></form>
}

const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
const formatDate = (value: string) => date.format(new Date(value)) + ' IST'
function InquiryCard({ item, owner, session }: { item: Inquiry; owner: boolean; session: Session }) {
  const cache = useQueryClient()
  const [reply, setReply] = useState('')
  const update = useMutation({
    mutationFn: (action: 'reply' | 'resolve') => communications(session.access_token, '', {
      action, id: item.id, ...(action === 'reply' ? { reply } : {}),
    }),
    onSuccess: (_data, action) => toast.success(action === 'reply' ? 'Reply sent.' : 'Inquiry marked resolved.'),
    onSettled: () => cache.invalidateQueries({ queryKey: ['communications', session.user.id] }),
  })
  return <article className="inquiry-card">
    <h2>{item.resolved_at ? 'Resolved' : item.reply ? 'Answered' : 'Open inquiry'}</h2>
    <p><time dateTime={item.created_at}>{formatDate(item.created_at)}</time></p>
    {owner && <p>Verified sender · {item.sender_email}</p>}
    {item.contact_email && <p>Guest-provided contact · {item.contact_email}</p>}
    <p className="inquiry-message">{item.message}</p>
    {item.reply && <><h3>Hotel reply</h3><p className="inquiry-message">{item.reply}</p></>}
    {owner && !item.resolved_at && <>
      {!item.reply && <form className="reservation-panel" onSubmit={e => { e.preventDefault(); update.mutate('reply') }}>
        <label>Reply to guest<textarea required rows={3} maxLength={2000} value={reply} onChange={e => setReply(e.target.value)} /></label>
        <button disabled={update.isPending || !reply.trim()}>Send reply</button>
      </form>}
      <button disabled={update.isPending} onClick={() => update.mutate('resolve')}>Mark resolved</button>
    </>}
    {update.isError && <p role="alert">{update.error.message}</p>}
  </article>
}

const labels = {
  inquiry_received: 'New guest inquiry', inquiry_replied: 'The hotel answered your inquiry',
  inquiry_resolved: 'Your inquiry was resolved', booking_confirmed: 'Your booking is confirmed',
}
function Notification({ item, session, role }: { item: Notice; session: Session; role: AccountRole }) {
  const navigate = useNavigate()
  const cache = useQueryClient()
  const canOpen = item.kind === 'inquiry_received' ? role === 'owner' : role === 'guest'
  const open = useMutation({
    mutationFn: () => communications(session.access_token, '', { action: 'read', id: item.id }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['communications', session.user.id, 'notifications'] })
      if (!canOpen) {
        toast.success('Notification marked as read.')
        return
      }
      if (item.kind === 'booking_confirmed') navigate('/account/bookings?booking=' + item.booking_id)
      else navigate((item.kind === 'inquiry_received' ? '/account/owner-inquiries' : '/account/inquiries') + '?id=' + item.inquiry_id)
    },
  })
  return <article className="inquiry-card"><h2>{labels[item.kind]}</h2>
    <p>{item.read_at ? 'Read' : 'Unread'} · {formatDate(item.created_at)}</p>
    {(canOpen || !item.read_at) && <button disabled={open.isPending} onClick={() => open.mutate()}>
      {canOpen ? (item.booking_id ? 'View booking' : 'View inquiry') : 'Mark as read'}
    </button>}
    {open.isError && <p role="alert">{open.error.message}</p>}
  </article>
}

export type InboxView = 'mine' | 'owner_inquiries' | 'notifications'
export function Inbox({ view, recent = false, session, role }: { view: InboxView; recent?: boolean; session: Session; role: AccountRole }) {
  const [params, setParams] = useSearchParams()
  const id = view === 'notifications' ? null : params.get('id')
  const page = Number(params.get('page') || 0)
  const pageSize = recent ? 5 : 20
  const search = new URLSearchParams({ view })
  if (view === 'notifications') search.set('status', recent ? 'unread' : 'read')
  if (id) search.set('id', id)
  else search.set('page', String(page))
  const query = useQuery({
    queryKey: ['communications', session.user.id, view, role, search.toString()], gcTime: 0, retry: false,
    queryFn: async () => view === 'notifications'
      ? { notices: await communications<Notice[]>(session.access_token, '?' + search) }
      : { inquiries: await communications<Inquiry[]>(session.access_token, '?' + search) },
  })
  const count = query.data?.inquiries?.length ?? query.data?.notices?.length ?? 0
  return <>
    {recent && <p><Link to="/account/notifications/history">View notification history</Link></p>}
    {view === 'mine' && <p><Link to="/inquiry">Ask the hotel</Link></p>}
    {id && view !== 'notifications' && <p><Link to={view === 'owner_inquiries' ? '/account/owner-inquiries' : '/account/inquiries'}>View all inquiries</Link></p>}
    {query.isPending && <p role="status">Loading inbox…</p>}
    {query.isError && <><p role="alert">{query.error.message}</p><button onClick={() => void query.refetch()}>Retry inbox</button></>}
    {query.isSuccess && <>
      {count === 0 && <p>{page > 0 ? 'No more items on this page.' : view !== 'notifications' ? 'No inquiries here yet.' :
        recent ? 'You have no unread notifications.' : 'Your read notifications will appear here.'}</p>}
      {query.data.inquiries?.slice(0, 20).map(item => <InquiryCard key={item.id} item={item} owner={view === 'owner_inquiries'} session={session} />)}
      {query.data.notices?.slice(0, pageSize).map(item => <Notification key={item.id} item={item} session={session} role={role} />)}
      {!id && page > 0 && <button onClick={() => setParams({ page: String(page - 1) })}>Previous page</button>}
      {count > pageSize && <button onClick={() => setParams({ page: String(page + 1) })}>Next page</button>}
    </>}
  </>
}
