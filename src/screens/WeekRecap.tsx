import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { cookingFor } from '../lib/sync'
import { Navigate, useNavigate } from 'react-router-dom'
import { useStore } from '../store'
import { useUI } from '../ui-state'
import { useT, type TKey } from '../i18n'
import type { Macros, Meal } from '../types'
import { addDays, fmt, today } from '../lib/dates'
import { foodArt } from '../lib/art'
import { buildRecap, type Idea, type Quiz } from '../lib/recap'
import { firstDay } from '../lib/nudges'
import { buildWeek, commitWeek, cuisinesFor, type Cook, type Draft, type Mood } from '../lib/planner'
import { planPick } from '../components/Nudges'
import { buzz, playSound } from '../lib/celebrate'
import { fetchTheirDay, householdLink, useFamily } from '../lib/family'
import { Icon, Thumb, toast } from '../components/ui'
import { makeWeekCard } from '../lib/weekCard'
import { shareInviteCard } from '../lib/inviteCard'

// "Your week on a plate": the weekly recap as tap-through screens, ending with planning next week.

type Theme = { bg: string; ink: string; track: string }
const GREEN: Theme = { bg: '#313616', ink: '#FFFCF6', track: 'rgba(255,252,246,.25)' }
const PINK: Theme = { bg: '#F9D9E2', ink: '#313616', track: 'rgba(49,54,22,.18)' }
const LIME: Theme = { bg: '#D8F37A', ink: '#313616', track: 'rgba(49,54,22,.2)' }
const RED: Theme = { bg: '#D50042', ink: '#FFFFFF', track: 'rgba(255,255,255,.3)' }
const CREAM: Theme = { bg: '#FFF8F3', ink: '#313616', track: 'rgba(49,54,22,.15)' }

type Step = { id: 'cover' | 'win' | 'quiz' | 'tips' | 'intro' | 'meals' | 'cook' | 'mood' | 'done' | 'share'; q?: number }
const FIBRE_FOODS: { key: TKey; amount: TKey; g: number; img: string }[] = [
  { key: 'wkRaspberries', amount: 'wkHandful', g: 5, img: '/icons/fibre-raspberries.webp' },
  { key: 'wkChickpeas', amount: 'wkHalfTin', g: 5, img: '/icons/fibre-chickpeas.webp' },
  { key: 'wkOats', amount: 'wkOats40', g: 4, img: '/icons/fibre-oats.webp' },
  { key: 'wkBread', amount: 'wkTwoSlices', g: 5, img: '/icons/fibre-bread.webp' },
]
const ORDER: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack']

