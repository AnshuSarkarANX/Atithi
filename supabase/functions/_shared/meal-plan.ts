import { scaled, type Group } from './room-match.ts'

export type MealCounts = Record<string, number>
// A dated entry replaces the entire default menu on that date, including an empty menu.
export type MealPlan = Record<string, MealCounts>
export type MealPolicy = { free_through:number; adult_from:number; child_percent:number }

export function validMealPolicy(value:unknown):value is MealPolicy {
  if(!value||typeof value!=='object'||Array.isArray(value))return false
  const policy=value as MealPolicy
  return Object.keys(policy).length===3 &&
    Number.isInteger(policy.free_through)&&Number.isInteger(policy.adult_from)&&Number.isInteger(policy.child_percent)&&
    policy.free_through>=-1&&policy.adult_from<=18&&policy.adult_from>=0&&policy.free_through<policy.adult_from&&
    policy.child_percent>=0&&policy.child_percent<=100
}

// Round each discounted child's meal to the nearest paise before summing.
export function guestMealPrice(price:string,group:Group,policy?:MealPolicy|null):bigint {
  const rate=scaled(price)
  return group.children.reduce((total,age)=>{
    if(!policy||age>=policy.adult_from)return total+rate
    if(age<=policy.free_through)return total
    return total+(rate*BigInt(policy.child_percent)+50n)/100n
  },rate*BigInt(group.adults))
}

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
