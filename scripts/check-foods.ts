import { COMMON } from '../src/lib/commonFoods'
import fs from 'fs'
const d = JSON.parse(fs.readFileSync(new URL('../public/cofid.json', import.meta.url),'utf8'))
const rows: any[] = Object.values(d).find((v: any) => Array.isArray(v) && Array.isArray(v[0])) as any
const names = new Map(rows.map((r: any) => [r[0], r[1]]))
const tests: [string, number, number][] = [
 ['coconut milk',150,240],['light coconut milk',50,110],['tinned coconut milk',150,240],['coconut cream',250,400],
 ['sugar snap peas',30,60],['mangetout',30,60],['peas',50,90],['caster sugar',380,410],['brown sugar',350,410],
 ['chicken stock',0,30],['beef stock cube',0,30],['vegetable broth',0,30],['chicken breast',100,130],['chicken thighs',110,220],
 ['peanut butter',550,650],['butter',700,760],['unsalted butter',700,760],['buttermilk',30,60],['butter beans',60,120],
 ['egg noodles',330,400],['eggs',130,160],['egg whites',40,60],['egg yolk',300,340],['rice vinegar',0,40],['apple cider vinegar',0,40],
 ['rice',340,370],['rice noodles',340,380],['rice paper',300,360],['watercress',-1,-1],['watermelon',-1,-1],['water',0,0],['ice',0,0],
 ['ice cream',150,260],['milk chocolate',480,560],['dark chocolate',480,600],['milk',40,70],['oat milk',35,60],['almond milk',10,30],
 ['sour cream',150,300],['double cream',400,500],['single cream',150,220],['greek yogurt',90,140],['sweet chilli sauce',150,260],
 ['ketchup',90,130],['tomatoes',15,25],['chopped tomatoes',15,30],['lime juice',20,40],['lemon',20,40],['spring onions',15,40],
 ['red onion',30,45],['soy sauce',40,80],['sesame oil',880,900],['olive oil',880,900],['honey',280,330],['peppercorns',-1,600],
 ['popcorn',-1,-1],['sweetcorn',60,130],['salted peanuts',-1,-1],['salmon fillet',150,240],['tofu',70,150],['feta',250,280],
 ['basmati rice',340,370],['orzo',340,370],['spaghetti',340,370],['plain flour',330,370],['rolled oats',350,400],['banana',80,100],
 // Busy babe shortcuts, and "kawałki" (pieces) is not coffee (kawa)
 ['kawałki kurczaka',100,220],['kawa rozpuszczalna',0,10],['high-protein wrap',240,300],['tortilla proteinowa',240,300],['wholemeal wrap',260,320],
 ['reduced-sugar baked beans',50,90],['chunky cod fish fingers',170,240],['strawberry high-protein yogurt',50,90],['roast chicken',130,180],
 ['ready-to-wok noodles',130,180],['peri-peri sauce',20,120],['łagodna salsa',20,60],['humus light',180,260],['gotowe puree ziemniaczane',70,130],
]
let bad = 0
for (const [n, lo, hi] of tests) {
  const row = COMMON.find(([re]) => re.test(n.toLowerCase()))
  const kcal = !row ? -1 : typeof row[1] === 'string' ? (names.get(row[1]) ?? 'MISSING ' + row[1]) : row[1][0]
  const ok = lo === -1 && hi === -1 ? kcal === -1 : typeof kcal === 'number' && kcal >= lo && kcal <= hi || (lo === -1 && kcal === -1)
  if (!ok) { bad++; console.log('BAD', n, '->', kcal, row ? String(row[0]).slice(0,40) : '') }
}
console.log(bad ? 'FAILED ' + bad : 'ok', 'of', tests.length); if (bad) process.exit(1)

