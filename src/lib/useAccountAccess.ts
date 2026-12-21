import { createContext, createElement, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { readAccountProfile, type AccountProfile } from '../../supabase/functions/_shared/account-role'

export type { AccountRole } from '../../supabase/functions/_shared/account-role'
export const draftKey = (id: string) => 'atithi-inquiry-draft-' + id

function useAccountState() {
  const cache = useQueryClient()
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  useEffect(() => {
    if (!supabase) return
    let previousUser: string | undefined
    const { data } = supabase.auth.onAuthStateChange((_event, current) => {
      if (previousUser && previousUser !== current?.user.id) {
        for (const key of ['account-profile', 'operations', 'payment-ledger', 'front-desk', 'owner-inventory', 'my-bookings', 'communications', 'property-team', 'property-rates', 'property-inventory', 'registration', 'staff-active', 'invitation-preview']) {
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
    retry: false, gcTime: 0, refetchInterval: 15000, refetchOnWindowFocus: 'always',
    queryFn: async (): Promise<AccountProfile> => {
      if (!supabase || !session) throw new Error('Sign in to continue.')
      const { data, error } = await supabase.functions.invoke('account-profile', {
        method: 'GET', headers: { Authorization: 'Bearer ' + session.access_token },
      })
      if (error) {
        throw new Error('Unable to load your account.')
      }
      try {
        return readAccountProfile(data, session.user.id)
      } catch {
        throw new Error('Unable to load your account.')
      }
    },
  })
  const account = profile.isSuccess ? profile.data : undefined
  const role = account?.role
  const previous = useRef<{user:string;scope:string}|undefined>(undefined)
  useEffect(() => {
    if (!account) return
    const scope = account.role+':'+(account.assigned_hotel_id??'')+':'+(account.designation??'')
    if (previous.current?.user===account.user_id && previous.current.scope!==scope) {
      const filter={predicate:(query:import('@tanstack/react-query').Query)=>
        query.queryKey[1]===account.user_id&&query.queryKey[0]!=='account-profile'}
      cache.removeQueries({...filter,type:'inactive'})
      void cache.invalidateQueries({...filter,type:'active'})
      sessionStorage.removeItem(draftKey(account.user_id))
    }
    previous.current={user:account.user_id,scope}
  }, [account,cache])
  return { session, profile, role, account, legacyOwner: account?.legacy_owner === true,
    showGuestActions: session === null || role === 'guest' }
}

const AccountContext=createContext<ReturnType<typeof useAccountState>|null>(null)
export function AccountAccessProvider({children}:{children:ReactNode}) {
  const access=useAccountState()
  return createElement(AccountContext.Provider,{value:access},children)
}
export function useAccountAccess() {
  const access=useContext(AccountContext)
  if(!access)throw new Error('Account access provider required')
  return access
}
