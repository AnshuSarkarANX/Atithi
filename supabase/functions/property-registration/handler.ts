import { photoExtension } from '../_shared/photo.ts'
import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'

type Payload = Record<string, unknown>
type Result = { cover_path?: string | null; revision?: number; status?: string; [key: string]: unknown }
type Services = {
  run: (user: string, operation: string, payload: Payload) => Promise<Result>
  upload: (path: string, file: File) => Promise<void>
  remove: (path: string) => Promise<void>
  preview: (path: string) => Promise<string>
}
const object = (value: unknown): value is Payload => !!value && typeof value === 'object' && !Array.isArray(value)
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(value)
const invalid = (message = 'Check the registration details.') => new AccessError(400, message)
const limits: Record<string, number> = {
  name: 140, kind: 60, description: 2000, address: 300, locality: 100, city: 100, district: 100,
  state: 100, pin: 6, phone: 10, room_type: 100, room_number: 32, capacity: 5, rate: 11,
}
const price = /^\d{1,8}(?:\.\d{1,2})?$/
const time = /^([01]\d|2[0-3]):[0-5]\d$/

function parseDetails(value: unknown, requireName = true) {
  if (!object(value)) throw invalid()
  const result: Payload = {}
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'facilities') {
      if (!Array.isArray(entry) || entry.length > 40 ||
        entry.some(x => typeof x !== 'string' || !x.trim() || x.length > 80)) throw invalid()
      result.facilities = [...new Set(entry.map(x => x.trim()))]
    } else if (key === 'meal') {
      if (entry === null) { result.meal = null; continue }
      if (!object(entry) || Object.keys(entry).length !== 3 || typeof entry.name !== 'string' ||
        !entry.name.trim() || entry.name.length > 100 || typeof entry.category !== 'string' ||
        !['Breakfast','Lunch','Dinner'].includes(entry.category) ||
        typeof entry.price !== 'string' || !price.test(entry.price)) throw invalid('Complete the dish name, category and price.')
      result.meal = { ...entry, name: entry.name.trim() }
    } else if (key === 'policies') {
      if (!object(entry) || Object.keys(entry).length !== 5 || Object.values(entry).some(v => typeof v !== 'string') ||
        !['instant','approval'].includes(String(entry.confirmation)) ||
        !['flexible','moderate','strict','non-refundable'].includes(String(entry.cancellation)) ||
        !time.test(String(entry.arrival)) || !time.test(String(entry.departure)) ||
        !price.test(String(entry.advance)) || Number(entry.advance)>100) throw invalid('Check your booking terms and advance percentage.')
      result.policies = entry
    } else {
      if (!Object.hasOwn(limits,key) || typeof entry !== 'string' || entry.length>limits[key]) throw invalid()
      const text = entry.trim()
      if (!text) continue
      if (key === 'pin' && !/^[1-9]\d{5}$/.test(text)) throw invalid('Enter a six-digit PIN code.')
      if (key === 'phone' && !/^\d{10}$/.test(text)) throw invalid('Enter a ten-digit phone number.')
      if (key === 'capacity' && (!/^[1-9]\d*$/.test(text) || Number(text)>32767)) throw invalid('Enter a positive whole room capacity up to 32,767.')
      if (key === 'rate' && !price.test(text)) throw invalid('Use a nightly rate with up to two decimal places.')
      result[key] = text
    }
  }
  if (requireName && !result.name) throw invalid('Enter a hotel name to save your draft.')
  return result
}

export function registrationHandler(verify: VerifyUser, services: Services) {
  return inventoryEndpoint(['GET','POST'], async request => {
    const { id } = await requireUser(request, verify)
    const params = new URL(request.url).searchParams
    if (request.method === 'GET') {
      if (!params.size) return services.run(id,'read',{})
      const property_id = params.get('property_id')
      if (params.size !== 1 || !uuid(property_id)) throw invalid()
      const record = await services.run(id,'read',{ property_id })
      return { ...record, preview: record.cover_path ? await services.preview(record.cover_path) : null }
    }
    if (params.size) throw invalid()
    if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
      if (Number(request.headers.get('content-length')) > 4194304 + 16384) throw invalid('Maximum photo size is 4 MB.')
      const form = await request.formData().catch(() => null)
      const property_id = form?.get('property_id')
      const revision = form?.get('revision')
      const file = form?.get('cover')
      if (!form || [...form.keys()].length !== 3 || !uuid(property_id) || typeof revision !== 'string' ||
        !/^\d{1,9}$/.test(revision) || !(file instanceof File)) throw invalid()
      const suffix = await photoExtension(file)
      const old = await services.run(id,'read',{ property_id })
      if (old.status === 'published' || old.revision !== Number(revision)) throw new AccessError(409,'Reload the listing before uploading.')
      const path = property_id + '/' + crypto.randomUUID() + '.' + suffix
      await services.upload(path,file)
      let saved
      try {
        saved = await services.run(id,'cover',{ property_id, revision: Number(revision), path })
      } catch (error) {
        // Only remove on a definite database rejection. A lost response may have committed.
        if (error instanceof AccessError && error.status<500) await services.remove(path)
        throw error
      }
      if (old.cover_path) await services.remove(old.cover_path)
      return saved
    }
    const body: unknown = await request.json().catch(() => null)
    if (!object(body) || !uuid(body.property_id) || typeof body.action !== 'string') throw invalid()
    const { property_id, action, revision } = body
    const writing = action === 'create' || action === 'save' || action === 'complete'
    if (!writing && !['publish','pause','resume'].includes(action)) throw invalid()
    const payload: Payload = { property_id }
    if (action !== 'create') {
      if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision<0) throw invalid()
      payload.revision = revision
    }
    if (action === 'complete') {
      if (!object(body.details) || Object.keys(body.details).length !== 1 ||
        !['meal','policies','facilities'].includes(Object.keys(body.details)[0])) throw invalid()
      payload.details = parseDetails(body.details, false)
    } else if (writing) payload.details = parseDetails(body.details)
    if (Object.keys(body).length !== Object.keys(payload).length+1) throw invalid()
    return services.run(id, action, payload)
  }, 'Registration is unavailable. Reopen My hotels to check your last save.')
}
