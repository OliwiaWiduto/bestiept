// Which reminders are due for one person right now. Pure (no database), so it can be tested on its own.
// Times are her local time; the sender runs at :00 and :30.

export type Kind = 'week' | 'plan' | 'dinnerTonight' | 'shop' | 'lunch' | 'dinnerLog' | 'comeback'
export type Person = {
  lang: 'en' | 'pl'
  logDates: string[]                         // YYYY-MM-DD of every logged meal in the last 14 days (repeats fine)
  loggedToday: string[]                      // meals logged today: breakfast | lunch | dinner | snack
  plan: { date: string; meal: string; title: string; recipeId: string; leftover: boolean }[] // own + household, around this week
  tickedThisWeek: boolean                    // anything ticked on the shopping list this week
  planSlot: Slot                             // when she usually plans (learned), or the default
  shopSlot: Slot                             // when she usually shops (learned), or the default
  sentToday: Kind[]
  sentThisWeek: Kind[]                       // last 7 days
  firstDay?: string                          // first day on the app (her first weight, saved at onboarding)
  recapSeen?: string                         // the Sunday whose Your week on a plate she's already opened
  week?: WeekStats                           // last week, for the Your week on a plate message
}
/** Last week (the 7 days before today), for a Your week on a plate message that's about her. */
export type WeekStats = {
  loggedDays: number
  proteinDays: number
  topMeal?: { name: string; count: number }
  /** A food she had more often than almost everyone on the app (only when that's really true) */
  topFood?: { key: string; pct: number }
}
export type Slot = { dow: number; hhmm: string; learned: boolean }
export type Message = { kind: Kind; title: string; body: string; url: string; tag: string }

const COPY = {
  en: {
    weekFood: ['Top {p}% for {food} 🥣', 'Out of everyone on BestiePT. Guess how many times you had {food} this week…'],
    weekMeal: ['Again?? 👀', 'Guess how many times {meal} made the cut this week.'],
    weekSeven: ['7 out of 7 👏', 'Not everyone pulls that off. And there’s more…'],
    weekProtein: ['Protein era 💪', 'See how many days you smashed it this week.'],
    week: ['We crunched your week', 'One number might surprise you.'],
    plan: ['Plan your week? 🗓️', 'Pick a few favourites and your list writes itself.'],
    planFri: ['Plan next week? 🗓️', 'Sort it tonight, then shop over the weekend.'],
    planSat: ['Weekend shop? 🛒', 'Plan a few meals and your list writes itself.'],
    dinnerTonight: ['Tonight’s dinner 🍽️', '{title}. Tap to see the recipe.'],
    shop: ['Done your shopping yet?', '{n} {meals} waiting on your list.'],
    lunch: ['What did you have for lunch?', 'Log it now while you remember.'],
    dinnerLog: ['Log your dinner', 'Finish your day and see how it adds up.'],
    comeback: ['We’ve missed you', 'Log one meal today to get back into the swing of it. No pressure.'],
  },
  pl: {
    weekFood: ['Top {p}% {lovers} 🥣', 'Spośród wszystkich w BestiePT. Zgadnij, ile razy w tym tygodniu było na Twoim talerzu…'],
    weekMeal: ['Znowu?? 👀', 'Zgadnij, ile razy {meal} trafiło na Twój talerz w tym tygodniu.'],
    weekSeven: ['7 na 7 👏', 'Nie każdej się to udaje. A to nie wszystko…'],
    weekProtein: ['Białkowa era 💪', 'Zobacz, ile dni dałaś radę w tym tygodniu.'],
    week: ['Podliczyłyśmy Twój tydzień', 'Jedna liczba może Cię zaskoczyć.'],
    plan: ['Plan na tydzień? 🗓️', 'Wybierz kilka ulubionych dań, a lista zrobi się sama.'],
    planFri: ['Plan na tydzień? 🗓️', 'Ogarnij go dziś, a zakupy zrób w weekend.'],
    planSat: ['Zakupy w weekend? 🛒', 'Zaplanuj kilka posiłków, a lista zrobi się sama.'],
    dinnerTonight: ['Dzisiejsza kolacja 🍽️', '{title}. Dotknij, żeby zobaczyć przepis.'],
    shop: ['Zakupy już zrobione?', 'Lista na zaplanowane posiłki ({n}) czeka.'],
    lunch: ['Co zjadłaś na lunch?', 'Zapisz teraz, póki pamiętasz.'],
    dinnerLog: ['Zapisz kolację', 'Domknij dzień i zobacz, jak wyszło.'],
    comeback: ['Brakowało nam Ciebie', 'Zapisz dziś jeden posiłek i wracamy do rytmu. Bez presji.'],
  },
} as const

