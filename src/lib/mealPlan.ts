import type { MealCounts, MealPlan } from '../../supabase/functions/_shared/meal-plan'
import type { Stay } from './stay'
import type { GuestMeal } from '@/api/availability'
export { totalServings, type MealCounts, type MealPlan } from '../../supabase/functions/_shared/meal-plan'

type Meal = { id: string; name: string }
export function readMealPlan(params: URLSearchParams, stay: Stay, meals: GuestMeal[]): MealPlan {
  // Old bookmarks can contain both dinner dishes. Leave that category for the guest to choose.
  function removeConflicts(menu: MealCounts) {
    const selected = meals.filter(meal => menu[meal.id])
    const seen = new Map<string, string>()
    for (const meal of selected) {
      if (!meal.category) { delete menu[meal.id]; continue }
      const prior = seen.get(meal.category)
      if (prior) { delete menu[prior]; delete menu[meal.id] }
      else seen.set(meal.category, meal.id)
    }
    return menu
  }
  const raw = params.get('meal_plan')
  const plan: MealPlan = {}
  if (raw === null) {
    const menu: MealCounts = {}
    for (const meal of meals) {
      const count = params.get('meal.' + meal.id) || ''
      if (/^[1-9]\d{0,4}$/.test(count) && Number(count) <= 32767) menu[meal.id] = Number(count)
    }
    removeConflicts(menu)
    return Object.keys(menu).length ? { [stay.check_in]: menu } : {}
  }
  try {
    const value = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    for (const [day, entry] of Object.entries(value)) {
      if (day !== 'daily' && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < stay.check_in || day >= stay.check_out ||
        !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day)) continue
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const menu: MealCounts = {}
      for (const meal of meals) {
        const count = (entry as MealCounts)[meal.id]
        if (Number.isInteger(count) && count > 0 && count <= 32767) menu[meal.id] = count
      }
      plan[day] = removeConflicts(menu)
    }
  } catch { return {} }
  return plan
}

export function writeMealPlan(params: URLSearchParams, plan: MealPlan) {
  for (const key of [...params.keys()]) if (key.startsWith('meal.')) params.delete(key)
  if (Object.keys(plan).length) params.set('meal_plan', JSON.stringify(plan))
  else params.delete('meal_plan')
}

export function describeMealPlan(plan: MealPlan, meals: Meal[]) {
  function describe(menu: MealCounts) {
    return meals.filter(m => menu[m.id]).map(m => m.name + ' × ' + menu[m.id]).join(', ') || 'No meals'
  }
  const lines = plan.daily ? ['Daily menu: ' + describe(plan.daily)] : []
  for (const day of Object.keys(plan).filter(key => key !== 'daily').sort()) lines.push(day + ': ' + describe(plan[day]))
  return lines
}
