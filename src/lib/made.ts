import type { LogEntry, PlanItem } from '../types'
import { addDays } from './dates'

/**
 * Which planned meals she's made: logged that recipe (cooking mode logs it too) within 6 days either side,
 * so making Wednesday's meal on Monday counts. Each log counts for one planned meal, the earliest it fits,
 * so the same recipe planned twice isn't both made by one log. Leftovers follow the meal they come from.
 */
export function madeMeals(plan: PlanItem[], logs: LogEntry[]): Set<string> {
  const made = new Set<string>()
  const byRecipe = new Map<string, PlanItem[]>()
  for (const p of plan) if (!p.leftoverOf) byRecipe.set(p.recipeId, [...(byRecipe.get(p.recipeId) ?? []), p])
  const used = new Set<string>()
  for (const l of [...logs].sort((a, b) => a.date.localeCompare(b.date))) {
    const items = l.recipeId ? byRecipe.get(l.recipeId) : undefined
    if (!items || used.has(l.id)) continue
    const hit = items.filter((p) => !made.has(p.id) && p.date >= addDays(l.date, -6) && p.date <= addDays(l.date, 6)).sort((a, b) => a.date.localeCompare(b.date))[0]
    if (hit) { made.add(hit.id); used.add(l.id) }
  }
  for (const p of plan) if (p.leftoverOf && made.has(p.leftoverOf)) made.add(p.id)
  return made
}
