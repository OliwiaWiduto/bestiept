import type { LogEntry, Macros, Meal, PlanItem, Profile, Recipe } from '../types'
import { ZERO } from '../types'
import { add, calorieZone, sumItems } from './nutrition'
import { addDays, fromKey, weekStart } from './dates'
import { LIBRARY, type LibRecipe } from './library'
import { habits, nudgesOf, onAppAWeek, proteinShare, sundayOf, type Habit } from './nudges'

// "Your week on a plate": the weekly recap as tap-through screens.
// A win first, then a quick quiz on her (at most) two biggest misses, each followed by ideas, then planning next week.
// Everything comes from what she logged. No AI.

const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) }
/** A shuffle that stays the same all week and changes the next, so suggestions rotate week to week. */
export const weekShuffle = <T>(xs: T[], key: (x: T) => string, seed: string) => [...xs].sort((a, b) => hash(key(a) + seed) - hash(key(b) + seed))

export type Idea = { lib: LibRecipe; date: string; meal: Meal; why: 'dinnerOn' | 'treat' | 'swap' }
type Chart = { days: string[]; values: (number | null)[] }
export type Quiz =
  | (Chart & { kind: 'fibre'; line: number; hit: number; logged: number; avg: number; correct: 'yes' | 'no' })
  | (Chart & { kind: 'zone'; zone: [number, number]; inZone: number; logged: number; overDays: string[]; correct: '0-2' | '3-4' | '5-7'; ideas: Idea[] })
  | (Chart & { kind: 'protein'; meal: Meal; line: number; hit: number; logged: number; correct: 'yes' | 'no'; ideas: Idea[] })

/** Foods we can spot in what she logged (English or Polish), for the share card's persona. Same list as the reminders. */
export const FUN_FOODS: { key: string; re: RegExp }[] = [
  { key: 'oats', re: /\boats?\b|porridge|overnight oat|owsian|płatk\S* owsian/ },
  { key: 'eggs', re: /\beggs?\b|omelet|frittata|shakshuka|jajk|jajecz|omlet/ },
  { key: 'salmon', re: /salmon|łoso/ },
  { key: 'chicken', re: /chicken|kurczak|kurczę/ },
  { key: 'avocado', re: /avocado|awokado/ },
  { key: 'berries', re: /berr|malin|borów|truskaw|jagod/ },
  { key: 'yoghurt', re: /yog|skyr|jogurt/ },
  { key: 'banana', re: /banana|banan/ },
  { key: 'pasta', re: /pasta|spaghetti|penne|orzo|tagliatelle|makaron/ },
  { key: 'coffee', re: /coffee|latte|cappuccino|flat white|espresso|americano|\bkaw/ },
  { key: 'chocolate', re: /chocolate|\bchoc\b|nutella|czekolad/ },
  { key: 'cottage', re: /cottage cheese|twaróg|twarog|serek wiejsk|serka wiejsk/ },
]
/** What the share card is about: her go-to meal, the food she couldn't stop eating, or how varied her week was. */
export type ShareFacts = { meal?: { name: string; count: number; meal: Meal }; food?: { key: string; count: number }; distinct: number }

export type Recap = {
  start: string
  days: string[]
  loggedDays: boolean[]
  logged: number
  proteinDays: number
  /** Fully logged days that landed in her calorie zone */
  zoneDays: number
  topMeal: { name: string; count: number; protein: number; photo?: string; meal: Meal } | null
  quizzes: Quiz[]
  /** Monday of the week she's planning next */
  planStart: string
  share: ShareFacts
}

/** Bestie picks she's planned in the last three weeks go to the back of the queue. */
function recentlyPlanned(plan: PlanItem[], recipes: Recipe[], from: string): Set<string> {
  const lib = new Map(recipes.filter((r) => r.libId).map((r) => [r.id, r.libId!]))
  return new Set(plan.filter((p) => p.date >= from).map((p) => lib.get(p.recipeId) ?? p.recipeId))
}