export default function WeekRecap() {
  const t = useT()
  const nav = useNavigate()
  const { profile, targets, logs, plan, recipes, lang, weights } = useStore()
  const setPlanWeek = useUI((s) => s.setPlanWeek)
  const now = today()
  const r = useMemo(() => (profile && targets ? buildRecap(logs, now, targets, profile, plan, recipes, firstDay(weights, logs, recipes)) : null), [profile, targets, logs, now]) // eslint-disable-line react-hooks/exhaustive-deps

  const [i, setI] = useState(0)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [added, setAdded] = useState<Record<number, boolean>>({})
  const [meals, setMeals] = useState<Meal[]>(['lunch', 'dinner'])
  const [cook, setCook] = useState<Cook>('other')
  const [mood, setMood] = useState<Mood>('protein')
  const [result, setResult] = useState<Draft[] | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  // Planning together: shared dinners should fit her partner too, if they share their macros.
  const partner = householdLink(useFamily((s) => s.links))
  const [partnerTargets, setPartnerTargets] = useState<Macros | null>(null)
  useEffect(() => { if (partner) fetchTheirDay(partner.person.id, now).then((d) => setPartnerTargets(d.targets)).catch(() => {}) }, [partner?.person.id, now]) // eslint-disable-line react-hooks/exhaustive-deps

  // Share my week: the card is drawn as soon as the recap opens, because phones only open the share sheet straight after a tap.
  const username = useFamily((s) => s.me?.username)
  const [card, setCard] = useState<File | null>(null)
  const cardUrl = useMemo(() => (card ? URL.createObjectURL(card) : null), [card])
  useEffect(() => () => { if (cardUrl) URL.revokeObjectURL(cardUrl) }, [cardUrl])
  useEffect(() => {
    if (!r) return
    const sh = r.share
    const food = sh.food?.key
    const mealName = sh.meal ? sh.meal.name.trim().replace(/^./, (c) => c.toUpperCase()) : ''
    const persona = food ? t(`wkP_${food}` as TKey) : sh.meal ? t('wkP_era', { meal: mealName.toLowerCase() }) : t('wkP_variety')
    const quips = [t('wkQ1'), t('wkQ2'), t('wkQ3'), t('wkQ4')]
    const quip = food ? t(`wkQ_${food}` as TKey) : sh.meal ? quips[(sh.meal.name.length + r.logged) % quips.length] : t('wkQ_variety', { n: sh.distinct })
    const count = sh.meal ? t('wkShareCount', { meal: mealName, n: sh.meal.count }) : food && sh.food ? t('wkShareFoodCount', { n: sh.food.count }) : undefined
    const chips = [r.proteinDays ? t('wkShareProteinChip', { n: r.proteinDays }) : '', r.zoneDays ? t('wkShareZoneChip', { n: r.zoneDays }) : ''].filter(Boolean)
    const art = sh.meal ? foodArt(sh.meal.name, sh.meal.meal, true) : food ? foodArt(food, undefined, true) : '/icons/dish-cutlery.png'
    makeWeekCard({ range: `${fmt(r.days[0], lang, { day: 'numeric', month: 'short' })} – ${fmt(r.days[6], lang, { day: 'numeric', month: 'short' })}`,
      persona, count, quip, chips, art, eyebrow: t('wkShareTitle'), footer: username ? `@${username} · BestiePT` : 'BestiePT' })
      .then(setCard).catch(() => {})
  }, [r, lang, username]) // eslint-disable-line react-hooks/exhaustive-deps
  const share = async () => {
    if (!card || !r) return
    const res = await shareInviteCard(card, t(username ? 'wkShareText' : 'wkShareTextNoUser', { n: r.logged, username: username ?? '' }))
    if (res === 'downloaded') toast(t('wkShareSaved'))
  }

  const setNudges = useStore((s) => s.setNudges)
  useEffect(() => { if (r && profile?.nudges?.plateSeen !== r.start) setNudges({ plateSeen: r.start }) }, [r?.start]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!profile || !targets) return null
  if (!r) return <Navigate to="/trends" replace /> // no recap yet (new, or under 2 days logged): the charts

  const nextDays = Array.from({ length: 7 }, (_, k) => addDays(r.planStart, k))
  const already = plan.filter((p) => nextDays.includes(p.date))
  const plannedBy = already.find((p) => p.ownerId)?.ownerId ? partner?.person.name : null
  const alreadyPlanned = already.filter((p) => p.meal === 'dinner' || p.meal === 'lunch').length >= 5
  const cuisines = cuisinesFor(recipes)

  const steps: Step[] = [
    { id: 'cover' }, { id: 'win' },
    ...r.quizzes.flatMap((_, q) => [{ id: 'quiz', q }, { id: 'tips', q }] as Step[]),
    { id: 'intro' }, { id: 'meals' }, { id: 'cook' }, { id: 'mood' }, { id: 'done' }, { id: 'share' },
  ]
  const step = steps[Math.min(i, steps.length - 1)]
  const quiz: Quiz | undefined = step.q !== undefined ? r.quizzes[step.q] : undefined
  const theme = step.id === 'cover' ? GREEN : step.id === 'win' ? PINK : step.id === 'intro' ? RED : step.id === 'mood' ? PINK
    : step.id === 'done' ? GREEN : step.id === 'share' ? PINK : step.id === 'meals' || step.id === 'cook' ? CREAM
    : quiz?.kind === 'fibre' ? LIME : quiz?.kind === 'zone' ? GREEN : PINK
  const locked = (step.id === 'quiz' && !answers[step.q!]) || ['meals', 'cook', 'mood', 'done', 'share'].includes(step.id)
  const go = (n: number) => { window.clearTimeout(timer.current); setI(Math.max(0, Math.min(steps.length - 1, n))) }
  const close = () => nav('/')
  const answer = (v: string) => {
    setAnswers({ ...answers, [step.q!]: v })
    const right = quiz && v === quiz.correct
    playSound(right ? 'goal' : 'add'); buzz(right ? 'goal' : 'add')
  }
  const planIt = () => {
    const s = useStore.getState()
    const drafts = buildWeek({ start: r.planStart, meals, cook, mood, recipes: s.recipes, lang: s.lang, plan: s.plan, shop: s.shopping, targets: [targets, ...(partnerTargets ? [partnerTargets] : [])], household: cookingFor(s), today: now })
    commitWeek(drafts, s)
    setResult(drafts)
    playSound('goal'); buzz('goal')
    go(i + 1)
  }
  const range = `${fmt(r.days[0], lang, { weekday: 'short', day: 'numeric' })} – ${fmt(r.days[6], lang, { weekday: 'short', day: 'numeric', month: 'short' })}`

  return (
    <div className="wk" style={{ background: theme.bg, color: theme.ink }}>
      <button className="wk-tap" style={{ left: 0, width: '30%' }} aria-label={t('wkPrev')} onClick={() => go(i - 1)} />
      <button className="wk-tap" style={{ right: 0, width: '70%', cursor: locked ? 'default' : 'pointer' }} aria-label={t('wkNext')} onClick={() => { if (!locked) go(i + 1) }} />
      <div className="wk-body">
        <div className="wk-top">
          <div className="wk-segs">{steps.map((_, k) => <span key={k} style={{ background: theme.track }}><span style={{ width: k <= i ? '100%' : '0%', background: theme.ink }} /></span>)}</div>
          <button className="wk-x" aria-label={t('close')} onClick={close} style={{ color: theme.ink }}><Icon name="close" /></button>
        </div>

        {step.id === 'cover' && (
          <div key="cover" className="wk-fill" style={{ justifyContent: 'space-between', paddingTop: 40 }}>
            <Art src="/icons/cat-fruitveg.png" style={{ right: 0, top: 420, width: 210, rotate: '22deg' }} />
            <Art src="/icons/cat-meatfish.png" style={{ left: -16, top: 530, width: 170, rotate: '-12deg' }} slow />
            <Art src="/icons/cat-cupboard.png" style={{ left: 150, top: 380, width: 112, rotate: '10deg' }} slow />
            <Art src="/icons/cat-dairy.png" style={{ left: 70, top: 690, width: 112, rotate: '-8deg' }} />
            <div className="stack" style={{ gap: 16 }}>
              <span className="wk-in wk-eyebrow" style={{ color: '#D8F37A' }}>{range}</span>
              <h1 className="wk-in2 wk-h" style={{ fontSize: 64, lineHeight: '62px' }}>{t('wkTitle')}</h1>
              <p className="wk-in3" style={{ margin: 0, fontSize: 17, lineHeight: '24px', color: '#D7DCC2', maxWidth: 260 }}>{t('wkCoverSub')}</p>
            </div>
            <span className="wk-start">{t('wkTapStart')}<span className="wk-nudge"><Icon name="forward" size={22} sw={2.6} /></span></span>
          </div>
        )}

        {step.id === 'win' && (
          <div key="win" className="wk-fill" style={{ gap: 22, paddingTop: 36 }}>
            <span className="wk-in wk-eyebrow" style={{ color: '#D50042' }}>{t('wkLogged')}</span>
            <div className="wk-pop wk-h" style={{ fontSize: 150, lineHeight: 0.9, letterSpacing: '-0.05em', color: '#D50042' }}>{r.logged}<span style={{ fontSize: 64, letterSpacing: '-0.02em' }}>/7</span></div>
            <p className="wk-in2 wk-h" style={{ fontSize: 30, lineHeight: '34px', fontWeight: 700 }}>{t(r.logged === 7 ? 'wkAll' : r.logged >= 5 ? 'wkMost' : 'wkSome')}</p>
            <div className="between">{r.days.map((d, k) => (
              <span key={d} className="wk-dot" style={{ animationDelay: `${300 + k * 90}ms`, background: r.loggedDays[k] ? '#D50042' : 'transparent', color: r.loggedDays[k] ? '#fff' : '#D50042', border: '2px solid #D50042' }}>{fmt(d, lang, { weekday: 'narrow' })}</span>
            ))}</div>
            {r.topMeal && (
              <div className="wk-late wk-card" style={{ padding: 12, gap: 14 }}>
                <span style={{ flex: 'none', borderRadius: 16, overflow: 'hidden' }}><Thumb photo={r.topMeal.photo} size={68} cat={r.topMeal.meal} name={r.topMeal.name} /></span>
                <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                  <span className="caption" style={{ fontWeight: 600 }}>{t('wkGoTo')}</span>
                  <span className="wk-h" style={{ fontSize: 19, lineHeight: '24px', fontWeight: 700 }}>{r.topMeal.name}</span>
                  <span className="small muted">{t('wkGoToSub', { n: r.topMeal.count, p: r.topMeal.protein })}</span>
                </span>
              </div>
            )}
            {r.proteinDays > 0 && <span className="wk-late wk-chip"><Icon name="sparkle" size={14} />{t(r.proteinDays === 1 ? 'wkProtein1' : 'wkProteinN', { n: r.proteinDays })}</span>}
          </div>
        )}

        {step.id === 'quiz' && quiz && <QuizScreen key={`q${step.q}`} quiz={quiz} answer={answers[step.q!]} onAnswer={answer} onMore={() => go(i + 1)} targets={targets} />}

        {step.id === 'tips' && quiz?.kind === 'fibre' && (
          <div key={`t${step.q}`} className="wk-fill" style={{ gap: 14, paddingTop: 28 }}>
            <span className="wk-in wk-eyebrow">{t('wkFibreEasy')}</span>
            <h2 className="wk-in wk-h" style={{ fontSize: 40, lineHeight: '42px' }}>{t('wkFibreTipsTitle')}</h2>
            <p className="wk-in2" style={{ margin: 0, fontSize: 15, lineHeight: '21px' }}>{t('wkFibreTipsSub')}</p>
            <div className="wk-grid2" style={{ paddingTop: 6 }}>
              {FIBRE_FOODS.map((f, k) => (
                <div key={f.key} className="wk-dot wk-food" style={{ animationDelay: `${150 + k * 90}ms` }}>
                  <img src={f.img} alt="" />
                  <span className="wk-h" style={{ fontSize: 17, lineHeight: '22px', fontWeight: 700 }}>{t(f.key)}</span>
                  <span className="small muted">{t(f.amount)}</span>
                  <span className="wk-badge">{t('wkPlusFibre', { n: f.g })}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {step.id === 'tips' && quiz && quiz.kind !== 'fibre' && (
          <IdeasScreen key={`t${step.q}`} quiz={quiz} added={!!added[step.q!]} onAdd={() => {
            if (!added[step.q!]) quiz.ideas.forEach((x) => planPick(x.lib.id, x.date, x.meal))
            setAdded({ ...added, [step.q!]: true })
            playSound('add'); buzz('add')
            timer.current = window.setTimeout(() => go(i + 1), 700)
          }} />
        )}

        {step.id === 'intro' && (
          <div key="intro" className="wk-fill" style={{ justifyContent: 'space-between', paddingTop: 60 }}>
            <div className="stack" style={{ gap: 16, position: 'relative', zIndex: 1 }}>
              <span className="wk-in wk-eyebrow" style={{ color: '#F9D9E2' }}>{t('wkUpNext')}</span>
              <h2 className="wk-pop wk-h" style={{ fontSize: alreadyPlanned ? 52 : 76, lineHeight: alreadyPlanned ? '52px' : '72px', letterSpacing: '-0.035em', transformOrigin: 'left center' }}>
                {alreadyPlanned ? (plannedBy ? t('wkPlannedBy', { name: plannedBy }) : t('wkPlannedAlready')) : t('wkLetsPlan')}
              </h2>
              {alreadyPlanned && <p className="wk-in2" style={{ margin: 0, fontSize: 17, lineHeight: '24px', color: '#FFE3EA' }}>{t('wkPlannedSub')}</p>}
            </div>
            <Art src="/icons/wk-board.webp" style={{ right: -24, top: 400, width: 200, rotate: '12deg' }} />
            <Art src="/icons/eq-jug.png" style={{ left: 0, top: 470, width: 150, rotate: '-10deg' }} slow />
            <Art src="/icons/wk-slice.webp" style={{ left: 34, top: 340, width: 124, rotate: '-6deg' }} />
            <div className="stack" style={{ gap: 10, position: 'relative', zIndex: 1 }}>
              {alreadyPlanned && <button className="wk-btn wk-late" style={{ background: 'transparent', color: '#fff', border: '2px solid #fff' }} onClick={() => { setPlanWeek(r.planStart); nav('/plan') }}>{t('wkSeePlan')}</button>}
              <button className="wk-btn wk-late wk-press" style={{ background: '#FFFCF6', color: '#D50042', marginBottom: 8 }} onClick={() => go(i + 1)}>{alreadyPlanned ? t('wkAddMine') : t('wkLetsGo')}</button>
            </div>
          </div>
        )}

        {step.id === 'meals' && (
          <div key="meals" className="wk-fill" style={{ gap: 14, paddingTop: 28 }}>
            <span className="wk-in wk-eyebrow" style={{ color: '#D50042' }}>{t('wkPlanNext')}</span>
            <h2 className="wk-in wk-h" style={{ fontSize: 40, lineHeight: '42px' }}>{t('wkWhichMeals')}</h2>
            <p className="wk-in2" style={{ margin: 0, fontSize: 15, lineHeight: '21px' }}>{t('wkPickMany')}</p>
            <div className="wk-in2 wk-grid2" style={{ paddingTop: 10 }}>
              {ORDER.map((m) => { const on = meals.includes(m); return (
                <button key={m} className="wk-press wk-tile" aria-pressed={on} style={{ background: on ? '#313616' : 'transparent', color: on ? '#FFFCF6' : '#313616' }}
                  onClick={() => setMeals(on ? meals.filter((x) => x !== m) : [...meals, m])}>{on && <Icon name="check" size={16} sw={3} />}{t(m)}</button>
              ) })}
            </div>
            <button className="wk-btn" disabled={!meals.length} style={{ background: '#D8F37A', color: '#313616', marginTop: 'auto', marginBottom: 8, opacity: meals.length ? 1 : 0.5 }} onClick={() => go(i + 1)}>{t('next')}<Icon name="forward" size={20} sw={2.6} /></button>
          </div>
        )}

        {step.id === 'cook' && (
          <div key="cook" className="wk-fill" style={{ gap: 14, paddingTop: 28 }}>
            <span className="wk-in wk-eyebrow" style={{ color: '#D50042' }}>{t('wkPlanNext')}</span>
            <h2 className="wk-in wk-h" style={{ fontSize: 40, lineHeight: '42px' }}>{t('wkHowOften')}</h2>
            <div className="stack" style={{ gap: 12, paddingTop: 12 }}>
              {(['daily', 'other', 'twice'] as Cook[]).map((c) => (
                <button key={c} className="wk-press wk-pill" aria-pressed={cook === c} style={{ background: cook === c ? '#313616' : 'transparent', color: cook === c ? '#FFFCF6' : '#313616' }} onClick={() => setCook(c)}>
                  {t(c === 'daily' ? 'wkEveryDay' : c === 'other' ? 'wkEveryOther' : 'wkTwice')}
                </button>
              ))}
            </div>
            <button className="wk-btn" style={{ background: '#D8F37A', color: '#313616', marginTop: 'auto', marginBottom: 8 }} onClick={() => go(i + 1)}>{t('next')}<Icon name="forward" size={20} sw={2.6} /></button>
          </div>
        )}

        {step.id === 'mood' && (
          <div key="mood" className="wk-fill" style={{ gap: 14, paddingTop: 28 }}>
            <span className="wk-in wk-eyebrow" style={{ color: '#D50042' }}>{t('wkPlanNext')}</span>
            <h2 className="wk-in wk-h" style={{ fontSize: 40, lineHeight: '42px' }}>{t('wkMood')}</h2>
            <div className="stack wk-scroll" style={{ gap: 12, paddingTop: 12, overflowY: 'auto', overflowX: 'hidden', touchAction: 'pan-y', minHeight: 0 }}>
              {(['protein', 'quick', 'picks', 'busy', ...cuisines] as Mood[]).map((m) => (
                <button key={m} className="wk-press wk-pill" aria-pressed={mood === m} style={{ background: mood === m ? '#313616' : 'transparent', color: mood === m ? '#FFFCF6' : '#313616', flex: 'none' }} onClick={() => setMood(m)}>
                  {t(`wkMood_${m}` as TKey)}
                </button>
              ))}
            </div>
            <button className="wk-btn" style={{ background: '#D50042', color: '#fff', marginTop: 'auto', marginBottom: 8 }} onClick={planIt}>{t('wkPlanMyWeek')}<Icon name="forward" size={20} sw={2.6} /></button>
          </div>
        )}

        {step.id === 'done' && (
          <DoneScreen drafts={result ?? []} cook={cook} ideas={Object.keys(added).length} onNext={() => go(i + 1)} />
        )}

        {step.id === 'share' && (
          <div key="share" className="wk-fill" style={{ gap: 12, paddingTop: 20, alignItems: 'center' }}>
            <span className="wk-in wk-eyebrow" style={{ color: '#D50042', alignSelf: 'flex-start' }}>{t('wkOneLast')}</span>
            <h2 className="wk-in wk-h" style={{ fontSize: 34, lineHeight: '36px', alignSelf: 'flex-start' }}>{t('wkShareHead')}</h2>
            <div className="wk-pop" style={{ flex: '1 1 0', minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 0' }}>
              {cardUrl ? <img src={cardUrl} alt={t('wkShareTitle')} style={{ height: '100%', maxHeight: 460, aspectRatio: '9 / 16', borderRadius: 20, boxShadow: '0 14px 36px rgba(35,39,15,.28)', transform: 'rotate(-2deg)' }} />
                : <span className="small muted">…</span>}
            </div>
            <button className="wk-btn wk-press" disabled={!card} style={{ alignSelf: 'stretch', background: '#D50042', color: '#fff', opacity: card ? 1 : 0.5 }} onClick={share}><Icon name="share" size={20} />{t('wkShareMyWeek')}</button>
            <button className="wk-press" style={{ border: 'none', background: 'none', color: '#313616', fontWeight: 600, fontSize: 15, padding: 10 }} onClick={() => { setPlanWeek(r.planStart); nav('/plan') }}>{t('wkSeeMyPlan')}</button>
          </div>
        )}
      </div>
    </div>
  )
}

function Art({ src, style, slow }: { src: string; style: CSSProperties & { rotate?: string }; slow?: boolean }) {
  const { rotate, width, ...pos } = style
  return <div aria-hidden="true" className={slow ? 'wk-float2' : 'wk-float'} style={{ position: 'absolute', width, height: width, pointerEvents: 'none', ...pos }}><img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `rotate(${rotate ?? '0deg'})` }} /></div>
}

function Bars({ quiz, dark }: { quiz: Quiz; dark: boolean }) {
  const t = useT()
  const max = quiz.kind === 'zone' ? Math.max(quiz.zone[1] * 1.3, ...quiz.values.map((v) => v ?? 0)) : Math.max(quiz.line * 1.2, ...quiz.values.map((v) => v ?? 0))
  const h = (v: number) => `${Math.round((v / max) * 140)}px`
  const ink = dark ? '#FFFCF6' : '#313616'
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div style={{ position: 'relative', height: 160, display: 'flex', gap: 10, alignItems: 'flex-end' }}>
        {quiz.kind === 'zone'
          ? <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: h(quiz.zone[0]), height: `${((quiz.zone[1] - quiz.zone[0]) / max) * 140}px`, minHeight: 8, background: 'rgba(216,243,122,.22)', borderTop: '1px solid #D8F37A', borderBottom: '1px solid #D8F37A' }} />
          : <>
              <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: h(quiz.line), borderTop: '2px dashed #D50042' }} />
              <span style={{ position: 'absolute', right: 0, bottom: `calc(${h(quiz.line)} + 4px)`, fontSize: 11, fontWeight: 700, color: '#D50042' }}>{t('wkGoalG', { n: quiz.line })}</span>
            </>}
        {quiz.values.map((v, k) => {
          const over = quiz.kind === 'zone' && v !== null && v > quiz.zone[1]
          const good = quiz.kind === 'zone' ? v !== null && v >= quiz.zone[0] && !over : v !== null && v >= quiz.line
          const color = v === null ? (dark ? 'rgba(255,252,246,.15)' : 'rgba(49,54,22,.12)') : quiz.kind === 'zone' ? (over ? '#FF7A9C' : good ? '#D8F37A' : 'rgba(216,243,122,.5)') : good ? '#313616' : 'rgba(49,54,22,.32)'
          return (
            <div key={k} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <span className="wk-in3" style={{ fontSize: quiz.kind === 'zone' ? 10 : 11, lineHeight: '14px', fontWeight: 700, color: over ? '#FF7A9C' : ink }}>{v === null ? '–' : quiz.kind === 'zone' ? `${(v / 1000).toFixed(1)}k` : `${v}g`}</span>
              <div className="wk-bar" style={{ width: '100%', height: v === null ? 4 : h(v), borderRadius: '9px 9px 4px 4px', background: color, animationDelay: `${k * 70}ms` }} />
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', gap: 10 }}>{quiz.days.map((d) => <span key={d} style={{ flex: 1, textAlign: 'center', fontSize: 12, fontWeight: 600, color: dark ? '#D7DCC2' : ink }}>{fmt(d, t.lang, { weekday: 'narrow' })}</span>)}</div>
      {quiz.kind === 'zone' && (
        <div className="row" style={{ gap: 16, fontSize: 12, fontWeight: 600, color: '#D7DCC2', paddingTop: 2 }}>
          <span className="row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: '#D8F37A' }} />{t('wkInZone')}</span>
          <span className="row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: '#FF7A9C' }} />{t('wkOver')}</span>
        </div>
      )}
    </div>
  )
}

function QuizScreen({ quiz, answer, onAnswer, onMore, targets }: { quiz: Quiz; answer?: string; onAnswer: (v: string) => void; onMore: () => void; targets: Macros }) {
  const t = useT()
  const dark = quiz.kind === 'zone'
  const mealPl = (m: Meal) => t(m === 'breakfast' ? 'wkBreakfasts' : m === 'lunch' ? 'wkLunches' : 'wkDinners')
  const eyebrow = quiz.kind === 'fibre' ? t('wkQuizFibre') : quiz.kind === 'zone' ? t('wkQuizCal') : t('wkQuizProtein')
  const question = quiz.kind === 'fibre' ? t('wkFibreQ') : quiz.kind === 'zone' ? t('wkZoneQ') : t('wkProteinQ', { meals: mealPl(quiz.meal).toLowerCase(), n: quiz.line })
  const sub = quiz.kind === 'fibre' ? t('wkFibreGoal', { n: targets.fibre }) : quiz.kind === 'zone' ? t('wkZoneIs', { a: quiz.zone[0].toLocaleString('en-GB'), b: quiz.zone[1].toLocaleString('en-GB') }) : t('wkProteinGoal', { n: quiz.line })
  const right = answer === quiz.correct
  const title = quiz.kind === 'zone'
    ? (right ? t('wkZoneRight', { n: quiz.inZone }) : t('wkZoneActually', { n: quiz.inZone }))
    : (right ? t('wkKnowYourself', { n: quiz.hit, t: quiz.logged }) : t(quiz.hit * 4 < quiz.logged ? 'wkNotQuite' : 'wkSoClose', { n: quiz.hit, t: quiz.logged }))
  const detail = quiz.kind === 'fibre' ? (quiz.line - quiz.avg <= 5 ? t('wkFibreDetail', { n: quiz.avg }) : t('wkFibreDetailGap', { n: quiz.avg, g: quiz.line - quiz.avg }))
    : quiz.kind === 'zone' ? (quiz.overDays.length ? t('wkOverOn', { days: quiz.overDays.map((d) => fmt(d, t.lang, { weekday: 'long' })).join(t.lang === 'pl' ? ' i ' : ' and ') }) : t('wkUnderNote'))
    : t('wkProteinDetail')
  const more = quiz.kind === 'fibre' ? t('wkMoreFibre') : quiz.kind === 'zone' ? t('wkStayZone') : t('wkMoreProtein', { meals: mealPl(quiz.meal).toLowerCase() })
  return (
    <div className="wk-fill" style={{ gap: 18, paddingTop: 28 }}>
      <span className="wk-eyebrow" style={{ color: dark ? '#D8F37A' : undefined }}>{eyebrow}</span>
      {!answer ? (
        <div className="wk-fill" style={{ justifyContent: 'space-between', paddingBottom: 12 }}>
          <div className="stack" style={{ gap: 12 }}>
            <h2 className="wk-in wk-h" style={{ fontSize: 44, lineHeight: '46px' }}>{question}</h2>
            <p className="wk-in2" style={{ margin: 0, fontSize: 16, lineHeight: '22px', color: dark ? '#D7DCC2' : undefined }}>{sub}</p>
          </div>
          {quiz.kind === 'zone' ? (
            <div className="wk-in3" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              {(['0-2', '3-4', '5-7'] as const).map((o) => (
                <button key={o} className="wk-press wk-opt" onClick={() => onAnswer(o)}><span className="wk-h" style={{ fontSize: 28, lineHeight: '32px' }}>{o.replace('-', '–')}</span><span style={{ fontSize: 12, fontWeight: 600 }}>{t('wkDays')}</span></button>
              ))}
            </div>
          ) : (
            <div className="wk-in3 stack" style={{ gap: 12 }}>
              <button className="wk-press wk-btn" style={{ background: '#313616', color: '#FFFCF6', borderRadius: 20, height: 64 }} onClick={() => onAnswer('yes')}>{t('wkYes')}</button>
              <button className="wk-press wk-btn" style={{ background: 'transparent', color: '#313616', border: '2px solid #313616', borderRadius: 20, height: 64 }} onClick={() => onAnswer('no')}>{t('wkNo')}</button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="stack" style={{ gap: 6 }}>
            <h2 className="wk-pop wk-h" style={{ fontSize: 34, lineHeight: '38px', transformOrigin: 'left center' }}>{title}</h2>
            <p className="wk-in2" style={{ margin: 0, fontSize: 15, lineHeight: '21px', color: dark ? '#D7DCC2' : undefined }}>{detail}</p>
          </div>
          <Bars quiz={quiz} dark={dark} />
          <button className="wk-late wk-press wk-btn" style={{ marginTop: 'auto', marginBottom: 12, background: dark ? '#D8F37A' : '#313616', color: dark ? '#313616' : '#FFFCF6' }} onClick={onMore}>{more}<Icon name="forward" size={20} sw={2.6} /></button>
        </>
      )}
    </div>
  )
}

function IdeasScreen({ quiz, added, onAdd }: { quiz: Extract<Quiz, { ideas: Idea[] }>; added: boolean; onAdd: () => void }) {
  const t = useT()
  const lang = useStore((s) => s.lang)
  const dark = quiz.kind === 'zone'
  const mealPl = (m: Meal) => t(m === 'breakfast' ? 'wkBreakfasts' : m === 'lunch' ? 'wkLunches' : 'wkDinners')
  const when = (x: Idea) => x.why === 'treat' ? t('wkLighterTreat') : `${fmt(x.date, lang, { weekday: 'long' })} · ${t(x.meal).toLowerCase()}`
  return (
    <div className="wk-fill" style={{ gap: 14, paddingTop: 28 }}>
      <span className="wk-in wk-eyebrow" style={{ color: dark ? '#D8F37A' : undefined }}>{quiz.kind === 'zone' ? t('wkCalEasy') : t('wkProteinEasy')}</span>
      <h2 className="wk-in wk-h" style={{ fontSize: 40, lineHeight: '42px' }}>{quiz.kind === 'zone' ? t('wkZoneTipsTitle') : t('wkProteinTipsTitle', { meals: mealPl(quiz.meal).toLowerCase() })}</h2>
      <p className="wk-in2" style={{ margin: 0, fontSize: 15, lineHeight: '21px', color: dark ? '#D7DCC2' : undefined }}>{quiz.kind === 'zone' ? t('wkZoneTipsSub') : t('wkProteinTipsSub')}</p>
      <div className="stack" style={{ gap: 12, paddingTop: 8 }}>
        {quiz.ideas.map((x, k) => (
          <div key={x.lib.id} className="wk-dot wk-card" style={{ animationDelay: `${150 + k * 90}ms`, padding: 14, gap: 14 }}>
            <span aria-hidden="true" className="thumb" style={{ width: 64, height: 64, borderRadius: 16, flex: 'none' }}><img src={foodArt(x.lib.en.title, x.lib.category)} alt="" style={{ width: '86%', height: 'auto' }} /></span>
            <span className="stack" style={{ gap: 1, minWidth: 0 }}>
              <span className="caption">{when(x)}</span>
              <span style={{ fontSize: 15, lineHeight: '20px', fontWeight: 600 }}>{x.lib[lang].title}</span>
              <span className="caption">{t('wkKcalProtein', { k: x.lib.nutrition.kcal, p: x.lib.nutrition.protein })}</span>
            </span>
          </div>
        ))}
      </div>
      {quiz.ideas.length > 0 && (
        <button className="wk-btn wk-press" style={{ marginTop: 'auto', marginBottom: 8, background: added ? '#FFFCF6' : '#D8F37A', color: '#313616' }} onClick={onAdd}>
          {added && <Icon name="check" size={18} sw={3.2} />}{added ? t('wkAddedNextWeek') : t('wkAddNextWeek')}
        </button>
      )}
    </div>
  )
}

function DoneScreen({ drafts, cook, ideas, onNext }: { drafts: Draft[]; cook: Cook; ideas: number; onNext: () => void }) {
  const t = useT()
  const lang = useStore((s) => s.lang)
  const days = [...new Set(drafts.map((d) => d.date))].sort()
  const cooking = new Set(drafts.filter((d) => d.meal === 'dinner' && !d.leftover).map((d) => d.date)).size
  const summary = drafts.length === 0 ? t('wkNothingToAdd')
    : [t('wkMealsAdded', { n: drafts.length }), cooking && cook !== 'daily' ? t('wkCookingNights', { n: cooking }) : '', ideas ? t('wkIdeasIn') : '', t('wkOnList')].filter(Boolean).join(' ')
  return (
    <div className="wk-fill" style={{ gap: 12, paddingTop: 20 }}>
      <span className="wk-in wk-eyebrow" style={{ color: '#D8F37A' }}>{t('wkAllPlanned')}</span>
      <h2 className="wk-pop wk-h" style={{ fontSize: 36, lineHeight: '38px', transformOrigin: 'left center' }}>{t('wkSorted')}</h2>
      <p className="wk-in2" style={{ margin: 0, fontSize: 14, lineHeight: '20px', color: '#D7DCC2' }}>{summary}</p>
      <div className="wk-scroll stack" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehaviorX: 'none', touchAction: 'pan-y', gap: 14, paddingBottom: 8 }}>
        {days.map((d, k) => (
          <div key={d} className="wk-dot stack" style={{ gap: 6, animationDelay: `${200 + k * 80}ms` }}>
            <span style={{ fontSize: 12, lineHeight: '16px', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: '#D8F37A' }}>{fmt(d, lang, { weekday: 'long' })}</span>
            {drafts.filter((x) => x.date === d).sort((a, b) => ORDER.indexOf(a.meal) - ORDER.indexOf(b.meal)).map((x, j) => (
              <div key={j} className="row" style={{ gap: 12, padding: '6px 10px 6px 6px', borderRadius: 16, background: '#444A29' }}>
                {/* Thumb loads her own photos from the cloud (they're stored as references, not images), else our drawing */}
                <span style={{ flex: 'none', borderRadius: 12, overflow: 'hidden', background: '#F9D9E2' }}><Thumb photo={x.cand.photo} size={48} cat={x.cand.category} name={x.cand.lib ? x.cand.lib.en.title : x.cand.title} /></span>
                <span className="grow stack" style={{ gap: 0, minWidth: 0 }}>
                  <span style={{ fontSize: 12, lineHeight: '16px', color: '#D7DCC2' }}>{t(x.meal)}</span>
                  <span style={{ fontSize: 14, lineHeight: '19px', fontWeight: 600 }}>{x.cand.lib ? x.cand.lib[lang].title : x.cand.title}</span>
                </span>
                <span className="wk-tag" style={x.leftover ? undefined : { background: '#D8F37A', color: '#313616' }}>{x.leftover ? t('leftovers') : t('wkCook')}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: '18px', color: '#D7DCC2', textAlign: 'center' }}>{t('wkSwapInPlan')}</p>
      <button className="wk-btn" style={{ background: '#D8F37A', color: '#313616', marginTop: 8, marginBottom: 4 }} onClick={onNext}>{t('next')}<Icon name="forward" size={20} sw={2.6} /></button>
    </div>
  )
}
