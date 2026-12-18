import { createClient } from 'npm:@supabase/supabase-js@2.89.0'

export const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

export async function verifyUser(token: string) {
  const { data, error } = await db.auth.getUser(token)
  if (error && ![400, 401, 403, 404].includes(error.status ?? 0)) throw error
  if(error||!data.user)return null
  const access=await db.rpc('atithi_access_enabled',{caller:data.user.id})
  if(access.error)throw access.error
  return access.data===true?data.user:null
}
