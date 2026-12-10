import { AccessError, requireUser, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { isMealCategory, type MealCategory } from '../_shared/meal-categories.ts'

type Item = { id?: string; code?: string; name: string; active: boolean }
export type InventoryChange =
  | (Item & { kind: 'room'; capacity: number; nightly_rate_inr: number; category_id?: string })
  | (Item & { kind: 'meal'; price_per_serving_inr: number; category?: MealCategory })
  | { kind: 'settings'; max_stay_nights: number | null }
  | { kind: 'category'; id?: string; name: string; advance_booking_enabled: boolean; advance_percent: number | null }

const uuid = (v: unknown): v is string => typeof v === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v)

function integer(value: unknown, min: number, max = 2147483647): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function rupeeAmount(value: unknown): value is number {
  return typeof value === 'number' && /^\d{1,8}(?:\.\d{1,2})?$/.test(String(value))
}

function parseChange(input: unknown): InventoryChange {
  const invalid = new AccessError(400, 'Check the inventory fields and try again.')
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid
  const data = input as Record<string, unknown>
  if (data.kind === 'category') {
    const percent = data.advance_percent
    if (Object.keys(data).length !== ('id' in data ? 5 : 4) || ('id' in data && !uuid(data.id)) ||
      typeof data.name !== 'string' || !data.name.trim() || data.name.trim().length > 100 ||
      typeof data.advance_booking_enabled !== 'boolean' ||
      (percent === null ? data.advance_booking_enabled : !rupeeAmount(percent) || percent > 100)) throw invalid
    return { kind: 'category', ...(uuid(data.id) ? { id: data.id } : {}), name: data.name.trim(),
      advance_booking_enabled: data.advance_booking_enabled, advance_percent: percent as number | null }
  }
  if (data.kind === 'settings') {
    if (Object.keys(data).length !== 2 || (data.max_stay_nights !== null && !integer(data.max_stay_nights, 1))) throw invalid
    return { kind: 'settings', max_stay_nights: data.max_stay_nights }
  }
  if (typeof data.name !== 'string' || !data.name.trim() || typeof data.active !== 'boolean') throw invalid
  const item: Item = { name: data.name.trim(), active: data.active }
  if ('id' in data) {
    if (!uuid(data.id)) throw invalid
    item.id = data.id
  } else {
    if (typeof data.code !== 'string' || !data.code.trim()) throw invalid
    item.code = data.code.trim()
  }
  if (data.kind === 'room' && Object.keys(data).length === ('category_id' in data ? 7 : 6) &&
      (!('category_id' in data) || uuid(data.category_id)) &&
      integer(data.capacity, 1, 32767) && rupeeAmount(data.nightly_rate_inr)) {
    return { ...item, kind: 'room', capacity: data.capacity, nightly_rate_inr: data.nightly_rate_inr,
      ...(uuid(data.category_id) ? { category_id: data.category_id } : {}) }
  }
  if (data.kind === 'meal' && Object.keys(data).length === ('category' in data ? 6 : 5) &&
      (isMealCategory(data.category) || (item.id && !('category' in data))) && rupeeAmount(data.price_per_serving_inr)) {
    return { ...item, kind: 'meal', price_per_serving_inr: data.price_per_serving_inr,
      ...(isMealCategory(data.category) ? { category: data.category } : {}) }
  }
  throw invalid
}

export function ownerInventoryHandler(verify: VerifyUser, inventory: (id: string, change: InventoryChange | null) => Promise<unknown>) {
  return inventoryEndpoint(['GET', 'POST'], async request => {
    const user = await requireUser(request, verify)
    if (new URL(request.url).search) throw new AccessError(400, 'Unexpected inventory query.')
    let change: InventoryChange | null = null
    if (request.method === 'POST') {
      let body: unknown
      try { body = await request.json() } catch { throw new AccessError(400, 'Supply a JSON inventory change.') }
      change = parseChange(body)
    }
    return inventory(user.id, change)
  })
}
