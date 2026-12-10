export const mealCategories = ['Breakfast', 'Lunch', 'Dinner'] as const
export type MealCategory = typeof mealCategories[number]
export function isMealCategory(value: unknown): value is MealCategory {
  return mealCategories.some(category => category === value)
}
