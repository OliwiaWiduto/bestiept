import type { Lang, Macros, Meal, PlanItem, Recipe, ShoppingState } from '../types'
import { addDays, daysBetween } from './dates'
import { LIBRARY, isBusy, libById, ownCopy, type LibRecipe } from './library'
import { proteinShare } from './nudges'
import { weekShuffle } from './recap'
import { PERISHABLE, categorise, ingredientKey } from './shopping'
import { parseIngredient } from './util'

// Plans a week from her own recipes and the Bestie picks.
// - Her mood (high protein, quick, Bestie picks, Busy babe or a cuisine) narrows the choice; if too few match, everything counts.
// - Each meal aims for its share of her calories, and main meals for about a quarter of her protein (the Healthy choices rule).
//   Shared households: dinners also have to fit the other person's targets when they share macros.
// - Rotates week to week: anything planned in the last three weeks goes to the back, and the order shuffles each week.
// - Cooking less often means leftovers, eaten within 2 days (Food Standards Agency advice: eat leftovers within 48 hours or freeze them).
// - Never touches a meal that's already planned, whoever planned it.

export type Cook = 'daily' | 'other' | 'twice'
export type Mood = 'protein' | 'quick' | 'picks' | 'busy' | Cuisine
export type Cuisine = 'italian' | 'mexican' | 'asian' | 'indian'

export const CUISINES: { id: Cuisine; re: RegExp }[] = [
  { id: 'italian', re: /pasta|spaghetti|penne|orzo|risotto|gnocchi|lasagn|lazani|pesto|parmesan|parmezan|mozzarell|bolognese|bolońsk|carbonara|pizza|focaccia|caprese|tagliatelle|ravioli/ },
  { id: 'mexican', re: /taco|burrito|fajita|quesadill|enchilad|salsa|tortill|nacho|guacamole|chipotle|jalape|meksyk/ },
  { id: 'asian', re: /teriyaki|soy sauce|sos sojow|noodle|ramen|stir.?fry|sushi|miso|sesame|sezam|pad thai|katsu|gochujang|kimchi|bao|poke|udon|makaron ryżow/ },
  { id: 'indian', re: /curry|tikka|masala|korma|dal\b|dhal|paneer|biryani|naan|tandoori|garam/ },
]

/** A recipe that could go in the plan: one of hers, or a Bestie pick (copied into her recipes when it's planned). */
export type Cand = { key: string; recipe?: Recipe; lib?: LibRecipe; title: string; photo?: string; category: Meal; n: Macros; quick: boolean; text: string
  /** What she'd buy for it (cupboard things like oil and spices left out), to use up half-used tins and bags across the week */
  buys: string[]
  /** The words that say what the dish is ("fajita", "curry"), so the same idea isn't planned two days running */
  dish: string[] }