/** Foods we can spot in what she logged (English or Polish), for "top 5% of oat lovers". First match per meal wins per food. */
export const FOODS: { key: string; re: RegExp; en: [string, string]; pl: string }[] = [
  { key: 'oats', re: /\boats?\b|porridge|overnight oat|owsian|płatk\S* owsian/, en: ['oat lovers', 'oats'], pl: 'fanek owsianki' },
  { key: 'eggs', re: /\beggs?\b|omelet|frittata|shakshuka|jajk|jajecz|jaj\b|omlet/, en: ['egg lovers', 'eggs'], pl: 'fanek jajek' },
  { key: 'salmon', re: /salmon|łoso/, en: ['salmon lovers', 'salmon'], pl: 'fanek łososia' },
  { key: 'chicken', re: /chicken|kurczak|kurczę|kurczaczk/, en: ['chicken lovers', 'chicken'], pl: 'fanek kurczaka' },
  { key: 'avocado', re: /avocado|awokado/, en: ['avocado lovers', 'avocado'], pl: 'fanek awokado' },
  { key: 'berries', re: /berr|malin|borów|truskaw|jagod/, en: ['berry lovers', 'berries'], pl: 'fanek owoców jagodowych' },
  { key: 'yoghurt', re: /yog|skyr|jogurt/, en: ['yoghurt lovers', 'yoghurt'], pl: 'fanek jogurtu' },
  { key: 'banana', re: /banana|banan/, en: ['banana lovers', 'bananas'], pl: 'fanek bananów' },
  { key: 'pasta', re: /pasta|spaghetti|penne|orzo|tagliatelle|makaron/, en: ['pasta lovers', 'pasta'], pl: 'fanek makaronu' },
  { key: 'coffee', re: /coffee|latte|cappuccino|flat white|espresso|americano|\bkaw/, en: ['coffee lovers', 'coffee'], pl: 'fanek kawy' },
  { key: 'chocolate', re: /chocolate|\bchoc\b|nutella|czekolad/, en: ['chocolate lovers', 'chocolate'], pl: 'fanek czekolady' },
  { key: 'cottage', re: /cottage cheese|twaróg|twarog|serek wiejsk|serka wiejsk/, en: ['cottage cheese lovers', 'cottage cheese'], pl: 'fanek serka wiejskiego' },
]
/** How many of her meals last week had each food (a meal counts once per food). */
export function foodCounts(meals: { name: string; items: string[] }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of meals) {
    const text = [m.name, ...m.items].join(' ').toLowerCase()
    for (const f of FOODS) if (f.re.test(text)) out[f.key] = (out[f.key] ?? 0) + 1
  }
  return out
}
/**
 * The food she's genuinely top of the app for. Compared with everyone who logged on 2+ days last week; only when at
 * least 50 people did (so the claim is honest), she had it 3+ times, and she's in the top 10%. Rounded up to 1, 5 or 10.
 */
export function topFood(mine: Record<string, number>, everyone: Record<string, number>[]): { key: string; pct: number } | undefined {
  if (everyone.length < 50) return undefined
  let best: { key: string; pct: number } | undefined
  for (const f of FOODS) {
    const n = mine[f.key] ?? 0
    if (n < 3) continue
    const above = everyone.filter((e) => (e[f.key] ?? 0) > n).length
    const share = ((above + 1) / everyone.length) * 100
    const pct = share <= 1 ? 1 : share <= 5 ? 5 : share <= 10 ? 10 : 0
    if (pct && (!best || pct < best.pct)) best = { key: f.key, pct }
  }
  return best
}

