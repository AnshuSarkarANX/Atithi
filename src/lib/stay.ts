export type Stay = { check_in: string; check_out: string; guests: string }

export function propertyToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

export function nextDay(value: string) {
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.valueOf())) return ''
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value + 'T')
}

export function readStay(params: URLSearchParams, today: string) {
  const defaults = { check_in: today, check_out: nextDay(today), guests: '1' }
  const supplied = Object.keys(defaults).some(key => params.has(key))
  const stay = supplied ? {
    check_in: params.get('check_in') ?? '', check_out: params.get('check_out') ?? '', guests: params.get('guests') ?? '',
  } : defaults
  const valid = Object.keys(stay).every(key => params.getAll(key).length <= 1) &&
    validDate(stay.check_in) && validDate(stay.check_out) && stay.check_in >= today && stay.check_out > stay.check_in &&
    /^[1-9]\d{0,4}$/.test(stay.guests) && Number(stay.guests) <= 32767
  return { stay, valid }
}
