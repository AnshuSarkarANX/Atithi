import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'

type Repository = (caller: string, operation: string, payload: Record<string, unknown>) => Promise<unknown>
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)
const message = (value: unknown): value is string => typeof value === 'string' && !!value.trim() && value.length <= 2000
const invalid = () => new AccessError(400, 'Check the inquiry details and try again.')

export function communicationHandler(verify: VerifyUser, run: Repository) {
  return inventoryEndpoint(['GET', 'POST'], async request => {
    const caller = await requireUser(request, verify)
    const params = new URL(request.url).searchParams
    if (request.method === 'GET') {
      const view = params.get('view')
      const id = params.get('id')
      const page = params.get('page')
      const status = params.get('status')
      if (view === 'unread_count' && params.size === 1) return run(caller.id, view, {})
      if (!view || !['mine', 'owner_inquiries', 'notifications'].includes(view) ||
        params.size !== 1 + Number(id !== null) + Number(page !== null) + Number(status !== null) ||
        (status !== null && (view !== 'notifications' || !['unread', 'read'].includes(status))) ||
        (id !== null && (!uuid(id) || page !== null || view === 'notifications')) ||
        (page !== null && !/^\d{1,6}$/.test(page))) throw invalid()
      return run(caller.id, view, { id, page: Number(page), ...(status ? { status } : {}) })
    }
    if (params.size) throw invalid()
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid()
    const count = Object.keys(body).length
    if(body.action==='market'){
      const {op,hotel,...args}=body
      delete args.action
      const size=Object.keys(args).length
      const scoped=hotel!==undefined
      if(scoped&&!uuid(hotel))throw invalid()
      if(op==='ask'&&!scoped&&size===4&&uuid(args.request)&&message(args.message)&&
        (uuid(args.booking)||(typeof args.slug==='string'&&/^[a-z0-9-]{1,200}$/.test(args.slug)))&&
        (args.alternate===null||(typeof args.alternate==='string'&&args.alternate.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.alternate))))
        return run(caller.id,'market',{op,...args,message:args.message.trim()})
      if((op==='badge'&&!size)||
        (['questions','all','unread','history'].includes(op)&&size===1&&Number.isInteger(args.page)&&args.page>=0&&args.page<=999999)||
        (uuid(args.id)&&((size===1&&(op==='questions'||op==='open_alert'||(scoped&&op==='resolve_question')))||
          (scoped&&op==='answer'&&size===2&&message(args.message))))){
        return run(caller.id,'market',{op,...(scoped?{hotel}:{}),...args})
      }
      throw invalid()
    }
    switch (body.action) {
      case 'create': {
        const email = body.contact_email
        if (count !== 4 || !uuid(body.request_id) || !message(body.message) || !(email === null ||
          (typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))) throw invalid()
        return run(caller.id, 'create', { request_id: body.request_id, message: body.message.trim(), contact_email: email })
      }
      case 'reply':
        if (count !== 3 || !uuid(body.id) || !message(body.reply)) throw invalid()
        return run(caller.id, 'reply', { id: body.id, reply: body.reply.trim() })
      case 'resolve':
      case 'read':
        if (count !== 2 || !uuid(body.id)) throw invalid()
        return run(caller.id, body.action, { id: body.id })
      default: throw invalid()
    }
  }, 'The hotel inbox is unavailable. Please try again.')
}
