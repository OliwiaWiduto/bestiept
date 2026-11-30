import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import { localise, useRecipes } from '../lib/recipeLang'
import { householdLink, useFamily } from '../lib/family'
import { useUI } from '../ui-state'
import { useNavigate } from 'react-router-dom'
import { useT } from '../i18n'
import { addDays, daysBetween, fmt, today, weekStart } from '../lib/dates'
import { madeMeals } from '../lib/made'
import { plBasic } from '../lib/plNames'
import { buildList, categorise, CATEGORIES, CATEGORY_ICON, displayAmount, type ShoppingLine } from '../lib/shopping'
import { formatAmount, parseIngredient, uid } from '../lib/util'
import { Icon, Sheet, Thumb, toast } from '../components/ui'
import { translateRecipe } from '../lib/ai'
import { dictTranslate } from '../lib/groceryDict'
import type { ShoppingExtra } from '../types'
import { MEALS } from '../types'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
// "7 onion" → "7 onions"; Polish counts would need the right plural, so "7 × cebula" reads cleanly instead.

/** A small chip that flies from the ticked row into the basket button. */
function flyToBasket(from: HTMLElement, label: string) {
  const basket = document.getElementById('basket-btn')
  if (!basket || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const a = from.getBoundingClientRect()
  const b = basket.getBoundingClientRect()
  const chip = document.createElement('div')
  chip.className = 'fly-chip'
  chip.textContent = label
  chip.style.left = `${a.left + 12}px`
  chip.style.top = `${a.top + a.height / 2 - 16}px`
  document.body.appendChild(chip)
  const dx = b.left + b.width / 2 - (a.left + 12) - 20
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  chip.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.6}px, ${dy * 0.35 - 60}px) scale(.8)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(.2)`, opacity: 0.2 },
  ], { duration: 650, easing: 'cubic-bezier(.5,0,.6,1)' }).onfinish = () => {
    chip.remove()
    basket.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' })
  }
}

type Tab = 'all' | 'added' | string // a date for a day's tab
type Item = { key: string; name: string; amount: string; category: ShoppingLine['category']; caption?: string; extra?: boolean }
type Entry = { id: string; name: string; amount: string; caption?: string; key: string; date?: string } // something in the basket

export default function Shopping() {
  const t = useT()
  const nav = useNavigate()
  const { plan, shopping, setShopping } = useStore()
  const recipes = useRecipes()
  // The recipes as saved and in both languages: a household list's ticks match whichever language each of us reads it in.
  const rawRecipes = useStore((s) => s.recipes)
  const keyFrom = useMemo(() => ({ raw: rawRecipes, alts: (['en', 'pl'] as const).map((l) => rawRecipes.map((r) => localise(r, l))) }), [rawRecipes])
  // The list is for what's coming up: today and the 7 days after, whatever day of the week it is
  // (on a Sunday night that's next week). Meals she's already made (logged or cooked) are left off.
  // Only her own plan and her shared household's (already in her plan); friends' meals never (Oliwia, 30 Nov).
  const now = today()
  const planWeek = weekStart(now) // ticks are saved under the week, which reminders read
  const until = addDays(now, 7)
  const logs = useStore((s) => s.logs)
  const made = useMemo(() => madeMeals(plan, logs), [plan, logs])
  const comingUp = useMemo(() => plan.filter((p) => p.date >= now && p.date <= until && !made.has(p.id)), [plan, made, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const cooking = comingUp.filter((p) => !p.leftoverOf && recipes.some((r) => r.id === p.recipeId))
  const days = [...new Set(cooking.map((p) => p.date))].sort()
  const [tab, setTab] = useState<Tab>('all')
  const exName = (e: ShoppingExtra) => e.tr?.[t.lang] ?? e.name
  useTranslatedExtras(shopping.extras, t.lang, setShopping)
  const showAdded = shopping.extras.length > 0
  // On a shared household list, say who added each of her own items.
  const me = useFamily((f) => f.uid)
  const partner = householdLink(useFamily((f) => f.links))
  const whoAdded = (e: ShoppingExtra) => {
    if (!partner || !e.by) return undefined
    if (e.by === me) return undefined // never "Added by you" (Oliwia, 30 Nov)
    const p = useFamily.getState().links.find((l) => l.person.id === e.by)?.person
    return p ? t('addedBy', { name: p.name }) : undefined
  }
  const current: Tab = tab === 'added' && !showAdded ? 'all' : tab !== 'all' && tab !== 'added' && !days.includes(tab) ? 'all' : tab
  const isDay = current !== 'all' && current !== 'added'

  // The whole list, and each day's part of it (amounts for that day's meals only).
  const { need, probably: guessed } = useMemo(() => buildList(comingUp, recipes, shopping, now, keyFrom), [comingUp, recipes, shopping, keyFrom, now])
  const byDay = useMemo(() => new Map(days.map((d) => [d, buildList(comingUp.filter((p) => p.date === d), recipes, shopping, now, keyFrom)])), [days.join(), comingUp, recipes, shopping, keyFrom, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const base = (k: string) => k.split('|')[0]
  const partOf = (l: ShoppingLine, d: string) => byDay.get(d)?.need.find((x) => base(x.key) === base(l.key) && x.unit === l.unit)
  // Something she's out of becomes one of her own items, so don't also show it as "probably got it".
  const ownNames = new Set(shopping.extras.flatMap((e) => [e.name, ...Object.values(e.tr ?? {})].map((n) => (n ?? '').trim().toLowerCase())))
  const notOwn = (l: ShoppingLine) => !ownNames.has(cap(plBasic(l.name)).toLowerCase()) && !ownNames.has(l.name.trim().toLowerCase())
  const probably = guessed.filter(notOwn) // only asked on the All tab (Oliwia, 30 Nov)

  // Ticks: a whole line (week:key), or one day's part of it (week:key@date) when ticked in a day's tab.
  // A tick from last week still counts for 6 days after she bought it, so Sunday's shop is still ticked on Monday.
  const prevWeek = addDays(planWeek, -7)
  const tk = (key: string) => (key.startsWith('extra:') ? key : `${planWeek}:${key}`)
  const tkPrev = (key: string) => `${prevWeek}:${key}`
  const tkDay = (key: string, d: string) => `${planWeek}:${key}@${d}`
  const altsOf = useMemo(() => new Map([...need, ...guessed].map((l) => [l.key, l.alts ?? []])), [need, guessed])
  const boughtLately = (key: string) => { const d = shopping.lastBought[key]; return !!d && daysBetween(d, now) <= 6 }
  const isTicked = (key: string): boolean => shopping.ticked[tk(key)]
    ?? (key.startsWith('extra:') ? Object.entries(shopping.ticked).some(([k, v]) => v && k.endsWith(':' + key))
      : (altsOf.get(key) ?? []).some((a) => shopping.ticked[tk(a)]) || ([key, ...(altsOf.get(key) ?? [])].some((k) => shopping.ticked[tkPrev(k)]) && boughtLately(key)))
  // Taken off the list (cleared from the basket), saved with the day and lasting a week; a day's part has @date.
  const recentMark = (m: string) => m.slice(0, 10) >= addDays(now, -6) && m[10] === ':'
  const hidden = new Set((shopping.hidden ?? []).filter(recentMark).map((h) => h.slice(11)))
  const partTicked = (key: string, d: string) => !!shopping.ticked[tkDay(key, d)]
  const partGone = (key: string, d: string) => hidden.has(`${key}@${d}`)
  const partsOf = (l: ShoppingLine) => days.flatMap((d) => { const p = partOf(l, d); return p ? [{ d, line: p }] : [] })

  // A shopping trip: the first tick in 3 hours. Kept so reminders come when she usually shops.
  const noteTrip = () => {
    const p = useStore.getState().profile
    const times = p?.shopTimes ?? []
    if (p && !(times.length && Date.now() - times[times.length - 1] < 3 * 3600_000)) useStore.getState().updateProfile({ ...p, shopTimes: [...times, Date.now()].slice(-12) }, false)
  }
  const undoable = (label: string, before: typeof shopping) => toast(t('inBasketToast', { name: label }), { label: t('undo'), run: () => setShopping({ ticked: before.ticked, lastBought: before.lastBought, out: before.out }) })
  // Tick or untick a whole line (the All tab, or her own items).
  const toggleWhole = (key: string, label: string, parts: string[] = []) => {
    const before = shopping
    const on = !isTicked(key)
    if (on) noteTrip()
    const ticked = { ...shopping.ticked, [tk(key)]: on }
    for (const a of altsOf.get(key) ?? []) delete ticked[tk(a)]
    for (const d of parts) delete ticked[tkDay(key, d)]
    if (!on) for (const k of [key, ...(altsOf.get(key) ?? [])]) delete ticked[tkPrev(k)]
    setShopping({ ticked, lastBought: on ? { ...shopping.lastBought, [base(key)]: now } : shopping.lastBought, out: on ? shopping.out.filter((k) => k !== key) : shopping.out })
    if (on) undoable(label, before)
  }
  // Tick or untick one day's part: Monday's 3 peppers, while Thursday's 2 stay on the list (Oliwia, 30 Nov).
  const toggleDay = (whole: ShoppingLine, d: string, label: string) => {
    const before = shopping
    const parts = partsOf(whole).map((p) => p.d)
    const ticked = { ...shopping.ticked }
    if (isTicked(whole.key)) { // it was all bought: now everything but this day's part
      ticked[tk(whole.key)] = false
      for (const o of parts) if (o !== d && !partGone(whole.key, o)) ticked[tkDay(whole.key, o)] = true
      setShopping({ ticked })
      return
    }
    const on = !partTicked(whole.key, d)
    if (on) { noteTrip(); ticked[tkDay(whole.key, d)] = true } else delete ticked[tkDay(whole.key, d)]
    setShopping({ ticked, lastBought: on ? { ...shopping.lastBought, [base(whole.key)]: now } : shopping.lastBought })
    if (on) undoable(label, before)
  }

  // What's on the list for the tab she's on, and what's in the basket.
  const label = (l: { name: string }) => cap(plBasic(l.name))
  const sum = (ls: ShoppingLine[]) => (ls.every((x) => x.amount !== null) ? ls.reduce((a, x) => a + (x.amount ?? 0), 0) : null)
  const open: Item[] = []
  const basket: Entry[] = []
  for (const l of need) {
    if (hidden.has(l.key)) continue
    const parts = partsOf(l)
    if (isTicked(l.key)) { basket.push({ id: l.key, key: l.key, name: label(l), amount: displayAmount(l, t.lang) }); continue }
    for (const p of parts) if (partTicked(l.key, p.d)) basket.push({ id: `${l.key}@${p.d}`, key: l.key, date: p.d, name: label(l), amount: displayAmount(p.line, t.lang), caption: dayShort(p.d) })
    const left = parts.filter((p) => !partTicked(l.key, p.d) && !partGone(l.key, p.d))
    if (parts.length && !left.length) continue
    if (isDay) {
      const mine = left.find((p) => p.d === current)
      if (mine) open.push({ key: l.key, name: label(l), amount: displayAmount(mine.line, t.lang), category: l.category })
      continue
    }
    const partly = parts.length > 0 && left.length < parts.length
    const rest = partly ? sum(left.map((p) => p.line)) : l.amount
    open.push({ key: l.key, name: label(l), amount: displayAmount({ amount: rest, unit: l.unit }, t.lang), category: l.category,
      caption: partly && rest !== null && l.amount !== null && l.amount > rest ? t('gotAlready', { n: displayAmount({ amount: l.amount - rest, unit: l.unit }, t.lang) }) : undefined })
  }
  const extras: Item[] = shopping.extras.map((e) => ({ key: `extra:${e.id}`, name: exName(e), amount: e.amount, category: categorise(e.tr?.en ?? e.name), extra: true, caption: whoAdded(e) }))
  for (const e of extras) if (isTicked(e.key)) basket.push({ id: e.key, key: e.key, name: cap(e.name), amount: e.amount })
  const openExtras = extras.filter((e) => !isTicked(e.key))
  const basketCount = basket.length
  const setBasketCount = useUI((u) => u.setBasketCount)
  useEffect(() => { setBasketCount(basketCount) }, [basketCount, setBasketCount])
  const basketOpen = useUI((u) => u.basketOpen)
  const setBasketOpen = useUI((u) => u.setBasketOpen)

  // Take everything in the basket off the list (planned lines and day parts hidden for a week, her own items deleted), with Undo.
  const clearBought = () => {
    const before = { hidden: shopping.hidden ?? [], extras: shopping.extras, ticked: shopping.ticked }
    const ticked = { ...shopping.ticked }
    const nextHidden = new Set((shopping.hidden ?? []).filter(recentMark))
    for (const b of basket) {
      if (b.date) { delete ticked[tkDay(b.key, b.date)]; nextHidden.add(`${now}:${b.key}@${b.date}`) }
      else { delete ticked[tk(b.key)]; delete ticked[tkPrev(b.key)]; if (!b.key.startsWith('extra:')) nextHidden.add(`${now}:${b.key}`) }
    }
    setShopping({ ticked, hidden: [...nextHidden], extras: shopping.extras.filter((e) => !basket.some((b) => b.key === `extra:${e.id}`)) })
    setBasketOpen(false)
    toast(t('clearedN', { n: basket.length }), { label: t('undo'), run: () => setShopping(before) })
  }

  // Add her own item from the box ("2 milk", "kitchen roll").
  const [draft, setDraft] = useState('')
  const addOwn = () => {
    const l = draft.trim()
    if (!l) return
    const ing = parseIngredient(l)
    const amount = ing.amount === null ? '' : [formatAmount(ing.amount), ing.unit].filter(Boolean).join(['g', 'kg', 'ml', 'l'].includes(ing.unit) ? '' : ' ')
    setShopping({ extras: [{ id: uid(), name: ing.name || l, amount, by: me ?? undefined }, ...shopping.extras] })
    setDraft('')
  }
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const saveEdit = () => {
    if (!editing) return
    const ing = parseIngredient(editing.text.trim())
    const amount = ing.amount === null ? '' : [formatAmount(ing.amount), ing.unit].filter(Boolean).join(['g', 'kg', 'ml', 'l'].includes(ing.unit) ? '' : ' ')
    if (editing.text.trim()) setShopping({ extras: shopping.extras.map((e) => (e.id === editing.id ? { ...e, tr: undefined, name: ing.name || editing.text.trim(), amount } : e)) })
    setEditing(null)
  }
  const removeOwn = (id: string) => {
    const before = shopping.extras
    setShopping({ extras: shopping.extras.filter((e) => e.id !== id) })
    toast(t('removed'), { label: t('undo'), run: () => setShopping({ extras: before }) })
  }

  // "Do you already have these?": everything we think she has, as badges. Tap the ones she's out of, then confirm.
  // Until she's answered for these items this week it sits at the top; after that at the bottom.
  const [outNow, setOutNow] = useState<Set<string>>(new Set())
  const askedKeys = new Set((shopping.cupboardChecked ?? []).filter(recentMark).map((a) => a.slice(11)))
  const unasked = probably.filter((l) => !askedKeys.has(l.key))
  const confirmHave = () => {
    const out = probably.filter((l) => outNow.has(l.key))
    const add = out.map((l) => ({ id: uid(), name: label(l), amount: '', by: me ?? undefined }))
    setShopping({ extras: [...add, ...shopping.extras], cupboardChecked: [...(shopping.cupboardChecked ?? []).filter(recentMark), ...probably.map((l) => `${now}:${l.key}`)] })
    setOutNow(new Set())
    if (out.length) toast(t('addedN', { n: out.length }))
  }
  const haveCard = probably.length > 0 && (
    <section className="have-card stack" aria-label={t('haveTitle')}>
      <h2 className="heading" style={{ fontSize: 17, lineHeight: '22px' }}>{t('haveTitle')}</h2>
      <span className="small muted" style={{ marginTop: -4 }}>{t('haveHint')}</span>
      <div className="have-chips">
        {probably.map((l) => {
          const on = outNow.has(l.key)
          return (
            <button key={l.key} className="have-chip" aria-pressed={on} onClick={() => { const n = new Set(outNow); if (on) n.delete(l.key); else n.add(l.key); setOutNow(n) }}>
              {on && <Icon name="plus" size={12} sw={2.6} />}{label(l)}
            </button>
          )
        })}
      </div>
      {(unasked.length > 0 || outNow.size > 0) && (
        <button className={`btn block ${outNow.size ? 'primary' : 'have-yes'}`} onClick={confirmHave}>{outNow.size ? t('haveAddN', { n: outNow.size }) : t('haveYes')}</button>
      )}
    </section>
  )

  const row = (i: Item, onTick: (el: HTMLElement) => void) => (
    <button key={i.key} className="shop-row" onClick={(e) => { flyToBasket(e.currentTarget, i.name); onTick(e.currentTarget) }}>
      <span className="check" />
      <span className="grow stack" style={{ gap: 2 }}>
        <span style={{ fontSize: 15, lineHeight: '20px', fontWeight: 600 }}>{cap(i.name)}</span>
        {i.caption && <span className="caption">{i.caption}</span>}
      </span>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--green)', whiteSpace: 'nowrap' }}>{i.amount}</span>
    </button>
  )
  const tickItem = (i: Item) => {
    if (i.extra) return toggleWhole(i.key, cap(i.name))
    const whole = need.find((l) => l.key === i.key)!
    if (isDay) toggleDay(whole, current, cap(i.name))
    else toggleWhole(i.key, cap(i.name), partsOf(whole).map((p) => p.d))
  }
  const section = (title: string, icon: string | undefined, lines: Item[]) => (
    <section key={title} className="stack">
      <div className="row" style={{ gap: 8 }}>
        {icon && <img src={icon} alt="" width={32} height={32} style={{ width: 32, height: 32, margin: '-2px 0 -2px -2px' }} />}
        <h2 className="heading" style={{ fontSize: 18, lineHeight: '24px' }}>{title}</h2>
      </div>
      <div className="card" style={{ padding: '0 16px' }}>{lines.map((l) => row(l, () => tickItem(l)))}</div>
    </section>
  )
  const addBox = (
    <form className="add-own" onSubmit={(e) => { e.preventDefault(); addOwn() }}>
      <Icon name="plus" size={20} />
      <label className="sr-only" htmlFor="add-own">{t('addOwnPh')}</label>
      <input id="add-own" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('addOwnPh')} enterKeyHint="done" autoComplete="off" />
    </form>
  )
  function dayShort(d: string) { return d === now ? t('today') : cap(fmt(d, t.lang, { weekday: 'short' }).replace('.', '')) }
  const dayLong = (d: string) => (d === now ? t('today') : cap(fmt(d, t.lang, { weekday: 'long' })))
  const dayMeals = isDay ? cooking.filter((p) => p.date === current).sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal)) : []
  const nothingPlanned = cooking.length === 0
  const allDone = !isDay && current === 'all' && open.length === 0 && openExtras.length === 0 && basketCount > 0

  return (
    <main className="screen">
      <div className="stack" style={{ gap: 2, paddingTop: 8 }}>
        <button className="text-back" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/plan'))}><Icon name="back" size={16} />{t('back')}</button>
        {current === 'all' && !nothingPlanned && <span className="small muted">{t('listCoversShort', { to: fmt(until, t.lang, { weekday: 'short', day: 'numeric', month: 'short' }) })}</span>}
        {isDay && <span className="small muted">{cap(fmt(current, t.lang, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>}
        <h1 className="display">{t('shopping')}</h1>
      </div>

      {(days.length > 0 || showAdded) && (
        <div className="shop-tabs" role="tablist" aria-label={t('shopping')}>
          {(['all', ...(showAdded ? ['added'] : []), ...days] as Tab[]).map((x) => (
            <button key={x} role="tab" aria-selected={current === x} className="shop-tab" onClick={() => { setTab(x); setOutNow(new Set()); window.scrollTo(0, 0) }}>
              {x === 'all' ? t('tabAll') : x === 'added' ? t('tabAdded') : dayShort(x)}
            </button>
          ))}
        </div>
      )}

      {nothingPlanned && current === 'all' && (
        <div className="stack" style={{ gap: 8 }}>
          <span className="small muted">{t('listHintNoPlan')}</span>
          <button className="btn secondary small" style={{ alignSelf: 'flex-start' }} onClick={() => nav('/plan')}>{t('planMeals')}</button>
        </div>
      )}

      {isDay && dayMeals.length > 0 && (
        <section className="stack" style={{ gap: 8 }}>
          <h2 className="heading" style={{ fontSize: 18, lineHeight: '24px' }}>{(current === now ? t('dayMealsToday') : t('dayMeals', { day: dayLong(current) }))}</h2>
          <div className="day-meals">
            {dayMeals.map((p) => {
              const r = recipes.find((x) => x.id === p.recipeId)!
              return (
                <button key={p.id} className="day-meal" onClick={() => nav(`/recipes/${r.id}`)}>
                  <Thumb photo={r.photo} size={48} cat={r.category} name={r.title} />
                  <span className="stack" style={{ gap: 2, minWidth: 0, textAlign: 'left' }}>
                    <span className="day-meal-title">{r.title}</span>
                    <span className="caption">{t(p.meal)}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {(current === 'all' || current === 'added') && addBox}
      {current === 'all' && unasked.length > 0 && haveCard}

      {current === 'added' ? (
        openExtras.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t('addedEmpty')}</p> : (
          <div className="card" style={{ padding: '0 16px' }}>
            {shopping.extras.filter((e) => !isTicked(`extra:${e.id}`)).map((e) => (
              editing?.id === e.id ? (
                <form key={e.id} className="shop-row" onSubmit={(ev) => { ev.preventDefault(); saveEdit() }}>
                  <label className="sr-only" htmlFor={`edit-${e.id}`}>{t('editItem')}</label>
                  <input id={`edit-${e.id}`} className="input grow" autoFocus value={editing.text} onChange={(ev) => setEditing({ id: e.id, text: ev.target.value })} onBlur={saveEdit} />
                </form>
              ) : (
                <div key={e.id} className="shop-row">
                  <button className="check" aria-label={t('tickItem', { name: exName(e) })} onClick={(ev) => { flyToBasket(ev.currentTarget, exName(e)); toggleWhole(`extra:${e.id}`, cap(exName(e))) }} />
                  <button className="grow own-name" onClick={() => setEditing({ id: e.id, text: [e.amount, e.name].filter(Boolean).join(' ') })} aria-label={t('editItemN', { name: exName(e) })}>
                    <span className="stack" style={{ gap: 2 }}>
                      <span style={{ fontSize: 15, lineHeight: '20px', fontWeight: 600 }}>{cap(exName(e))}</span>
                      {whoAdded(e) && <span className="caption">{whoAdded(e)}</span>}
                    </span>
                    {e.amount && <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--green)' }}>{e.amount}</span>}
                  </button>
                  <button className="icon-btn" aria-label={t('deleteItemN', { name: exName(e) })} onClick={() => removeOwn(e.id)}><Icon name="trash" size={18} /></button>
                </div>
              )
            ))}
          </div>
        )
      ) : (
        <>
          {allDone && (
            <div className="empty"><img src="/icons/cat-fruitveg.png" alt="" /><p style={{ margin: 0 }}>{t('allDone')}</p>
              <button className="btn primary" onClick={clearBought}>{t('clearPurchased')}</button></div>
          )}
          {isDay && open.length === 0 && <div className="empty"><img src="/icons/cat-fruitveg.png" alt="" /><p style={{ margin: 0 }}>{t('daySorted', { day: dayLong(current) })}</p></div>}
          {CATEGORIES.map((c) => {
            const lines = open.filter((l) => l.category === c)
            return lines.length ? section(t(`cat_${c}` as const), CATEGORY_ICON[c], lines) : null
          })}
          {current === 'all' && openExtras.length > 0 && section(t('tabAdded'), '/icons/cat-extras.png', openExtras)}
          {nothingPlanned && openExtras.length === 0 && basketCount === 0 && probably.length === 0 && (
            <div className="empty"><img src="/icons/cat-extras.png" alt="" /><p style={{ margin: 0 }}>{t('emptyList')}</p></div>
          )}
        </>
      )}

      {current === 'all' && unasked.length === 0 && haveCard}

      <Sheet open={basketOpen} onClose={() => setBasketOpen(false)} title={t('basketTitle')}>
        {basket.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t('basketEmpty')}</p> : (
          <>
            <span className="small muted">{t('basketHint')}</span>
            <div className="card" style={{ padding: '0 16px' }}>
              {basket.map((b) => (
                <button key={b.id} className="shop-row" onClick={() => {
                  if (b.date) { const ticked = { ...shopping.ticked }; delete ticked[tkDay(b.key, b.date)]; setShopping({ ticked }) }
                  else toggleWhole(b.key, b.name)
                }}>
                  <span className="check on"><Icon name="check" size={16} sw={2.5} /></span>
                  <span className="grow stack" style={{ gap: 2 }}>
                    <span style={{ fontSize: 15, lineHeight: '20px', fontWeight: 600 }}>{b.name}</span>
                    {b.caption && <span className="caption">{b.caption}</span>}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>{b.amount}</span>
                </button>
              ))}
            </div>
            <button className="btn primary block" onClick={clearBought}>{t('clearPurchased')}</button>
          </>
        )}
      </Sheet>
    </main>
  )
}

// Names already sent for translation in this session (so a failure doesn't retry on every render).
const asked = new Set<string>()
/** Fill in the reader's language for things typed onto the list, a batch at a time. */
function useTranslatedExtras(extras: ShoppingExtra[], lang: 'en' | 'pl', setShopping: (p: { extras: ShoppingExtra[] }) => void) {
  const missing = extras.filter((e) => !e.tr?.[lang] && !asked.has(`${lang}:${e.id}`))
  const key = missing.map((e) => e.id).join()
  useEffect(() => {
    if (!missing.length) return
    for (const e of missing) asked.add(`${lang}:${e.id}`)
    // Everyday things come from our dictionary; only the rest go to the AI (which uses a daily credit).
    // Anything with Polish letters is already Polish; plain letters with no Polish word we know, already English.
    const polishLetters = /[ąćęłńóśźż]/i
    const sameLang = (n: string) => (lang === 'pl' ? polishLetters.test(n) : !polishLetters.test(n))
    const known = new Map(missing.flatMap((e) => { const d = dictTranslate(e.name, lang) ?? (sameLang(e.name) ? e.name : undefined); return d ? [[e.id, d] as const] : [] }))
    const unknown = missing.filter((e) => !known.has(e.id))
    if (known.size) {
      const now = useStore.getState().shopping.extras
      setShopping({ extras: now.map((e) => (known.has(e.id) ? { ...e, tr: { ...e.tr, [lang]: known.get(e.id)! } } : e)) })
    }
    if (!unknown.length) return
    translateRecipe({ title: 'Shopping list', ingredients: unknown.map((e) => e.name), steps: [], equipment: [] }, lang).then(({ data }) => {
      const out = data?.translation?.ingredients
      if (!out || out.length !== unknown.length) return
      const byId = new Map(unknown.map((e, i) => [e.id, out[i].trim()]))
      const now = useStore.getState().shopping.extras
      setShopping({ extras: now.map((e) => (byId.get(e.id) ? { ...e, tr: { ...e.tr, [lang]: lang === 'pl' ? plBasic(byId.get(e.id)!.toLowerCase()) : byId.get(e.id)! } } : e)) })
    })
  }, [key, lang]) // eslint-disable-line react-hooks/exhaustive-deps
}