// How many grams a recipe line comes to, roughly.
import { parseIngredient } from '../src/lib/util'
import { ingredientGrams } from '../src/lib/grams'
const grams: [string, number, number][] = [
  ['2 tablespoons olive oil', 25, 35], ['1 teaspoon salt', 4, 6], ['8 oz cream cheese', 220, 235], ['1 lb chicken thighs', 440, 470], ['2-3 garlic cloves', 10, 15],
  ['1 1/2 cups flour', 170, 200], ['1 cup rolled oats', 80, 100], ['1 cup milk', 230, 250], ['2 cups spinach', 50, 70], ['1 eggplant', 250, 350], ['3 spring onions', 30, 60],
  ['1 onion', 120, 180], ['2 x 400g tins chickpeas', 800, 800], ['2 eggs', 90, 110], ['1 stick butter', 110, 116], ['2 szklanki mąki', 240, 260], ['3 łyżek oliwy', 40, 50],
  ['4 lean chicken sausages', 180, 220], ['4 paluszki rybne', 100, 140],
]
let badG = 0
for (const [l, lo, hi] of grams) { const g = ingredientGrams(parseIngredient(l)); if (g < lo || g > hi) { badG++; console.log('BAD grams', l, '->', g) } }
console.log(badG ? 'FAILED ' + badG : 'ok', 'of', grams.length, 'amounts'); if (badG) process.exit(1)
// An old recipe line saved before the unit was known
if (ingredientGrams({ id: 'x', amount: 2, unit: '', name: 'tablespoons olive oil' }) !== 30) { console.log('FAILED old unit line'); process.exit(1) }

// The shopping list treats differently worded copies of an ingredient as one thing.
import { ingredientKey } from '../src/lib/shopping'
const same: [string, string][] = [['olive oil', 'extra-virgin olive oil, for frying'], ['olive oil', 'a drizzle of good-quality olive oil'], ['oliwa', 'oliwy z oliwek'], ['garlic', '2 cloves garlic'.slice(2)], ['czosnek', 'ząbki czosnku'], ['potatoes', 'potato'], ['basil', 'fresh basil leaves']]
const diff = same.filter(([a, b]) => ingredientKey(a) !== ingredientKey(b))
if (diff.length) { console.log('FAILED shopping matches', diff); process.exit(1) } else console.log('ok', same.length, 'shopping matches')

// Everyday shopping words translate without the AI.
import { dictTranslate } from '../src/lib/groceryDict'
const words: [string, 'en' | 'pl', string][] = [['milk', 'pl', 'mleko'], ['Sparkling water', 'pl', 'woda gazowana'], ['avocados', 'pl', 'awokado'], ['toilet roll', 'pl', 'papier toaletowy'],
  ['mleko', 'en', 'milk'], ['jablka', 'en', 'apples'], ['maslo', 'en', 'butter'], ['jajka', 'en', 'eggs'], ['mleko', 'pl', 'mleko'], ['milk', 'en', 'milk'], ['chleb', 'en', 'bread'], ['eggs', 'pl', 'jajka']]
const wrong = words.filter(([w, l, want]) => dictTranslate(w, l) !== want).map(([w, l, want]) => `${w}→${l}: ${dictTranslate(w, l)} (want ${want})`)
if (wrong.length) { console.log('FAILED dictionary', wrong); process.exit(1) } else console.log('ok', words.length, 'dictionary words')

// Bestie picks and Busy babe: every ingredient is in our food data (in both languages), and the stored numbers match it.
import { LIBRARY } from '../src/lib/library'
import { libNutrition } from './libNutrition'
const libBad: string[] = []
for (const l of LIBRARY) {
  const en = libNutrition(l, 'en'), pl = libNutrition(l, 'pl')
  if (en.missing.length || pl.missing.length) libBad.push(`${l.id}: not in food data: ${[...en.missing, ...pl.missing].join(', ')}`)
  if (l.en.ingredients.length !== l.pl.ingredients.length || l.en.steps.length !== l.pl.steps.length) libBad.push(`${l.id}: English and Polish don't line up`)
  for (const k of ['kcal', 'protein'] as const) {
    if (Math.abs(en.per[k] - l.nutrition[k]) > Math.max(3, l.nutrition[k] * 0.03)) libBad.push(`${l.id}: stored ${k} ${l.nutrition[k]}, ingredients give ${en.per[k]}`)
    if (Math.abs(pl.per[k] - en.per[k]) > Math.max(5, en.per[k] * 0.08)) libBad.push(`${l.id}: Polish ${k} ${pl.per[k]} vs English ${en.per[k]}`)
  }
  if (l.handsOn > 15) libBad.push(`${l.id}: more than 15 minutes hands-on`)
}
if (libBad.length) { console.log('FAILED Bestie picks / Busy babe', libBad); process.exit(1) } else console.log('ok', LIBRARY.length, 'Bestie picks and Busy babe recipes')

