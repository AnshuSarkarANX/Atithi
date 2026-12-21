import { db, verifyUser } from '../_shared/database.ts'
import { AccessError } from '../_shared/authorization.ts'
import { communicationHandler } from './handler.ts'

Deno.serve(communicationHandler(verifyUser, async (caller_id, operation, payload) => {
  let query
  if(operation==='market'){
    const {op,...args}=payload
    query=db.rpc(['all','unread','history','badge','open_alert'].includes(String(op))?'atithi_account_alerts':'atithi_messages',{caller_id,operation:op,payload:args})
  } else if (operation === 'unread_count') {
    query = db.rpc('atithi_unread_notifications', { caller_id })
  } else if (operation === 'notifications' && payload.status) {
    query = db.rpc('atithi_notification_page', { caller_id, read_items: payload.status === 'read', page_number: payload.page })
  } else {
    query = db.rpc('atithi_communication', { caller_id, operation, payload })
  }
  const { data, error } = await query
  if (error && ['PT400', 'PT403', 'PT404', 'PT409'].includes(error.code)) {
    throw new AccessError(Number(error.code.slice(2)), error.message)
  }
  if (error) throw error
  return data
}))
