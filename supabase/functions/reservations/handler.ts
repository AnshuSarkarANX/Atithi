import { requireUser, AccessError, type VerifyUser } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'
import { calendarDate } from '../availability/handler.ts'
import { totalServings, type MealPlan } from '../_shared/meal-plan.ts'

export type Selection = {
  room_id: string; check_in: string; check_out: string; guests: number
  guest_name: string; special_requirements: string; meals: Record<string, number>; meal_plan?: MealPlan
}
type Repository = {
  list: (caller: string, id: string | null) => Promise<unknown[]>
  reserve: (caller: string, selection: Selection, key: string | null, version: string | null) => Promise<unknown>
}
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v)
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const quantity = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 32767

function parseMeals(value: Record<string, unknown>) {
  const meals: Record<string, number> = {}
  for (const [id, count] of Object.entries(value)) {
    if (!uuid(id) || !quantity(count) || id.toLowerCase() in meals) throw new AccessError(400, 'Enter 1 to 32,767 whole servings per meal.')
    meals[id.toLowerCase()] = count
  }
  return meals
}

function parseSelection(value: unknown): Selection {
  if (!object(value) || Object.keys(value).length !== ('meal_plan' in value ? 8 : 7) || !uuid(value.room_id) ||
    !calendarDate(value.check_in) || !calendarDate(value.check_out) || value.check_out <= value.check_in ||
    !quantity(value.guests) || typeof value.guest_name !== 'string' || !value.guest_name.trim() ||
    value.guest_name.length > 150 || typeof value.special_requirements !== 'string' ||
    value.special_requirements.length > 2000 || !object(value.meals)) {
    throw new AccessError(400, 'Check the guest name, stay dates and reservation details.')
  }
  const meals = parseMeals(value.meals)
  let plan: MealPlan | undefined
  if ('meal_plan' in value) {
    if (!object(value.meal_plan)) throw new AccessError(400, 'Supply a daily meal schedule.')
    plan = {}
    for (const [day, menu] of Object.entries(value.meal_plan)) {
      if (!object(menu) || (day !== 'daily' && (!calendarDate(day) || day < value.check_in || day >= value.check_out))) {
        throw new AccessError(400, 'Choose a meal date during the stay.')
      }
      plan[day] = parseMeals(menu)
    }
    const totals = totalServings(plan, value.check_in, value.check_out)
    if (Object.keys(meals).length !== Object.keys(totals).length || Object.entries(totals).some(([id, count]) => meals[id] !== count)) {
      throw new AccessError(400, 'Meal servings must match the daily schedule.')
    }
  }
  return { room_id: value.room_id.toLowerCase(), check_in: value.check_in, check_out: value.check_out,
    guests: value.guests, guest_name: value.guest_name.trim(), special_requirements: value.special_requirements.trim(), meals,
    ...(plan ? { meal_plan: plan } : {}) }
}

export function reservationHandler(verify: VerifyUser, repo: Repository) {
  return inventoryEndpoint(['GET','POST'], async request => {
    const caller = await requireUser(request, verify)
    const params = new URL(request.url).searchParams
    if (request.method === 'GET') {
      const id = params.get('id')
      if (params.size && (params.size !== 1 || !uuid(id))) throw new AccessError(400, 'Invalid booking query.')
      const rows = await repo.list(caller.id, id)
      if (id && !rows.length) throw new AccessError(404, 'Booking not found.')
      return id ? rows[0] : rows
    }
    if (params.size) throw new AccessError(400, 'Unexpected reservation query.')
    const body: unknown = await request.json().catch(() => null)
    if (!object(body)) throw new AccessError(400, 'Supply a reservation request.')
    const selection = parseSelection(body.selection)
    if (body.action === 'quote' && Object.keys(body).length === 2) return repo.reserve(caller.id, selection, null, null)
    if (body.action === 'hold' && Object.keys(body).length === 4 && uuid(body.request_id) &&
      typeof body.version === 'string' && /^[a-f\d]{32}$/.test(body.version)) {
      return repo.reserve(caller.id, selection, body.request_id, body.version)
    }
    throw new AccessError(400, 'Supply a valid quote or hold request.')
  }, 'Reservations are unavailable. Please try again.')
}
