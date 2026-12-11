import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { communications } from '@/api/communications'
import type { AccountRole } from '@/lib/useAccountAccess'

export function NotificationLink({ session, role, current = false }: { session: Session; role: AccountRole; current?: boolean }) {
  const count = useQuery({
    queryKey: ['communications', session.user.id, 'notifications', 'unread_count', role],
    queryFn: () => communications<{ unread_count: number }>(session.access_token, '?view=unread_count'),
    gcTime: 0, retry: false,
  }).data?.unread_count
  return <Link className="notification-link" to="/account/notifications" aria-current={current ? 'page' : undefined}>
    Notifications
    <span aria-live="polite" aria-atomic="true">{count !== undefined && count > 0 && <>
      <span className="unread-bubble" aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">, {count} unread</span>
    </>}</span>
  </Link>
}