// Cooking mode: each step shows only the ingredients it uses (whole words, not "sweet" = sweet chilli or "sprinkle" = spring onions).
import { stepIngredients } from '../src/lib/stepIngredients'
const stepCases: [string[], string, string[]][] = [
  [['sweetcorn', 'sweet chilli', 'tuna'], 'Add the sweet corn and stir.', ['sweetcorn']],
  [['sweetcorn', 'sweet chilli sauce', 'red chilli'], 'Drizzle over the sweet chili sauce.', ['sweet chilli sauce']],
  [['red onion', 'spring onions', 'cheddar cheese'], 'Fry the red onion.', ['red onion']],
  [['spring onions', 'cheddar cheese', 'cream cheese'], 'Sprinkle over the cheese.', ['cheddar cheese', 'cream cheese']],
  [['cheddar cheese', 'cream cheese'], 'Stir in the cream cheese.', ['cream cheese']],
  [['chicken thighs', 'chickpeas', 'chicken stock'], 'Add the chicken.', ['chicken thighs']],
  [['peanut butter', 'butter'], 'Melt the butter.', ['butter']],
  [['kukurydza konserwowa', 'słodki sos chili', 'tuńczyk'], 'Dodaj kukurydzę.', ['kukurydza konserwowa']],
  [['2 łyżki sosu sojowego', '1 łyżka słodkiego sosu chili'], 'Dodaj sos sojowy i słodki sos chili.', ['2 łyżki sosu sojowego', '1 łyżka słodkiego sosu chili']],
]
const stepBad = stepCases.filter(([names, step, want]) => {
  const got = stepIngredients(step, names.map((name, i) => ({ id: String(i), name, amount: null, unit: '' }))).map((i) => i.name)
  return got.join('|') !== want.join('|') && (console.log('  step:', step, 'got', got, 'want', want), true)
})
if (stepBad.length) { console.log('FAILED cooking steps', stepBad.length); process.exit(1) } else console.log('ok', stepCases.length, 'cooking steps')

