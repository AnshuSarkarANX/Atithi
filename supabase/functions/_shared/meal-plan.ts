export type MealCounts = Record<string, number>
// A dated entry replaces the entire default menu on that date, including an empty menu.
export type MealPlan = Record<string, MealCounts>

export function totalServings(plan: MealPlan, arrival: string, departure: string): MealCounts {
  const nights = (Date.parse(departure) - Date.parse(arrival)) / 86400000
  const totals: MealCounts = {}
  const dates = Object.keys(plan).filter(key => key !== 'daily')
  function add(menu: MealCounts, days: number) {
    if (!days) return
    for (const [id, count] of Object.entries(menu)) totals[id] = (totals[id] || 0) + count * days
  }
  add(plan.daily || {}, nights - dates.length)
  for (const date of dates) add(plan[date], 1)
  return totals
}