// Cupboard things she has anyway: sharing them doesn't use anything up.
const PANTRY = /\b(oil|oliw|olej|salt|sól|soli|black pepper|white pepper|peppercorn|pieprz|spice|przypraw|paprika|cumin|kmin|cinnamon|cynamon|turmeric|kurkum|oregano|thyme|tymian|chilli flakes|płatki chili|curry powder|garam|stock|bulion|vinegar|ocet|soy sauce|sos sojow|honey|miód|miodu|sugar|cukier|cukru|flour|mąk|baking|proszek|cocoa|kakao|vanilla|wanili|water|wod|ice|lód|lodu|ketchup|mustard|musztard|maple|syrop|protein powder|białk\S* w proszku|coffee|kaw[aęy]|garlic|czosn|sweet chilli|słodki\S* sos)/
const buysOf = (names: string[]) => [...new Set(names.map(ingredientKey).filter((k) => k && !PANTRY.test(k)))]
// Words in a title that don't say what the dish is.
const PLAIN = new Set(['chicken', 'kurczak', 'kurczakiem', 'z', 'ze', 'i', 'w', 'na', 'with', 'and', 'the', 'protein', 'proteinow', 'high', 'quick', 'easy', 'healthy', 'creamy', 'spicy', 'sweet', 'bowl', 'miska', 'salad', 'sałatka', 'one', 'pan', 'tray', 'traybake', 'style', 'homemade', 'simple', 'light', 'my', 'mum', 'mums', 'veggie', 'cheesy', 'baked', 'mini', 'big'])
// Title words that aren't just its ingredients ("Black bean chilli" → chilli), so sharing beans isn't "the same dish".
// A seasoning, paste or sauce named after the dish (fajita seasoning) doesn't count as an ingredient here.
const dishOf = (title: string, buys: string[]) => {
  const food = buys.filter((b) => !/seasoning|paste|sauce|kit|mix|przypraw|past[aey]|sos/.test(b)).join(' ')
  return [...new Set(title.toLowerCase().replace(/[^a-ząęółśżźćń\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length >= 4 && !PLAIN.has(w) && !food.includes(w.slice(0, 5))).map((w) => w.slice(0, 6)))]
}
/** Same thing to buy: equal, or one is the other with a describing word ("black beans" and "tinned black beans"). */
const sameBuy = (a: string, b: string) => a === b || (` ${a} `).includes(` ${b} `) || (` ${b} `).includes(` ${a} `)

const shopping = (title: string, names: string[]) => { const buys = buysOf(names); return { buys, dish: dishOf(title, buys) } }
const candOfRecipe = (r: Recipe): Cand => ({
  key: r.libId ?? r.id, recipe: r, title: r.title, photo: r.photo, category: r.category, n: r.nutrition,
  quick: (r.handsOn ?? r.minutes ?? 99) <= 20, text: [r.title, ...r.ingredients.map((i) => i.name)].join(' ').toLowerCase(),
  ...shopping(r.title, r.ingredients.map((i) => i.name)),
})
const candOfLib = (l: LibRecipe, lang: Lang): Cand => ({
  key: l.id, lib: l, title: l[lang].title, category: l.category, n: l.nutrition, quick: l.handsOn <= 15,
  text: [l.en.title, ...l.en.ingredients, l.pl.title].join(' ').toLowerCase(),
  ...shopping(l[lang].title, l[lang].ingredients.map((x) => parseIngredient(x).name)),
})

/** Her own recipes (not a friend's), plus every Bestie pick she hasn't copied yet. */
export function candidates(recipes: Recipe[], lang: Lang): Cand[] {
  const mine = recipes.filter((r) => !r.ownerId && r.nutrition?.kcal > 0)
  const copied = new Set(mine.map((r) => r.libId).filter(Boolean))
  return [...mine.map(candOfRecipe), ...LIBRARY.filter((l) => !copied.has(l.id)).map((l) => candOfLib(l, lang))]
}

/** Cuisines worth offering: only once she has 3 or more of her own recipes of that kind. */
export function cuisinesFor(recipes: Recipe[]): Cuisine[] {
  const own = recipes.filter((r) => !r.ownerId && !r.libId).map(candOfRecipe)
  return CUISINES.filter((c) => own.filter((r) => c.re.test(r.text)).length >= 3).map((c) => c.id)
}

const highProtein = (c: Cand) => c.n.protein >= (c.category === 'snack' ? 10 : 20) && (c.n.protein * 4) / c.n.kcal >= 0.25
function moodOk(c: Cand, mood: Mood): boolean {
  if (mood === 'protein') return highProtein(c)
  if (mood === 'quick') return c.quick
  if (mood === 'picks') return c.lib ? !isBusy(c.lib) : !!c.recipe?.libId && !isBusy(libById(c.recipe.libId))
  if (mood === 'busy') return c.lib ? isBusy(c.lib) : isBusy(libById(c.recipe?.libId))
  return CUISINES.find((x) => x.id === mood)!.re.test(c.text)
}

export const cookDays = (cook: Cook): number[] => (cook === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : cook === 'other' ? [0, 2, 4, 6] : [0, 3])
const SHARE: Record<Meal, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.35, snack: 0.1 }

export type Draft = { date: string; meal: Meal; cand: Cand; leftover: boolean; source?: number; servings: number }

export type PlanInput = {
  start: string
  meals: Meal[]
  cook: Cook
  mood: Mood
  recipes: Recipe[]
  lang: Lang
  plan: PlanItem[]
  /** Everyone whose goals the shared meals should fit (hers first). */
  targets: Macros[]
  household: number
  today: string
  /** Her shopping list: what she ticked off lately (and hasn't marked as run out) is probably still at home. */
  shop?: ShoppingState
}