export function buildRecap(logs: LogEntry[], todayKey: string, targets: Macros, profile: Profile, plan: PlanItem[], recipes: Recipe[], first: string | null): Recap | null {
  if (!onAppAWeek(first, todayKey)) return null
  const start = sundayOf(todayKey)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i - 7))
  const per = days.map((d) => logs.filter((l) => l.date === d))
  const totals = per.map((ls) => ls.reduce((a, l) => add(a, sumItems(l.items)), { ...ZERO }))
  const loggedDays = per.map((ls) => ls.length > 0)
  const logged = loggedDays.filter(Boolean).length
  if (logged < 2) return null
  const full = totals.map((m) => m.kcal >= targets.kcal * 0.6)
  const proteinDays = totals.filter((m) => m.protein >= targets.protein).length

  // Her go-to meal: the thing she logged most (twice or more).
  const groups = new Map<string, LogEntry[]>()
  for (const l of per.flat()) { const k = l.name.trim().toLowerCase(); if (k) groups.set(k, [...(groups.get(k) ?? []), l]) }
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0]
  const topMeal = best && best.length >= 2 ? {
    name: best[0].name, count: best.length, meal: best[0].meal, photo: best.find((l) => l.photo)?.photo,
    protein: Math.round(best.reduce((a, l) => a + sumItems(l.items).protein, 0) / best.length),
  } : null

  const planStart = addDays(weekStart(todayKey), 7)
  const seed = planStart
  const nudges = nudgesOf(profile)
  const recent = recentlyPlanned(plan, recipes, addDays(todayKey, -21))
  const fresh = (l: LibRecipe) => { const w = nudges.dismissed?.[l.id]; return (!w || addDays(w, 14) <= todayKey) && !recent.has(l.id) }
  const dateFor = (k: string) => addDays(planStart, (fromKey(k).getDay() + 6) % 7) // same weekday, next week

  const found = habits(logs, start, targets, profile.goal, profile.pace, nudges)
  const score = (h: Habit) => h.low.filter(Boolean).length
  const quizzes: Quiz[] = []
  const zone = calorieZone(targets.kcal, profile.goal, profile.pace)
  const fullN = full.filter(Boolean).length
  for (const h of [...found].sort((a, b) => score(b) - score(a))) {
    if (quizzes.length === 2) break
    if (h.kind === 'fibre') {
      const vals = totals.map((m, i) => (full[i] ? Math.round(m.fibre) : null))
      const hit = vals.filter((v) => v !== null && v >= targets.fibre).length
      const got = vals.filter((v): v is number => v !== null)
      quizzes.push({ kind: 'fibre', days, values: vals, line: targets.fibre, hit, logged: fullN, avg: got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : 0, correct: hit > fullN / 2 ? 'yes' : 'no' })
    } else if ((h.kind === 'over' || h.kind === 'snack') && !quizzes.some((q) => q.kind === 'zone')) {
      const vals = totals.map((m, i) => (full[i] ? Math.round(m.kcal) : null))
      const inZone = vals.filter((v) => v !== null && v >= zone[0] && v <= zone[1]).length
      const overDays = days.filter((_, i) => vals[i] !== null && vals[i]! > zone[1])
      // The day she most often went over gets a dinner that fits, and a lighter treat for the craving.
      const day = dateFor(overDays.at(-1) ?? days[6])
      const dinner = weekShuffle(LIBRARY.filter((l) => l.category === 'dinner' && l.nutrition.kcal <= targets.kcal * 0.38 && l.nutrition.protein >= proteinShare(targets) * 0.9 && fresh(l)), (l) => l.id, seed)[0]
      const treat = (h.kind === 'snack' ? h.swaps.filter(fresh) : weekShuffle(LIBRARY.filter((l) => l.category === 'snack' && l.feel === 'sweet' && l.nutrition.kcal <= 240 && fresh(l)), (l) => l.id, seed))[0]
      const ideas: Idea[] = [...(dinner ? [{ lib: dinner, date: day, meal: 'dinner' as Meal, why: 'dinnerOn' as const }] : []), ...(treat ? [{ lib: treat, date: day, meal: 'snack' as Meal, why: 'treat' as const }] : [])]
      quizzes.push({ kind: 'zone', days, values: vals, zone, inZone, logged: fullN, overDays, correct: inZone <= 2 ? '0-2' : inZone <= 4 ? '3-4' : '5-7', ideas })
    } else if (h.kind === 'protein' && !quizzes.some((q) => q.kind === 'protein')) {
      const meal = h.meal
      const vals = h.values
      const hit = vals.filter((v) => v !== null && v >= h.line).length
      const n = vals.filter((v) => v !== null).length
      const free = Array.from({ length: 7 }, (_, i) => addDays(planStart, i)).filter((d) => !plan.some((p) => p.date === d && p.meal === meal))
      const ideas = h.swaps.filter(fresh).slice(0, 2).map((lib, i) => ({ lib, date: free[i] ?? addDays(planStart, i), meal, why: 'swap' as const }))
      quizzes.push({ kind: 'protein', meal, days, values: vals, line: h.line, hit, logged: n, correct: hit > n / 2 ? 'yes' : 'no', ideas })
    }
  }
  const zoneDays = totals.filter((m, i) => full[i] && m.kcal >= zone[0] && m.kcal <= zone[1]).length
  const foodCount: Record<string, number> = {}
  for (const l of per.flat()) { const text = [l.name, ...l.items.map((x) => x.name)].join(' ').toLowerCase(); for (const f of FUN_FOODS) if (f.re.test(text)) foodCount[f.key] = (foodCount[f.key] ?? 0) + 1 }
  const topFood = Object.entries(foodCount).sort((a, b) => b[1] - a[1])[0]
  // The persona follows her go-to meal's food when it has one, otherwise the food she had most (3+ times).
  const mealFood = topMeal && FUN_FOODS.find((f) => f.re.test(topMeal.name.toLowerCase()))
  const share: ShareFacts = {
    meal: topMeal ? { name: topMeal.name, count: topMeal.count, meal: topMeal.meal } : undefined,
    food: mealFood ? { key: mealFood.key, count: foodCount[mealFood.key] ?? topMeal!.count } : topFood && topFood[1] >= 3 ? { key: topFood[0], count: topFood[1] } : undefined,
    distinct: groups.size,
  }
  return { start, days, loggedDays, logged, proteinDays, zoneDays, topMeal, quizzes, planStart, share }
}