/** The Your week on a plate message, about her week: top food, go-to meal, all 7 days, protein, or the curious fallback. */
export function weekMessage(p: Person): Message {
  const w = p.week
  const food = w?.topFood && FOODS.find((f) => f.key === w.topFood!.key)
  const [kind, vars]: [keyof typeof COPY.en, Record<string, string | number>] =
    food ? ['weekFood', { p: w!.topFood!.pct, lovers: p.lang === 'pl' ? food.pl : food.en[0], food: food.en[1] }]
    : w?.topMeal && w.topMeal.count >= 3 ? ['weekMeal', { meal: p.lang === 'pl' ? w.topMeal.name.trim() : w.topMeal.name.trim().replace(/^./, (c) => c.toLowerCase()) }]
    : w && w.loggedDays >= 7 ? ['weekSeven', {}]
    : w && w.proteinDays >= 4 ? ['weekProtein', {}]
    : ['week', {}]
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
  const [t, b] = COPY[p.lang][kind]
  return { kind: 'week', title: fill(t), body: fill(b), url: '/week', tag: 'week' }
}
/** Who gets Your week on a plate: logged on 2+ of the last 7 days, on the app more than a week, hasn't opened it or had it. */
export const weekDue = (p: Person, today: string) => {
  const days = new Set(p.logDates)
  const lastWeek = [...Array(7)].filter((_, i) => days.has(addDays(today, -1 - i))).length
  return lastWeek >= 2 && !!p.firstDay && p.firstDay <= addDays(today, -8) && p.recapSeen !== today && !p.sentThisWeek.includes('week')
}

/**
 * When she usually does something, from the times she did it (ms): group times less than 2 hours apart into one
 * session, take her most common weekday, and the typical half hour on that day (kept between 9:00 and 20:30).
 * Needs 2 sessions on that weekday to count as learned; until then, the fallback.
 */
export function usualSlot(times: number[], tz: string, fallback: { dow: number; hhmm: string }): Slot {
  const sorted = [...times].filter(Number.isFinite).sort((a, b) => a - b)
  const starts = sorted.filter((t, i) => i === 0 || t - sorted[i - 1] > 2 * 3600_000).slice(-10)
  const local = starts.map((t) => {
    let parts: Record<string, string>
    try { parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map((p) => [p.type, p.value])) }
    catch { parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map((p) => [p.type, p.value])) }
    return { dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday), mins: Number(parts.hour) * 60 + Number(parts.minute) }
  })
  const count = new Map<number, number>()
  for (const l of local) count.set(l.dow, (count.get(l.dow) ?? 0) + 1)
  const best = [...count.entries()].sort((a, b) => b[1] - a[1] || local.findLastIndex((l) => l.dow === b[0]) - local.findLastIndex((l) => l.dow === a[0]))[0]
  if (!best || best[1] < 2) return { ...fallback, learned: false }
  const mins = local.filter((l) => l.dow === best[0]).map((l) => l.mins).sort((a, b) => a - b)
  const mid = Math.min(20 * 60 + 30, Math.max(9 * 60, Math.floor(mins[Math.floor(mins.length / 2)] / 30) * 30))
  return { dow: best[0], hhmm: `${String(Math.floor(mid / 60)).padStart(2, '0')}:${mid % 60 ? '30' : '00'}`, learned: true }
}

