import type { GuestMeal } from '@/api/availability'
import { mealCategories } from '@/api/inventory'
import { useState, type ReactNode } from 'react'
import type { Stay } from '@/lib/stay'
import { describeMealPlan, type MealCounts, type MealPlan } from '@/lib/mealPlan'

export const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
export function MealPicker({ meals, stay, plan, onChange, roomControl }: {
  meals: GuestMeal[]; stay: Stay; plan: MealPlan; onChange?: (plan: MealPlan) => void; roomControl?: ReactNode
}) {
  const [selected, setSelected] = useState(stay.check_in)
  const [dateError, setDateError] = useState(false)
  const day = selected >= stay.check_in && selected < stay.check_out ? selected : stay.check_in
  const counts = plan[day] ?? plan.daily ?? {}
  const last = new Date(Date.parse(stay.check_out) - 86400000).toISOString().slice(0, 10)
  function update(menu: MealCounts) {
    const next = { ...plan, [day]: menu }
    const daily = plan.daily ?? {}
    if (Object.keys(menu).length === Object.keys(daily).length &&
      Object.entries(menu).every(([id, count]) => daily[id] === count)) delete next[day]
    onChange?.(next)
  }
  return <><div className={roomControl?'hotel-meal-grid':undefined}>{roomControl}
  {onChange && <div className="meal-days">
    <label>{roomControl?'Date':'Meal date'}<input type="date" value={day} min={stay.check_in} max={last}
      onChange={e => {
        const valid = !!e.target.value && e.target.validity.valid
        setDateError(!valid)
        if (valid) setSelected(e.target.value)
      }} /></label>
    {dateError && <p role="alert">Choose a night from check-in through the night before checkout. Previous date kept.</p>}
    {!roomControl&&Object.keys(counts).length > 0 && <button type="button" onClick={() => update({})}>Clear this day</button>}
  </div>}
  <ul className="meal-picker">{mealCategories.map(category => {
    const options = meals.filter(meal => meal.category === category)
    const chosen = options.find(meal => counts[meal.id])
    return <li key={category}>
      {onChange && options.length > 0 ? <label className="meal-choice">{category}
        <select aria-label={category + ' dish'} value={chosen?.id ?? ''} onChange={event => {
          const menu = { ...counts }
          for (const meal of options) delete menu[meal.id]
          if (event.target.value) menu[event.target.value] = chosen ? counts[chosen.id] : 1
          update(menu)
        }}>
          <option value="">Skip {category.toLowerCase()}</option>
          {options.map(meal => <option key={meal.id} value={meal.id}>{meal.name} · {rupees.format(meal.price_per_serving_inr)} per serving</option>)}
        </select>
      </label> : <div><h3>{category}</h3>{options.length ? options.map(meal =>
        <p key={meal.id}>{meal.name} · {rupees.format(meal.price_per_serving_inr)} per serving</p>) : <p>No dishes available.</p>}</div>}
      {onChange && chosen && <div className="meal-controls"><label>Servings
          <input type="number" min={1} max={32767} required step={1} inputMode="numeric"
            aria-label={category + ' servings'} value={counts[chosen.id]} onFocus={event => event.target.select()}
            onChange={event => {
              if (event.target.validity.valid) update({ ...counts, [chosen.id]: event.target.valueAsNumber })
            }} />
        </label></div>}
    </li>
  })}</ul>
  </div>
  {roomControl&&Object.keys(counts).length > 0&&<button type="button" onClick={()=>update({})}>Clear this day</button>}
  {onChange && last !== stay.check_in && Object.keys(counts).length > 0 &&
    <button type="button" onClick={() => onChange({ daily: { ...counts } })}>Use this menu for every day</button>}
  {onChange && plan.daily && <p role="status">Daily menu applied. Choose a date to change that day.</p>}
  {onChange && Object.keys(plan).length > 0 && <details className="menu-summary"><summary>Meal schedule</summary>
    {describeMealPlan(plan, meals).map(line => <p key={line}>{line}</p>)}
  </details>}
  </>
}
