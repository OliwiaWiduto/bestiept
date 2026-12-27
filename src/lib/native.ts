/**
 * The iPhone app is this same app inside a native shell (Capacitor, see ios/). Everything that has to behave
 * differently there goes through this file; on the website every function falls back to what the browser does.
 */
import { Capacitor } from '@capacitor/core'
import { App as NativeApp } from '@capacitor/app'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { KeepAwake } from '@capacitor-community/keep-awake'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export const isNative = () => Capacitor.isNativePlatform()

/** Where links in our emails (confirm, new password) should open. Inside the app the page's own address isn't a real website. */
const WEB = 'https://bestiept.vercel.app'
export const webOrigin = () => (isNative() ? WEB : window.location.origin)

/** A little tap, a "goal!" buzz, or the timer alarm. (iPhones only vibrate in the app, never on the website.) */
export function vibrate(kind: 'tap' | 'goal' | 'alarm', pattern: number | number[]) {
  try {
    if (!isNative()) { navigator.vibrate?.(pattern); return }
    const go = kind === 'tap' ? Haptics.impact({ style: ImpactStyle.Light }) : kind === 'goal' ? Haptics.notification({ type: NotificationType.Success }) : Haptics.vibrate({ duration: 800 })
    go.catch(() => {})
  } catch { /* no vibration */ }
}

/** Keep the screen on (cooking mode). Returns the function that lets it sleep again. */
export function stayAwake(): () => void {
  if (isNative()) {
    KeepAwake.keepAwake().catch(() => {})
    return () => { KeepAwake.allowSleep().catch(() => {}) }
  }
  let lock: WakeLockSentinel | null = null
  let done = false
  const req = async () => {
    try { const l = await navigator.wakeLock?.request('screen'); if (done) l?.release().catch(() => {}); else lock = l ?? null } catch { /* not supported */ }
  }
  req()
  const vis = () => { if (document.visibilityState === 'visible') req() }
  document.addEventListener('visibilitychange', vis)
  return () => { done = true; document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}) }
}

/** The iPhone share sheet with a picture and a message. */
export async function shareImageNative(file: File, text: string): Promise<'shared' | 'cancelled'> {
  const data = await new Promise<string>((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1])
    r.onerror = () => no(r.error)
    r.readAsDataURL(file)
  })
  const { uri } = await Filesystem.writeFile({ path: file.name, data, directory: Directory.Cache })
  try { await Share.share({ text, files: [uri] }); return 'shared' } catch (e) {
    if (/cancel/i.test((e as Error)?.message ?? '')) return 'cancelled'
    throw e
  }
}

/** The app is on screen and ready: take the launch picture away. */
export const appReady = () => { if (isNative()) SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {}) }

/** The clock and battery sit on top of our page, so they go white on dark screens (cooking, voice, recap) and dark on light ones. */
function topIsDark(): boolean {
  // Scrolled down an ordinary page: the clock sits on our own strip (see .native in theme.css), whatever passes underneath.
  if (window.scrollY > 8 && document.body.style.position !== 'fixed' && !document.querySelector('.wk, .voice')) return !!document.querySelector('.cooking')
  let el: Element | null = document.elementFromPoint(24, 6)
  while (el) {
    const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number)
    if (m && m.length >= 3 && (m[3] ?? 1) > 0.5) return 0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2] < 140
    el = el.parentElement
  }
  return false
}

export async function setupNative() {
  if (!isNative()) return
  document.documentElement.classList.add('native')
  setTimeout(appReady, 6000) // never leave her on the launch picture, whatever happens

  let dark: boolean | null = null, timer = 0
  const check = () => {
    const now = topIsDark()
    if (now !== dark) { dark = now; StatusBar.setStyle({ style: now ? Style.Dark : Style.Light }).catch(() => {}) }
    // Once the page scrolls, a strip behind the clock keeps the text underneath from showing through.
    if (document.body.style.position !== 'fixed') document.documentElement.classList.toggle('scrolled', window.scrollY > 8)
  }
  const soon = () => { clearTimeout(timer); timer = window.setTimeout(() => { check(); timer = window.setTimeout(check, 500) }, 60) }
  new MutationObserver(soon).observe(document.getElementById('root')!, { childList: true, subtree: true })
  window.addEventListener('scroll', soon, { passive: true })
  window.addEventListener('click', soon)
  NativeApp.addListener('resume', soon)
  soon()
}