// Planning a week: meals that share shopping (half a tin of black beans) go near each other,
// but not the same idea two days running (fajitas, then fajita soup).
import { buildWeek } from '../src/lib/planner'
{
  const R = (id: string, title: string, ings: string[]) => ({ id, title, category: 'dinner', servings: 2, minutes: 25, favourite: false, ingredients: ings.map(parseIngredient), equipment: [], steps: [], nutrition: { kcal: 560, protein: 40, carbs: 40, fat: 15, fibre: 8, sugar: 5 }, createdAt: 1, lang: 'en' } as any)
  const mine = [
    R('f1', 'Chicken fajitas', ['2 chicken breasts', '2 peppers', '1 onion', '4 tortillas', '1 tbsp fajita seasoning']),
    R('f2', 'Chicken fajita soup', ['2 chicken breasts', '2 peppers', '1 onion', '400g chopped tomatoes', '1 tbsp fajita seasoning']),
    R('f3', 'Black bean quesadillas', ['200g black beans', '2 tortillas', '60g cheddar', '2 tbsp salsa']),
  ]
  const t = { kcal: 1700, protein: 110, carbs: 180, fat: 60, fibre: 30, sugar: 50 }
  const w = buildWeek({ start: '2026-11-30', meals: ['dinner'], cook: 'daily', mood: 'mexican', recipes: mine, lang: 'en', plan: [], targets: [t], household: 1, today: '2026-11-29' })
  const bad: string[] = []
  w.forEach((a, i) => { const b = w[i + 1]; if (b && a.cand.key !== b.cand.key && a.cand.dish.some((d) => b.cand.dish.includes(d))) bad.push(`${a.cand.title} then ${b.cand.title}`) })
  const shares = w.some((a, i) => w.slice(i + 1, i + 4).some((b) => b.cand.key !== a.cand.key && a.cand.buys.some((x) => b.cand.buys.includes(x))))
  if (bad.length || !shares) { console.log('FAILED week planning', bad, shares ? '' : 'nothing shared'); process.exit(1) } else console.log('ok week planning')
}
// What she bought last week and hasn't run out of (black beans, spinach) gets used up in the new plan.
{
  const t = { kcal: 1700, protein: 110, carbs: 180, fat: 60, fibre: 30, sugar: 50 }
  const shop = { ticked: {}, extras: [], staples: [], staplesAsked: true, out: [], lastBought: { 'black bean': '2026-11-24', spinach: '2026-11-27' } }
  const o = { start: '2026-11-30', meals: ['dinner'], cook: 'daily', mood: 'protein', recipes: [], lang: 'en', plan: [], targets: [t], household: 1, today: '2026-11-29' } as any
  const uses = (w: ReturnType<typeof buildWeek>, x: string) => w.filter((d) => d.cand.buys.some((b) => b.includes(x))).length
  const before = buildWeek(o), after = buildWeek({ ...o, shop })
  const ranOut = buildWeek({ ...o, shop: { ...shop, out: ['black bean'] } })
  if (uses(after, 'black bean') <= uses(before, 'black bean') || uses(ranOut, 'black bean') > uses(before, 'black bean')) { console.log('FAILED using up what she has', uses(before, 'black bean'), uses(after, 'black bean'), uses(ranOut, 'black bean')); process.exit(1) } else console.log('ok using up what she has')
}
// "We think you've already got these": one line per staple, however it's written. "Salt and pepper" is two things,
// olive oil in tbsp, ml and "for frying" is one, and red peppers aren't the pepper staple.
import { buildList, DEFAULT_STAPLES } from '../src/lib/shopping'
{
  const R = (id: string, ings: string[]) => ({ id, title: id, category: 'dinner', servings: 2, favourite: false, ingredients: ings.map(parseIngredient), equipment: [], steps: [], nutrition: { kcal: 1, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0 }, createdAt: 1 } as any)
  const rs = [R('a', ['salt and pepper', '1 tbsp olive oil', '2 red peppers']), R('b', ['1 tsp salt', 'black pepper', '50ml olive oil']), R('c', ['olive oil, for frying', '1 pinch sea salt', 'salt & freshly ground black pepper'])]
  const plan = rs.map((r, i) => ({ id: 'p' + i, date: '2026-11-30', meal: 'dinner', recipeId: r.id, servings: 2 } as any))
  const { need, probably } = buildList(plan, rs, { ticked: {}, extras: [], staples: DEFAULT_STAPLES, staplesAsked: true, out: [], lastBought: {} }, '2026-11-29')
  const got = probably.map((l) => l.name).sort().join(', ')
  if (got !== 'olive oil, pepper, salt' || !need.some((l) => /red pepper/.test(l.name))) { console.log('FAILED staples on the list:', got, '| need:', need.map((l) => l.name).join(', ')); process.exit(1) } else console.log('ok staples on the list')
}
// Which planned meals were made: a log of that recipe within 6 days either side; one log makes one meal.
import { madeMeals } from '../src/lib/made'
{
  const P = (id: string, date: string, recipeId: string, leftoverOf?: string) => ({ id, date, meal: 'dinner', recipeId, servings: 1, leftoverOf } as any)
  const L = (id: string, date: string, recipeId: string) => ({ id, date, meal: 'dinner', name: '', recipeId, items: [], createdAt: 1 } as any)
  const plan = [P('mon', '2026-11-23', 'soup'), P('thu', '2026-11-26', 'soup'), P('wed', '2026-11-25', 'curry'), P('thuL', '2026-11-26', 'curry', 'wed'), P('fri', '2026-11-27', 'pasta')]
  const made = madeMeals(plan, [L('a', '2026-11-23', 'soup'), L('b', '2026-11-23', 'curry')])
  const want = ['mon', 'thuL', 'wed'].join()
  if ([...made].sort().join() !== want) { console.log('FAILED made meals', [...made].sort().join(), 'want', want); process.exit(1) } else console.log('ok made meals')
}
// A recipe's language comes from its words: English typed with the app in Polish is still English (so it gets translated),
// and none of our own recipes flip.
import { guessLang } from '../src/lib/langGuess'
import { libRecipe } from '../src/lib/library'
{
  const flips = LIBRARY.flatMap((l) => (['en', 'pl'] as const).filter((lang) => { const g = guessLang(libRecipe(l, lang)); return g?.sure && g.lang !== lang }).map((lang) => `${l.id}:${lang}`))
  const collagen = guessLang({ title: 'Collagen meal', steps: ['Mix the collagen into the yogurt and top with berries.'], ingredients: ['collagen powder', 'Greek yogurt', 'berries'].map(parseIngredient) })
  if (flips.length || collagen?.lang !== 'en') { console.log('FAILED recipe language', flips, collagen); process.exit(1) } else console.log('ok recipe language')
}
// Two phones, one shopping list: Granny's "got it" answers and ticks survive Oliwia's phone saving its older copy.
import { mergeList } from '../src/lib/listMerge'
{
  const L = (o: object) => ({ ticked: {}, extras: [], staples: ['salt'], staplesAsked: true, out: [], lastBought: {}, hidden: [], cupboardChecked: [], ...o } as any)
  const base = L({ ticked: { 'w:milk': true } })
  const granny = L({ ticked: { 'w:milk': true, 'w:eggs': true }, cupboardChecked: ['2026-11-30:olive oil'] })           // she answered and ticked
  const oliwia = L({ ticked: { 'w:milk': true }, extras: [{ id: 'e1', name: 'Bin bags', amount: '' }] })                  // she added an extra
  const m = mergeList(base, oliwia, granny)
  const ok = m.ticked['w:eggs'] && m.cupboardChecked?.includes('2026-11-30:olive oil') && m.extras.some((e) => e.name === 'Bin bags')
  const untick = mergeList(base, L({ ticked: {} }), granny) // Oliwia unticked milk: stays unticked, Granny's eggs stay
  if (!ok || untick.ticked['w:milk'] || !untick.ticked['w:eggs']) { console.log('FAILED shared list merge', m, untick); process.exit(1) } else console.log('ok shared list merge')
}
// Granny logs a meal: she can find Oliwia's Busy babe recipe, but not a second copy of one she saved herself (5 Dec).
import { withoutFriendsPicks } from '../src/lib/samples'
{
  const R = (o: object) => ({ id: Math.random().toString(), title: 'x', ingredients: [], steps: [], equipment: [], ...o } as any)
  const list = [R({ id: 'mine', libId: 'oats' }), R({ id: 'o1', libId: 'wrap', ownerId: 'oli' }), R({ id: 'c1', libId: 'wrap', ownerId: 'cousin' }),
    R({ id: 'o2', libId: 'oats', ownerId: 'oli' }), R({ id: 'o3', title: 'Collagen meal', ownerId: 'oli' })]
  const got = withoutFriendsPicks(list).map((r) => r.id).join()
  if (got !== 'mine,o1,o3') { console.log('FAILED shared recipes to log', got); process.exit(1) } else console.log('ok shared recipes to log')
}
