import { AccessError } from '../_shared/authorization.ts'
import { inventoryEndpoint } from '../_shared/inventory-http.ts'

type Search = { arrival: string; departure: string; guests: number }

export function calendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

export function availabilityHandler(search: (stay: Search) => Promise<unknown>) {
  return inventoryEndpoint(['GET'], async request => {
    const params = new URL(request.url).searchParams
    const arrival = params.get('check_in')
    const departure = params.get('check_out')
    const count = params.get('guests') ?? ''
    if (params.size !== 3 || !calendarDate(arrival) || !calendarDate(departure) || departure <= arrival) {
      throw new AccessError(400, 'Supply check_in, check_out and guests. Checkout must follow arrival.')
    }
    if (!/^[1-9]\d{0,4}$/.test(count) || Number(count) > 32767) {
      throw new AccessError(400, 'Enter a whole guest count between 1 and 32767.')
    }
    return search({ arrival, departure, guests: Number(count) })
  })
}
