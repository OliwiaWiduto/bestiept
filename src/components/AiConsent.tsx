import { useAiConsent } from '../lib/aiConsent'
import { isNative } from '../lib/native'
import { useT } from '../i18n'
import { Icon, Sheet } from './ui'

/** The question before the first photo, voice note or recipe goes to the AI (iPhone app only). */
export function AiConsentSheet() {
  const t = useT()
  const ask = useAiConsent((s) => s.ask)
  if (!ask) return null
  return (
    <div className="over-all">
      <Sheet open onClose={() => ask(false)} title={t('aiAskTitle')}>
        <p style={{ margin: 0 }}>{t('aiAskBody')}</p>
        <p className="small muted" style={{ margin: 0 }}>{t('aiAskNot')}</p>
        <button className="btn primary block" onClick={() => ask(true)}><Icon name="sparkle" size={18} />{t('aiAskYes')}</button>
        <button className="btn ghost block" style={{ border: 'none' }} onClick={() => ask(false)}>{t('notNow')}</button>
      </Sheet>
    </div>
  )
}

/** Settings (iPhone app only): take the yes back. Apple asks for a way to do this. */
export function AiConsentSetting() {
  const t = useT()
  const { ok, set } = useAiConsent()
  if (!isNative()) return null
  return (
    <section className="card stack" style={{ gap: 8 }}>
      <button className="switch-row" role="switch" aria-checked={ok} onClick={() => set(!ok)}>
        <span className="grow stack" style={{ gap: 0 }}><h2 className="heading">{t('aiSetting')}</h2><span className="small muted">{t('aiSettingHint')}</span></span>
        <span className="switch" aria-hidden><span /></span>
      </button>
    </section>
  )
}