export function buildWeek(o: PlanInput): Draft[] {
  const all = candidates(o.recipes, o.lang)
  const libOf = new Map(o.recipes.filter((r) => r.libId).map((r) => [r.id, r.libId!]))
  const recent = new Set(o.plan.filter((p) => p.date >= addDays(o.today, -21)).map((p) => libOf.get(p.recipeId) ?? p.recipeId))
  const taken = (date: string, meal: Meal) => o.plan.some((p) => p.date === date && p.meal === meal)
  const used = new Map<string, number>() // times each is already in this week
  const days = Array.from({ length: 7 }, (_, i) => addDays(o.start, i))
  const me = o.targets[0]
  const gap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5
  // Meals she's already planned this week count too (for using things up and not repeating an idea).
  const byId = new Map(all.filter((c) => c.recipe).map((c) => [c.recipe!.id, c]))
  // What's probably still at home from last week: things she bought (cupboard things for 4 weeks, fresh ones for a week),
  // and what last week's meals used, in case some is left. Fresh things only count for the first 3 days of the plan.
  const fresh = (k: string) => PERISHABLE.includes(categorise(k))
  const bought = Object.entries(o.shop?.lastBought ?? {}).map(([k, d]) => ({ key: k.split('|')[0], fresh: fresh(k.split('|')[0]), age: daysBetween(d, o.today) }))
    .filter((h) => h.key && !PANTRY.test(h.key) && !(o.shop?.out ?? []).some((x) => x.split('|')[0] === h.key) && h.age >= 0 && h.age <= (h.fresh ? 7 : 28))
  const lastWeek = o.plan.filter((p) => !p.leftoverOf && p.date < o.start && p.date >= addDays(o.start, -7))
    .flatMap((p) => { const r = o.recipes.find((x) => x.id === p.recipeId); return r ? buysOf(r.ingredients.map((i) => i.name)) : [] })
    .map((k) => ({ key: k, fresh: fresh(k), age: 0 }))
  const atHome = [...bought, ...lastWeek]
  const already = o.plan.filter((p) => p.date >= o.start && p.date <= addDays(o.start, 6)).flatMap((p) => { const c = byId.get(p.recipeId); return c ? [{ date: p.date, cand: c }] : [] })

  /** Best fit for a meal: close to its share of calories, enough protein for a main meal, not used this week, fresh,
   * uses up what other meals that week open (half a tin of beans, a bag of spinach), but not the same idea two days running. */
  function pick(meal: Meal, date: string, share: number, people: Macros[] = [me]): Cand | null {
    const week = [...already, ...out.filter((x) => !x.leftover).map((x) => ({ date: x.date, cand: x.cand }))]
    const pool = all.filter((c) => c.category === meal)
    const busy = o.mood === 'busy'
    // Busy babe lunches and dinners work for either, so a no-cook week doesn't repeat itself.
    const moody = busy && meal !== 'breakfast' && meal !== 'snack'
      ? all.filter((c) => (c.category === 'lunch' || c.category === 'dinner') && moodOk(c, 'busy'))
      : pool.filter((c) => moodOk(c, o.mood))
    // Busy babe has only one breakfast and one snack, so those also take other 5-minute, no-cooking ones.
    const base = moody.length >= 2 ? moody : busy ? [...moody, ...pool.filter((c) => !moody.includes(c) && (c.lib?.handsOn ?? c.recipe?.handsOn ?? c.recipe?.minutes ?? 99) <= 5)] : pool
    const list = weekShuffle(base.length >= 2 ? base : pool, (c) => c.key, o.start + meal)
    let best: Cand | null = null, bestScore = Infinity
    list.forEach((c, i) => {
      let s = i * 0.02 // the weekly shuffle breaks ties
      for (const t of people) {
        const budget = t.kcal * share
        s += Math.abs(c.n.kcal - budget) / budget
        if (c.n.kcal > budget * 1.25) s += 3
        if (meal !== 'snack' && c.n.protein < proteinShare(t) * 0.7) s += 1.5
      }
      s += 4 * (used.get(c.key) ?? 0)
      if (recent.has(c.key)) s += 1
      // Uses up something another meal within 3 days opens: a small nudge, up to two things.
      const others = week.filter((w) => w.cand.key !== c.key)
      const shared = c.buys.filter((b) => others.some((w) => gap(w.date, date) <= 3 && w.cand.buys.some((x) => sameBuy(b, x)))).length
      s -= 0.25 * Math.min(shared, 2)
      // Uses up something she's probably still got from last week.
      const home = c.buys.filter((b) => atHome.some((h) => sameBuy(b, h.key) && (!h.fresh || gap(o.start, date) <= 2))).length
      s -= 0.2 * Math.min(home, 2)
      // Too samey: the same kind of dish, or mostly the same shopping, the day before or after (less so two days apart).
      for (const w of others) {
        const g = gap(w.date, date)
        if (g > 2) continue
        const overlap = c.buys.length && w.cand.buys.length ? c.buys.filter((b) => w.cand.buys.some((x) => sameBuy(b, x))).length / Math.min(c.buys.length, w.cand.buys.length) : 0
        if (c.dish.some((d) => w.cand.dish.includes(d)) || overlap >= 0.6) s += g <= 1 ? 2 : 0.8
      }
      if (s < bestScore) { best = c; bestScore = s }
    })
    if (best) used.set((best as Cand).key, (used.get((best as Cand).key) ?? 0) + 1)
    return best
  }

  const out: Draft[] = []
  const cooks = cookDays(o.cook)
  const wants = (m: Meal) => o.meals.includes(m)
  // Dinners first: what's cooked on a cook day, and the leftovers on the days after (2 days at most).
  let source = -1, cookedOn = -99
  const dinnerOf: (number | null)[] = Array(7).fill(null)
  if (wants('dinner')) days.forEach((d, i) => {
    if (taken(d, 'dinner')) { source = -1; return }
    if (cooks.includes(i) || source < 0 || i - cookedOn > 2) {
      // A dinner that also covers tomorrow's lunch aims a little lower, so both fit.
      const c = pick('dinner', d, wants('lunch') && o.cook !== 'daily' ? 0.32 : SHARE.dinner, o.targets)
      if (!c) return
      out.push({ date: d, meal: 'dinner', cand: c, leftover: false, servings: o.household })
      source = out.length - 1; cookedOn = i
    } else out.push({ date: d, meal: 'dinner', cand: out[source].cand, leftover: true, source, servings: o.household })
    dinnerOf[i] = out.length - 1
  })
  for (const [i, d] of days.entries()) {
    if (wants('breakfast') && !taken(d, 'breakfast')) { const c = pick('breakfast', d, SHARE.breakfast); if (c) out.push({ date: d, meal: 'breakfast', cand: c, leftover: false, servings: o.household }) }
    if (wants('lunch') && !taken(d, 'lunch')) {
      // Lunch is last night's dinner when she cooks less often, as long as it was cooked in the last 2 days.
      const prev = i > 0 ? dinnerOf[i - 1] : null
      const src = prev === null ? null : out[prev].leftover ? out[prev].source! : prev
      const srcDay = src === null ? -99 : days.indexOf(out[src].date)
      if (o.cook !== 'daily' && src !== null && i - srcDay <= 2) out.push({ date: d, meal: 'lunch', cand: out[src].cand, leftover: true, source: src, servings: o.household })
      else { const c = pick('lunch', d, SHARE.lunch); if (c) out.push({ date: d, meal: 'lunch', cand: c, leftover: false, servings: o.household }) }
    }
    if (wants('snack') && !taken(d, 'snack')) { const c = pick('snack', d, SHARE.snack); if (c) out.push({ date: d, meal: 'snack', cand: c, leftover: false, servings: o.household }) }
  }
  // Cook enough for every leftover meal it covers.
  out.forEach((x) => { if (x.leftover) out[x.source!].servings += o.household })
  return out // sources always come before their leftovers, so keep this order for commitWeek
}

/** Put the drafts in the plan (Bestie picks are copied into her recipes first). Returns the drafts with their recipes. */
export function commitWeek(drafts: Draft[], s: { recipes: Recipe[]; lang: Lang; saveRecipe: (r: Recipe) => void; addPlan: (p: Omit<PlanItem, 'id'>) => string }) {
  const recipeIds = new Map<string, string>()
  const idOf = (c: Cand) => {
    if (c.recipe) return c.recipe.id
    if (!recipeIds.has(c.key)) { const copy = ownCopy(c.lib!.id, s.recipes, s.lang, s.saveRecipe); if (copy) recipeIds.set(c.key, copy.id) }
    return recipeIds.get(c.key)
  }
  const planIds: string[] = []
  drafts.forEach((d, i) => {
    const recipeId = idOf(d.cand)
    if (!recipeId) { planIds[i] = ''; return }
    planIds[i] = s.addPlan({ date: d.date, meal: d.meal, recipeId, servings: d.servings, ...(d.leftover && planIds[d.source!] ? { leftoverOf: planIds[d.source!] } : {}) })
  })
  return planIds
}
