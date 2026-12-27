import { vibrate } from '../lib/native'
import { Fragment, useEffect, useRef, useState } from 'react'
import { cookingFor, setCookingFor } from '../lib/sync'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../store'
import { useRecipes, withoutFriendsPicks } from '../lib/recipeLang'
import { useUI } from '../ui-state'
import { useT } from '../i18n'
import type { Meal, Recipe } from '../types'
import { MEALS } from '../types'
import { rankRecipes } from '../lib/pick'
import { addDays, fmt, today, weekDays, weekStart } from '../lib/dates'
import { Avatar, CoachTip, Icon, Sheet, Stepper, Thumb, toast } from '../components/ui'
import { householdLink, useFamily } from '../lib/family'
import AddToPlanSheet from '../components/AddToPlanSheet'
import { isLow, MAIN } from '../lib/nudges'
import { BUSY, PICKS, ownCopy, type LibRecipe } from '../lib/library'
import { localise } from '../lib/recipeLang'

export default function Plan() {
  const t = useT()
  const nav = useNavigate()
  const { plan, removePlan, updatePlan, profile, targets } = useStore()
  const people = useStore(cookingFor)
  const [peopleOpen, setPeopleOpen] = useState(false)
  const recipes = useRecipes()
  const { planWeek, setPlanWeek } = useUI()
  // Planning together: each meal shows the picture of whoever added it.
  const partner = householdLink(useFamily((s) => s.links))
  const whoAdded = (ownerId?: string) => {
    if (!partner) return null
    const p = ownerId ? useFamily.getState().links.find((l) => l.person.id === ownerId)?.person : null
    return p ? { name: p.name, avatar: p.avatar } : { name: profile?.name ?? '', avatar: profile?.avatar }
  }
  const [pickFor, setPickFor] = useState<{ date: string; meal: Meal } | null>(null)
  const [planMeal, setPlanMeal] = useState<Meal | undefined>()
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [planDate, setPlanDate] = useState<string | undefined>()
  // Start at today; earlier days only show once you tap them in the calendar.
  const [from, setFrom] = useState(today())
  const jump = (d: string) => {
    if (d < from) setFrom(d)
    requestAnimationFrame(() => document.getElementById(`day-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  // Just planned something from a recipe: open on that day's week and scroll to it.
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const d = params.get('day')
    if (!d) return
    setPlanWeek(weekStart(d))
    jump(d)
    setTimeout(() => document.getElementById(`day-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250)
    setParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const thisWeek = weekStart(today())
  const days = weekDays(planWeek)
  const inWeek = plan.filter((p) => days.includes(p.date))
  let tipPlaced = false
  const range = `${fmt(days[0], t.lang, { day: 'numeric' })} – ${fmt(days[6], t.lang, { day: 'numeric', month: 'long' })}`
  // Week check (Healthy choices): main meals still to come this week, by protein per serving.
  const ahead = inWeek.filter((p) => p.date >= today() && MAIN.includes(p.meal) && !p.leftoverOf)
    .map((p) => ({ meal: p.meal, r: recipes.find((x) => x.id === p.recipeId) })).filter((x) => x.r)
  const lowMeal = targets ? MAIN.find((m) => ahead.filter((x) => x.meal === m && isLow(x.r!.nutrition.protein, targets)).length >= 2) : undefined
  const weekCheck = !targets ? null
    : lowMeal ? t('hcPlanLow', { meal: t(lowMeal).toLowerCase() })
    : ahead.length >= 5 && !ahead.some((x) => isLow(x.r!.nutrition.protein, targets)) ? t('hcPlanGood') : null

  // Drag a planned meal to another day: press and hold it (touch) or drag it (mouse); drop it on a day, or on the bin
  // that replaces the + in the nav. Moving first means you're scrolling. The meal keeps its slot (lunch stays lunch).
  type Drag = { id: string; x: number; y: number; ox: number; oy: number; w: number; overDay: string | null; overBin: boolean }
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  dragRef.current = drag
  const hold = useRef<{ timer: number; x: number; y: number; id: string; el: HTMLElement } | null>(null)
  const dragged = useRef(false)
  const setPlanDrag = (v: null | { overBin: boolean }) => useUI.setState({ planDrag: v })
  const hit = (x: number, y: number) => {
    const bin = document.getElementById('plan-bin')?.getBoundingClientRect()
    const overBin = !!bin && Math.hypot(x - (bin.left + bin.width / 2), y - (bin.top + bin.height / 2)) < 64
    const sec = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('[data-day]') as HTMLElement | null
    const day = sec?.dataset.day ?? null
    return { overBin, overDay: overBin || !day || day < today() ? null : day }
  }
  const begin = (id: string, el: HTMLElement, x: number, y: number) => {
    const r = el.getBoundingClientRect()
    dragged.current = true
    vibrate('tap', 10)
    setDrag({ id, x, y, ox: x - r.left, oy: y - r.top, w: r.width, ...hit(x, y) })
    setPlanDrag({ overBin: false })
  }
  const moveTo = (x: number, y: number) => {
    const d = dragRef.current
    if (!d) return
    const h = hit(x, y)
    if (h.overBin !== d.overBin) setPlanDrag({ overBin: h.overBin })
    setDrag({ ...d, x, y, ...h })
    // Near the top or bottom of the screen: scroll so she can reach other days.
    if (y < 90) window.scrollBy(0, -14)
    else if (y > window.innerHeight - 150 && !h.overBin) window.scrollBy(0, 14)
  }
  const drop = () => {
    if (hold.current) { clearTimeout(hold.current.timer); hold.current = null }
    const d = dragRef.current
    setDrag(null); setPlanDrag(null)
    if (!d) return
    const item = plan.find((p) => p.id === d.id)
    if (!item) return
    if (d.overBin) {
      const gone = plan.filter((p) => p.id === item.id || p.leftoverOf === item.id)
      removePlan(item.id)
      toast(t('removedFromPlan'), { label: t('undo'), run: () => useStore.setState((st) => ({ plan: [...st.plan, ...gone] })) })
    } else if (d.overDay && d.overDay !== item.date) {
      const from = item.date
      updatePlan(item.id, { date: d.overDay })
      toast(t('movedTo', { day: fmt(d.overDay, t.lang, { weekday: 'long' }) }), { label: t('undo'), run: () => updatePlan(item.id, { date: from }) })
    }
  }
  const rowHandlers = (id: string) => ({
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      const el = e.currentTarget, x = e.touches[0].clientX, y = e.touches[0].clientY
      dragged.current = false
      hold.current = { id, el, x, y, timer: window.setTimeout(() => { hold.current = null; begin(id, el, x, y) }, 300) }
    },
    onTouchMove: (e: React.TouchEvent) => {
      const x = e.touches[0].clientX, y = e.touches[0].clientY
      if (hold.current && Math.hypot(x - hold.current.x, y - hold.current.y) > 8) { clearTimeout(hold.current.timer); hold.current = null }
      if (dragRef.current) moveTo(x, y)
    },
    onTouchEnd: drop, onTouchCancel: drop,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      dragged.current = false
      hold.current = { id, el: e.currentTarget, x: e.clientX, y: e.clientY, timer: 0 }
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })
  // Mouse: dragging starts once it moves a little; touch: stop the page scrolling while a meal is picked up.
  // Listeners are added once and call the latest handlers through a ref.
  const live = useRef({ begin, moveTo, drop })
  live.current = { begin, moveTo, drop }
  useEffect(() => {
    const mm = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const h = hold.current
      if (h && !dragRef.current && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 6) { hold.current = null; live.current.begin(h.id, h.el, e.clientX, e.clientY) }
      if (dragRef.current) live.current.moveTo(e.clientX, e.clientY)
    }
    const mu = (e: PointerEvent) => { if (e.pointerType === 'mouse') { if (dragRef.current) live.current.drop(); hold.current = null } }
    const stop = (e: TouchEvent) => { if (dragRef.current) e.preventDefault() }
    window.addEventListener('pointermove', mm); window.addEventListener('pointerup', mu)
    window.addEventListener('touchmove', stop, { passive: false })
    return () => { window.removeEventListener('pointermove', mm); window.removeEventListener('pointerup', mu); window.removeEventListener('touchmove', stop); useUI.setState({ planDrag: null }) }
  }, [])
  const draggingItem = drag ? plan.find((p) => p.id === drag.id) : undefined
  const draggingRecipe = draggingItem ? recipes.find((x) => x.id === draggingItem.recipeId) : undefined

  return (
    <main className="screen wide">
      <div className="between" style={{ paddingTop: 8, alignItems: 'flex-end' }}>
        <div className="stack" style={{ gap: 2 }}>
          <span className="eyebrow">{range}</span>
          <h1 className="display">{planWeek === thisWeek ? t('thisWeek') : t('nextWeek')}</h1>
        </div>
        <div className="row" style={{ gap: 8, marginBottom: 6 }}>
        <button className="icon-btn" aria-label={planWeek === thisWeek ? t('nextWeek') : t('thisWeek')}
          onClick={() => setPlanWeek(planWeek === thisWeek ? addDays(thisWeek, 7) : thisWeek)}>
          <Icon name={planWeek === thisWeek ? 'forward' : 'back'} />
        </button>
        </div>
      </div>
      <Sheet open={peopleOpen} onClose={() => setPeopleOpen(false)} title={t('householdQ')}>
        <p className="muted" style={{ margin: 0 }}>{t('householdHint')}</p>
        <div className="between"><span className="label">{t('people')}</span>
          <Stepper value={people} onChange={(n) => setCookingFor(n)} min={1} label={t('people')} /></div>
        <button className="btn primary block" onClick={() => setPeopleOpen(false)}>{t('done')}</button>
      </Sheet>


      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
        {days.map((d) => {
          const isToday = d === today()
          const has = inWeek.some((p) => p.date === d)
          return (
            <a key={d} href={`#day-${d}`} onClick={(e) => { e.preventDefault(); jump(d) }} aria-label={fmt(d, t.lang, { weekday: 'long', day: 'numeric' })}
              style={{ height: 64, borderRadius: 999, background: isToday ? 'var(--green)' : 'var(--surface-raised)', color: isToday ? 'var(--on-green)' : 'var(--ink)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, textDecoration: 'none' }}>
              <span style={{ fontSize: 12, fontWeight: 500, color: isToday ? 'var(--on-green)' : 'var(--ink-muted)' }}>{fmt(d, t.lang, { weekday: 'narrow' })}</span>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 700 }}>{fmt(d, t.lang, { day: 'numeric' })}</span>
              <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 999, background: has ? (isToday ? 'var(--lime)' : 'var(--olive)') : 'transparent' }} />
            </a>
          )
        })}
      </div>

      <button className="people-row" onClick={() => setPeopleOpen(true)}>
        <Icon name="heart" size={20} />
        <span className="grow">{t('cookingForLong', { n: people })}</span>
        <span className="small" style={{ color: 'var(--cherry)', fontWeight: 600 }}>{t('change')}</span>
      </button>
      {weekCheck && (
        <div className="row small" style={{ gap: 10, alignItems: 'flex-start', background: lowMeal ? 'var(--cherry-soft)' : 'var(--surface-raised)', borderRadius: 18, padding: '12px 14px', lineHeight: '18px' }}>
          <span style={{ color: lowMeal ? 'var(--cherry)' : 'var(--olive)', flex: 'none' }}><Icon name="sparkle" size={18} /></span><span>{weekCheck}</span>
        </div>
      )}
      {drag && draggingRecipe && (
        <div className="meal-row plan-ghost" aria-hidden="true" style={{ position: 'fixed', left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w, zIndex: 80, pointerEvents: 'none', transformOrigin: `${drag.ox}px ${drag.oy}px`, ...(drag.overBin ? { transform: 'scale(.45) rotate(-6deg)', opacity: 0.75 } : {}), transition: 'transform 150ms ease, opacity 150ms ease' }}>
          <Thumb photo={draggingRecipe.photo} cat={draggingRecipe.category} name={draggingRecipe.title} />
          <span className="grow stack" style={{ gap: 2, minWidth: 0 }}>
            <span className="caption">{t(draggingItem!.meal)}</span>
            <span style={{ fontSize: 15, lineHeight: '20px', fontWeight: 600 }}>{draggingRecipe.title}</span>
          </span>
        </div>
      )}
      {inWeek.length === 0 && <div className="empty"><img src="/icons/cat-cupboard.png" alt="" /><p style={{ margin: 0 }}>{t('planEmpty')}</p></div>}

      {/* Phones: days one under another. Computers: days side by side, so the week fits on screen. */}
      <div className="plan-days">
      {days.map((d) => {
        const items = inWeek.filter((p) => p.date === d).sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal))
        const past = d < today()
        if (d < from) return null
        if (past && items.length === 0 && d !== from) return null
        // What the day adds up to for her (one serving of each planned meal), to plan around her targets.
        const day = items.reduce((acc, p) => { const n = recipes.find((x) => x.id === p.recipeId)?.nutrition; return n ? { kcal: acc.kcal + n.kcal, protein: acc.protein + n.protein, carbs: acc.carbs + n.carbs, fat: acc.fat + n.fat } : acc }, { kcal: 0, protein: 0, carbs: 0, fat: 0 })
        const next = MEALS.find((m) => !items.some((p) => p.meal === m)) ?? 'snack'
        return (
          <section key={d} id={`day-${d}`} data-day={d} className={`stack plan-day${drag && drag.overDay === d && draggingItem?.date !== d ? ' drop-day' : ''}`} style={{ scrollMarginTop: 20 }}>
            <div className="between">
              <h2 className="heading">{fmt(d, t.lang, { weekday: 'long', day: 'numeric' })}</h2>
              {items.length > 0 && <span className="small muted" style={{ textAlign: 'right' }}><b style={{ color: 'var(--ink)', fontWeight: 600 }}>{Math.round(day.kcal).toLocaleString(t.lang === 'pl' ? 'pl-PL' : 'en-GB')} {t('kcal')}</b> · P {Math.round(day.protein)} · C {Math.round(day.carbs)} · F {Math.round(day.fat)}</span>}
            </div>
            {MEALS.map((m) => {
              const here = items.filter((p) => p.meal === m)
              if (here.length === 0) return null
              return here.map((p) => {
                const r = recipes.find((x) => x.id === p.recipeId)
                if (!r) return null
                return (
                  <div key={p.id} className="meal-row plan-drag" style={{ position: 'relative', ...(drag?.id === p.id ? { opacity: 0.35 } : {}) }} {...rowHandlers(p.id)}>
                    {/* The "press and hold" tip points at the first meal on the page */}
                    {!tipPlaced && (tipPlaced = true) && <CoachTip id="planDrag" place="below" align="start">{t('planDragTip')}</CoachTip>}
                    <button onClick={() => { if (dragged.current) { dragged.current = false; return } nav(`/recipes/${r.id}?s=${p.leftoverOf ? r.servings : p.servings}&plan=${p.id}`) }} style={{ display: 'flex', gap: 12, alignItems: 'center', flex: 1, minWidth: 0, background: 'none', border: 'none', textAlign: 'left', padding: 0 }}>
                      <span style={{ position: 'relative', flex: 'none' }}>
                        <Thumb photo={r.photo} cat={r.category} name={r.title} />
                        {(() => { const w = whoAdded(p.ownerId); return w && <span className="who-added" title={t('addedBy', { name: w.name })}><Avatar name={w.name} avatar={w.avatar} size={22} /></span> })()}
                      </span>
                      <span className="grow stack" style={{ gap: 2 }}>
                        <span className="row caption" style={{ gap: 6, whiteSpace: 'nowrap' }}>{t(p.meal)}{p.leftoverOf && <span className="tag" style={{ whiteSpace: 'nowrap' }}>{t('leftovers')}</span>}</span>
                        <span style={{ fontSize: 15, lineHeight: '20px', fontWeight: 600 }}>{r.title}</span>
                      </span>
                    </button>
                  </div>
                )
              })
            })}
            {past && items.length === 0 && <span className="small muted">{t('nothingPlanned')}</span>}
            {/* One add button per day: a dashed box while the day is empty, then a small text button so the plan stays compact. */}
            {!past && (items.length === 0
              ? <button className="slot" onClick={() => setPickFor({ date: d, meal: next })}><Icon name="plus" size={18} />{t('addMeal')}</button>
              : <button className="slot-snack" onClick={() => setPickFor({ date: d, meal: next })}><Icon name="plus" size={16} />{t('addAnotherMeal')}</button>)}
          </section>
        )
      })}
      </div>


      <RecipePicker open={!!pickFor} meal={pickFor?.meal} days={days} onClose={() => setPickFor(null)}
        onPick={(r) => { setPlanDate(pickFor?.date); setPlanMeal(undefined); setPickFor(null); setRecipe(r) }} />
      <AddToPlanSheet recipe={recipe} open={!!recipe} initialDate={planDate} initialMeal={planMeal} onClose={() => setRecipe(null)} />
    </main>
  )
}

