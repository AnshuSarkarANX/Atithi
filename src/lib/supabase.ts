import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
const endpoint = url && URL.canParse(url) ? new URL(url) : null
const validEndpoint = endpoint && (endpoint.protocol === 'https:' ||
  (endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)))

export const supabase = validEndpoint && key?.startsWith('sb_publishable_')
  ? createClient(endpoint.origin, key, { auth: { flowType: 'pkce' } })
  : null
