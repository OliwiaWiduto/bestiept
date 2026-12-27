import { useRecipeTranslator } from './lib/recipeLang'
import { onNativeReminderTap, refreshReminders } from './lib/push'
import { appReady, isNative } from './lib/native'
import { AiConsentSheet } from './components/AiConsent'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { startAutoSync, syncNow } from './lib/sync'
import { ensureUsername, loadFamily, syncAvatar, useFamily } from './lib/family'
import Auth from './screens/Auth'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useHydrated, useStore } from './store'
import { useUI } from './ui-state'
import { BottomNav, ToastHost, toast } from './components/ui'
import { translate } from './i18n'
import LogFoodSheet from './components/LogFoodSheet'
import InstallNudge from './components/InstallNudge'
import Onboarding from './screens/Onboarding'
import Today from './screens/Today'
import Recipes from './screens/Recipes'
import RecipeDetail from './screens/RecipeDetail'
import RecipeEdit from './screens/RecipeEdit'
import Cooking from './screens/Cooking'
import Plan from './screens/Plan'
import Shopping from './screens/Shopping'
import MealEdit from './screens/MealEdit'
import Trends from './screens/Trends'
import WeekRecap from './screens/WeekRecap'
import Settings from './screens/Settings'
import Family from './screens/Family'
import FamilyPerson from './screens/FamilyPerson'

const NAV_SCREENS = ['/', '/recipes', '/plan', '/shopping', '/trends', '/settings', '/settings/goals']
const FULL_SCREENS = ['/cook/', '/week']

export default function App() {
  const hydrated = useHydrated()
  const profile = useStore((s) => s.profile)
  const lang = useStore((s) => s.lang)
  const openLog = useUI((s) => s.openLog)
  const { pathname } = useLocation()
  const go = useNavigate()
  // Tapped a reminder: open the screen it's about (sent by public/push-sw.js as a message, or left in a cache when the app was closed).
  useEffect(() => {
    const open = (path?: string) => { if (path && path.startsWith('/') && path !== window.location.pathname) go(path) }
    const pending = async () => {
      try {
        const c = await caches.open('bp-open'); const r = await c.match('/__open')
        if (!r) return
        await c.delete('/__open')
        const { path, at } = await r.json()
        if (Date.now() - at < 5 * 60_000) open(path)
      } catch { /* nothing waiting */ }
    }
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'bp-open') { caches.open('bp-open').then((c) => c.delete('/__open')).catch(() => {}); open(e.data.path) } }
    const onVisible = () => { if (document.visibilityState === 'visible') pending() }
    if (isNative()) return onNativeReminderTap(open)
    pending()
    navigator.serviceWorker?.addEventListener('message', onMsg)
    document.addEventListener('visibilitychange', onVisible)
    return () => { navigator.serviceWorker?.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onVisible) }
  }, [go])

  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovery, setRecovery] = useState(false)
  const [synced, setSynced] = useState<string | null>(null)
  const uid = session?.user.id

  useEffect(() => { document.documentElement.lang = lang }, [lang])
  // Fibre target moved from 25g to the NHS's 30g (29 Nov 2026): bump anyone still on the old default.
  const oldFibre = useStore((s) => s.targets?.fibre === 25)
  useEffect(() => { const t = useStore.getState().targets; if (oldFibre && t) useStore.getState().setTargets({ ...t, fibre: 30 }) }, [oldFibre])
  // Every page opens at the top, going back too (the browser would otherwise put her back where she'd scrolled to).
  useEffect(() => { if ('scrollRestoration' in history) history.scrollRestoration = 'manual' }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (data.session) refreshReminders(useStore.getState().lang) })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  // After signing in (and once saved data has loaded), pull from the cloud, then keep syncing.
  useEffect(() => {
    if (!hydrated || !uid) return
    let stop: (() => void) | undefined
    let alive = true
    syncNow(uid)
      .catch((e) => { console.error(e); toast(translate(useStore.getState().lang, 'syncError')) })
      .finally(() => { if (alive) { setSynced(uid); stop = startAutoSync(uid); loadFamily(uid).then(() => syncAvatar(useStore.getState().profile?.avatar)).catch(console.error) } })
    // New family requests show up when she comes back to the app.
    const onVisible = () => { if (document.visibilityState === 'visible') loadFamily(uid).catch(() => {}) }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; stop?.(); document.removeEventListener('visibilitychange', onVisible) }
  }, [hydrated, uid])

  // No username yet (new or older accounts): make one from her name so friends can find her straight away.
  const familyLoaded = useFamily((s) => s.loaded && !s.unavailable && !s.me?.username)
  useEffect(() => {
    if (synced && synced === uid && familyLoaded && profile?.name) ensureUsername(profile.name, profile.avatar).catch(() => {})
  }, [synced, uid, familyLoaded, profile?.name, profile?.avatar])

  useEffect(() => { if (hydrated && session !== undefined) appReady() }, [hydrated, session])

  if (!hydrated || session === undefined) return null
  if (recovery && session) return <Auth recovery onDone={() => setRecovery(false)} />
  if (!session) return <><Auth /><InstallNudge onAuth /><ToastHost /></>
  if (synced !== uid) return <main className="empty" style={{ minHeight: '100dvh', justifyContent: 'center' }}><img src="/icons/cat-fruitveg.png" alt="" /><p>{translate(lang, 'syncing')}</p></main>
  if (!profile) return <><Onboarding /><ToastHost /></>

  return (
    <>
      <RecipeTranslator />
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/recipes" element={<Recipes />} />
        <Route path="/recipes/new" element={<RecipeEdit />} />
        <Route path="/recipes/:id" element={<RecipeDetail />} />
        <Route path="/recipes/:id/edit" element={<RecipeEdit />} />
        <Route path="/cook/:id" element={<Cooking />} />
        <Route path="/plan" element={<Plan />} />
        <Route path="/shopping" element={<Shopping />} />
        <Route path="/meal/:id" element={<MealEdit />} />
        <Route path="/trends" element={<Trends />} />
        <Route path="/week" element={<WeekRecap />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/settings/goals" element={<Settings />} />
        <Route path="/family" element={<Family />} />
        <Route path="/family/:id" element={<FamilyPerson />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {/* Phones: only on the main tabs. Tablets/computers: a sidebar on every page except the full-screen ones. */}
      {!FULL_SCREENS.some((p) => pathname.startsWith(p)) && <BottomNav onLog={() => openLog()} phoneHidden={!NAV_SCREENS.includes(pathname)} />}
      <InstallNudge />
      <LogFoodSheet />
      <AiConsentSheet />
      <ToastHost />
    </>
  )
}

function RecipeTranslator() {
  useRecipeTranslator()
  return null
}