function RecipePicker({ open, meal, days, onClose, onPick }: { open: boolean; meal?: Meal; days: string[]; onClose: () => void; onPick: (r: Recipe) => void }) {
  const t = useT()
  const { plan } = useStore()
  const recipes = useRecipes()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<Meal | 'all'>('all')
  const [openFor, setOpenFor] = useState<Meal | undefined>()
  // No filter picked for her: everything shows, and the chips are there if she wants them.
  if (open && openFor !== meal) { setOpenFor(meal); setCat('all'); setQ('') }
  const query = q.trim().toLowerCase()
  const matches = (r: Recipe) => (cat === 'all' || r.category === cat) && (!query || r.title.toLowerCase().includes(query) || r.ingredients.some((i) => i.name.toLowerCase().includes(query)))
  const { recent, rest } = rankRecipes(withoutFriendsPicks(recipes).filter(matches), plan, days)
  // Bestie picks come first (the ones she hasn't got a copy of yet), highest protein first.
  const own = useStore((s) => s.recipes)
  const lang = useStore((s) => s.lang)
  const ours = (list: LibRecipe[], n: number) => list.filter((l) => !own.some((r) => r.libId === l.id && !r.ownerId))
    .filter((l) => (cat === 'all' || l.category === cat) && (!query || l[lang].title.toLowerCase().includes(query)))
    .sort((a, b) => b.nutrition.protein - a.nutrition.protein).slice(0, query ? 10 : n)
  const picks = ours(PICKS, 5)
  const busy = ours(BUSY, 3)
  const pickLib = (id: string) => { const s = useStore.getState(); const c = ownCopy(id, s.recipes, lang, s.saveRecipe); if (c) onPick(localise(c, lang)) }
  const row = (r: Recipe) => (
    <button key={r.id} className="meal-row" onClick={() => onPick(r)}>
      <Thumb photo={r.photo} size={48} cat={r.category} name={r.title} />
      <span className="grow stack" style={{ gap: 2, minWidth: 0 }}>
        <span style={{ fontWeight: 600 }}>{r.title}</span>
        <span className="caption">{Math.round(r.nutrition.kcal)} {t('kcal')} · {Math.round(r.nutrition.protein)}g {t('protein').toLowerCase()}{r.minutes ? ` · ${t('minutes', { n: r.minutes })}` : ''}</span>
      </span>
    </button>
  )
  return (
    <Sheet open={open} onClose={() => { setOpenFor(undefined); onClose() }} title={t('pickRecipe')}>
      <input className="input" placeholder={t('searchRecipes')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('searchRecipes')} />
      <div className="chips scroll" role="group">
        <button className="chip" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>{t('all')}</button>
        {MEALS.map((m) => <button key={m} className="chip" aria-pressed={cat === m} onClick={() => setCat(m)}>{t(m)}</button>)}
      </div>
      {recipes.length > 0 && !recent.length && !rest.length && !picks.length && !busy.length && <p className="muted" style={{ margin: 0 }}>{t('noRecipeMatch')}</p>}
      {([['bestiePicks', picks], ['busyBabe', busy]] as const).map(([label, list]) => list.length > 0 && <Fragment key={label}><span className="label">{t(label)}</span>{list.map((l) => (
        <button key={l.id} className="meal-row" onClick={() => pickLib(l.id)}>
          <Thumb size={48} cat={l.category} name={l.en.title} />
          <span className="grow stack" style={{ gap: 2, minWidth: 0 }}>
            <span style={{ fontWeight: 600 }}>{l[lang].title}</span>
            <span className="caption">{l.nutrition.kcal} {t('kcal')} · {l.nutrition.protein}g {t('protein').toLowerCase()} · {t('minutes', { n: l.handsOn })}</span>
          </span>
        </button>
      ))}</Fragment>)}
      {recent.length > 0 && <><span className="label">{t('pickedBefore')}</span>{recent.map(row)}</>}
      {rest.length > 0 && <><span className="label">{query ? t('results') : t('healthiestFirst')}</span>{rest.map(row)}</>}
    </Sheet>
  )
}
