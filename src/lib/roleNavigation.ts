import type { AccountProfile } from '../../supabase/functions/_shared/account-role'

export function roleHome(account:AccountProfile|undefined) {
  if(account?.role==='staff')return '/partner/'+account.assigned_hotel_id+'/dashboard'
  return '/'
}

export function roleAllows(account:AccountProfile,path:string):boolean {
  path=path.toLowerCase().replace(/\/+$/,'')||'/'
  if(['/account','/admin','/account/alerts','/account/notifications','/account/notifications/history'].includes(path))return true
  const partner=/^\/partner\/([a-f0-9-]{36})\/(dashboard|team|registration|inventory|rates|calendar|reports|front-desk|inquiries|notifications)$/i.exec(path)
  if(account.role==='owner')return path==='/'||path==='/partner'||path==='/partner/register'||!!partner||
    (account.legacy_owner&&['/account/inventory','/account/owner-inquiries'].includes(path))
  if(account.role==='staff') {
    if(!partner||partner[1]!==account.assigned_hotel_id)return false
    const section=partner[2]
    return section!=='registration'&&(account.designation==='manager'||!['inventory','rates','reports'].includes(section))
  }
  return path==='/partner/register'||(!path.startsWith('/partner')&&
    !['/account/inventory','/account/owner-inquiries'].includes(path))
}
