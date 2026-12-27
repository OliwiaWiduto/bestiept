/**
 * Apple's rule for the iPhone app (App Review 5.1.2(i)): ask before her photos or words go to an outside AI service.
 * She's asked the first time she uses one of those features; Settings can take the yes back. The website is unchanged.
 */
import { create } from 'zustand'
import { isNative } from './native'

const KEY = 'bp-ai-ok'
const read = () => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }

type Consent = { ok: boolean; ask: null | ((yes: boolean) => void); set: (ok: boolean) => void }
export const useAiConsent = create<Consent>()((set) => ({
  ok: read(),
  ask: null,
  set: (ok) => { try { if (ok) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY) } catch { /* private mode */ } set({ ok }) },
}))

/** True if it's fine to send this. Shows the question if she hasn't said yes yet. */
export function aiAllowed(): Promise<boolean> {
  const { ok, ask, set } = useAiConsent.getState()
  if (!isNative() || ok) return Promise.resolve(true)
  ask?.(false)
  return new Promise((done) => useAiConsent.setState({ ask: (yes) => { useAiConsent.setState({ ask: null }); if (yes) set(true); done(yes) } }))
}
