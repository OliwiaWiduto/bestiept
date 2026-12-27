/**
 * Reminders. The phone gives us an address to send to; we keep it in push_subscriptions with her time zone,
 * and the send-reminders function (Supabase, every half hour) decides what to send. See supabase/push.sql.
 * - Website / home-screen app: web push (on iPhone only from the home screen, iOS 16.4+).
 * - iPhone app: Apple's own notifications. Saved in the same table, with the address written as "apns:<device token>".
 */
import { PushNotifications } from '@capacitor/push-notifications'
import { supabase } from './supabase'
import { isInstalled, isIos } from './install'
import { isNative } from './native'

// Public half of the sending key (safe to ship). The private half is a Supabase secret.
const VAPID_PUBLIC = 'BBJqm-NjzSiMICMhgWQ0JhLDQZBkyRkdqfJac94BAP0uEbvfa6HwhaoBrPEzrRDWijzeLQ6zl8vSM_clyySVMkE'

export const pushSupported = () => isNative() || (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)
/** iPhone in Safari (not the home-screen app): reminders need the app on the home screen first. */
export const needsInstallForPush = () => !isNative() && isIos() && !isInstalled()
export const pushPermission = (): NotificationPermission | 'unsupported' => (isNative() ? nativePerm : pushSupported() ? Notification.permission : 'unsupported')

const keyBytes = (b64: string) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

// ---- iPhone app -------------------------------------------------------------------------------------------------
let nativePerm: NotificationPermission = 'default'
const toPerm = (r: string): NotificationPermission => (r === 'granted' ? 'granted' : r === 'denied' ? 'denied' : 'default')
/** The address this phone is signed up with (empty = reminders off on this phone). */
const SAVED = 'bp-apns'
const savedToken = () => { try { return localStorage.getItem(SAVED) ?? '' } catch { return '' } }
const setSavedToken = (v: string) => { try { if (v) localStorage.setItem(SAVED, v); else localStorage.removeItem(SAVED) } catch { /* private mode */ } }

/** Read the phone's permission before the first screen shows, and again whenever she comes back (she may have changed it in Settings). */
export async function setupNativePush() {
  if (!isNative()) return
  const read = async () => { try { nativePerm = toPerm((await PushNotifications.checkPermissions()).receive) } catch { /* keep the last answer */ } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') read() })
  await read()
}

/** Tapping a reminder opens the screen it's about. */
export function onNativeReminderTap(open: (path?: string) => void): () => void {
  if (!isNative()) return () => {}
  const h = PushNotifications.addListener('pushNotificationActionPerformed', (a) => open(a.notification.data?.url))
  return () => { h.then((x) => x.remove()).catch(() => {}) }
}

/** Ask Apple for this phone's address. */
async function nativeToken(): Promise<string> {
  let got: (v: string) => void = () => {}, bad: (e: Error) => void = () => {}
  const wait = new Promise<string>((ok, no) => { got = ok; bad = no })
  wait.catch(() => {}) // handled by whoever awaits it below
  const timer = setTimeout(() => bad(new Error('No answer from Apple')), 15_000)
  const hs = await Promise.all([
    PushNotifications.addListener('registration', (r) => got(r.value)),
    PushNotifications.addListener('registrationError', (e) => bad(new Error(e.error))),
  ])
  try { await PushNotifications.register(); return await wait } finally { clearTimeout(timer); hs.forEach((h) => h.remove()) }
}
const saveNative = async (lang: string) => {
  const token = await nativeToken()
  const old = savedToken()
  if (old && old !== token) await supabase.from('push_subscriptions').delete().eq('endpoint', `apns:${old}`)
  await saveRow(`apns:${token}`, {}, lang)
  setSavedToken(token)
}

/** The Today card is offered once per phone in the app: someone who answered it on the website still gets asked here. */
const ASKED = 'bp-apns-asked'
export const nativeAsked = () => { try { return nativePerm === 'denied' || !!savedToken() || localStorage.getItem(ASKED) === '1' } catch { return true } }
export const setNativeAsked = () => { if (isNative()) try { localStorage.setItem(ASKED, '1') } catch { /* private mode */ } }

/** Signing out: this phone shouldn't get that person's reminders any more. */
export async function forgetNativeReminders() {
  if (!isNative()) return
  try { localStorage.removeItem(ASKED) } catch { /* private mode */ }
  const token = savedToken()
  if (!token) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', `apns:${token}`)
  setSavedToken('')
}
// -----------------------------------------------------------------------------------------------------------------

async function current(): Promise<PushSubscription | null> {
  if (isNative() || !pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Is this phone signed up for reminders? */
export async function remindersOn(): Promise<boolean> {
  return pushPermission() === 'granted' && (isNative() ? !!savedToken() : !!(await current()))
}

/** Must be called straight from a tap (phones only show the permission question then). */
export async function turnOnReminders(lang: string): Promise<'on' | 'denied' | 'unsupported' | 'failed'> {
  if (!pushSupported()) return 'unsupported'
  if (isNative()) {
    try {
      nativePerm = toPerm((await PushNotifications.requestPermissions()).receive)
      if (nativePerm !== 'granted') return 'denied'
      await saveNative(lang)
      return 'on'
    } catch (e) { console.error(e); return 'failed' }
  }
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'denied'
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) }))
    await save(sub, lang)
    return 'on'
  } catch (e) {
    console.error(e)
    return 'failed'
  }
}

const save = (sub: PushSubscription, lang: string) => saveRow(sub.endpoint, sub.toJSON().keys ?? {}, lang)

async function saveRow(endpoint: string, keys: Record<string, string>, lang: string) {
  const { data } = await supabase.auth.getUser()
  if (!data.user) return
  const { error } = await supabase.from('push_subscriptions').upsert({
    endpoint, user_id: data.user.id, keys, lang,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London', updated_at: new Date().toISOString(),
  }, { onConflict: 'endpoint' })
  if (error) throw error
}

/** Keep her time zone and language up to date (e.g. after travelling), once the app opens. */
export async function refreshReminders(lang: string) {
  try {
    if (pushPermission() !== 'granted') return
    if (isNative()) { if (savedToken()) await saveNative(lang); return }
    const sub = await current()
    if (sub) await save(sub, lang)
  } catch { /* not set up yet */ }
}

export async function turnOffReminders() {
  if (isNative()) { await forgetNativeReminders(); setNativeAsked(); return }
  const sub = await current()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}