const addDays = (k: string, n: number) => { const d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/** Monday of the week (the plan's weeks run Monday to Sunday). */
export const monday = (k: string) => { const d = new Date(k + 'T12:00:00Z'); return addDays(k, -((d.getUTCDay() + 6) % 7)) }

/** today: her local date. hhmm: her local time as "14:30" (the half hour we're on). dow: 0 = Sunday. */
export function due(p: Person, today: string, hhmm: string, dow: number): Message[] {
  if (p.sentToday.length >= 2) return []
  const days = new Set(p.logDates)
  const logger = [...Array(7)].filter((_, i) => days.has(addDays(today, -i))).length >= 2
  const recentPlan = p.plan.some((x) => x.date >= addDays(today, -21))
  const planner = recentPlan
  const active = logger || planner || [...days].length > 0
  const week = monday(today)
  const out: Message[] = []
  const say = (kind: Kind, url: string, vars: Record<string, string | number> = {}, copy: keyof typeof COPY['en'] = kind) => {
    if (p.sentToday.includes(kind)) return
    const [t, b] = COPY[p.lang][copy]
    const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
    out.push({ kind, title: fill(t), body: fill(b), url, tag: kind })
  }

  // Your week on a plate: Sunday 10:00, for the week just gone (Sunday to Saturday), if she logged on 2+ of those days,
  // has been on the app for more than a week and hasn't opened it yet. Opens straight into the recap.
  if (dow === 0 && hhmm === '10:00' && weekDue(p, today) && !p.sentToday.includes('week')) out.push(weekMessage(p))
  // Planning: at the time she usually plans (learned), or for everyone else Friday 6pm so the weekend is free for the shop,
  // with one more nudge on Saturday at 10am if it's still not done. Only if the week she's planning has fewer than 3 meals.
  // Planners, and anyone not using the app lately (not loggers who don't plan).
  const planTime = p.planSlot.learned ? dow === p.planSlot.dow && hhmm === p.planSlot.hhmm : (dow === 5 && hhmm === '18:00') || (dow === 6 && hhmm === '10:00')
  if (planTime && (planner || !active) && !p.sentToday.includes('week') && !out.some((m) => m.kind === 'week')) {
    // Planning on a Monday is for this week; any other day, for the week starting next Monday.
    const target = dow === 1 ? week : monday(addDays(today, 7))
    const planned = p.plan.filter((x) => x.date >= target && x.date <= addDays(target, 6)).length
    if (planned < 3) say('plan', '/plan', {}, p.planSlot.learned ? 'plan' : dow === 5 ? 'planFri' : 'planSat')
  }
  // Tonight's dinner (planners): what's planned, a tap away.
  if (hhmm === '16:30') {
    const dinner = p.plan.find((x) => x.date === today && x.meal === 'dinner')
    if (dinner) say('dinnerTonight', `/recipes/${encodeURIComponent(dinner.recipeId)}`, { title: dinner.title })
  }
  // Shopping: at the time she usually shops (learned; until then Monday 5pm), if the week has meals planned and nothing
  // is ticked yet; once more the next day at the same time if it's still untouched.
  const usualShop = dow === p.shopSlot.dow, dayAfter = dow === (p.shopSlot.dow + 1) % 7 && p.sentThisWeek.includes('shop')
  if (hhmm === p.shopSlot.hhmm && (usualShop || dayAfter) && !p.tickedThisWeek) {
    const meals = p.plan.filter((x) => !x.leftover && x.date >= today && x.date <= addDays(week, 6)).length
    if (meals > 0) say('shop', '/shopping', { n: meals, meals: meals === 1 ? 'meal' : 'meals' })
  }
  const lapsed = !days.has(today) && !days.has(addDays(today, -1))
  if (logger) {
    // Lunch: only while she's in the habit (logged yesterday); after a gap she gets the gentler "missed you" instead.
    if (hhmm === '14:30' && p.loggedToday.length === 0 && days.has(addDays(today, -1))) say('lunch', '/')
    if (hhmm === '20:30' && p.loggedToday.length > 0 && !p.loggedToday.includes('dinner')) say('dinnerLog', '/')
  }
  // Coming back: she logged on 2+ days in the last fortnight but not yesterday or today. Once a week at most.
  if (hhmm === '19:00' && lapsed && [...days].filter((d) => d >= addDays(today, -14)).length >= 2 && !p.sentThisWeek.includes('comeback')) say('comeback', '/')

  return out.slice(0, 2 - p.sentToday.length)
}
