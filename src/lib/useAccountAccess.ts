import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type AccountRole = 'guest' | 'owner' | 'staff'
export const draftKey = (id: string) => 'atithi-inquiry-draft-' + id

export function useAccountAccess() {
  const cache = useQueryClient()
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    if (!supabase) return
    let previousUser: string | undefined
    const { data } = supabase.auth.onAuthStateChange((_event, current) => {
      if (previousUser && previousUser !== current?.user.id) {
        for (const key of ['account-profile', 'operations', 'payment-ledger', 'front-desk', 'owner-inventory', 'my-bookings', 'communications', 'property-team', 'property-rates', 'property-inventory', 'registration']) {
          cache.removeQueries({ queryKey: [key, previousUser] })
        }
        sessionStorage.removeItem(draftKey(previousUser))
        for(const key of Object.keys(sessionStorage)){
          if(key.startsWith('atithi-question:'+previousUser+':'))sessionStorage.removeItem(key)
        }
      }
      previousUser = current?.user.id
      setSession(current)
    })
    return () => data.subscription.unsubscribe()
  }, [cache])

  const profile = useQuery({
    queryKey: ['account-profile', session?.user.id], enabled: Boolean(session),
    retry: false, gcTime: 0,
    queryFn: async (): Promise<AccountRole> => {
      if (!supabase || !session) throw new Error('Sign in to continue.')
      const { data, error } = await supabase.functions.invoke('account-profile', {
        method: 'GET', headers: { Authorization: 'Bearer ' + session.access_token },
      })
      if (error || data?.user_id !== session.user.id || !['guest', 'owner', 'staff'].includes(data.role)) {
        throw new Error('Unable to load your account.')
      }
      return data.role
    },
  })
  const role = profile.isSuccess ? profile.data : undefined
  return { session, profile, role, showGuestActions: session === null || role === 'guest' }
}
