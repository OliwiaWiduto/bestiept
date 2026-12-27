import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n'
import { webOrigin } from '../lib/native'

type Mode = 'signUp' | 'signIn' | 'forgot' | 'newPassword'

export default function Auth({ recovery = false, onDone }: { recovery?: boolean; onDone?: () => void }) {
  const t = useT()
  const [mode, setMode] = useState<Mode>(recovery ? 'newPassword' : 'signUp')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      if (mode === 'signUp') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: webOrigin() } })
        if (error) throw error
        if (data.user && data.user.identities?.length === 0) { setMode('signIn'); setPassword(''); setMsg({ kind: 'info', text: t('accountExists') }) }
        else if (!data.session) setMsg({ kind: 'info', text: t('checkEmail') })
      } else if (mode === 'signIn') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: webOrigin() })
        if (error) throw error
        setMsg({ kind: 'info', text: t('resetSent') })
      } else {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        onDone?.()
      }
    } catch (err) {
      const m = String((err as Error).message || '')
      if (mode === 'signUp' && /already registered|already exists/i.test(m)) { setMode('signIn'); setPassword(''); setMsg({ kind: 'info', text: t('accountExists') }) }
      else setMsg({ kind: 'error', text: t('authError') })
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'signUp' ? t('signUp') : mode === 'signIn' ? t('signIn') : mode === 'forgot' ? t('forgot') : t('newPassword')
  const pwValid = password.length >= 8

  return (
    <main className="screen no-nav narrow auth" style={{ minHeight: '100dvh', paddingTop: 'calc(env(safe-area-inset-top) + 48px)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 150px)' }}>
      {/* Tablets and computers: Bestie pick dishes scattered around the edges (hidden on phones) */}
      <div className="auth-art" aria-hidden="true">
        {AUTH_ART.map(([id, x, y, size, rot]) => <img key={id} src={`/icons/bp/bp-${id}.webp`} alt="" style={{ left: x, top: y, width: size, rotate: `${rot}deg` }} />)}
      </div>
      <img src="/pwa-192.png" alt="" style={{ width: 80, height: 80, borderRadius: 20 }} />
      <h1 className="display" style={{ fontSize: 40, lineHeight: '42px' }}>{t('authTitle')}</h1>
      <p className="muted" style={{ margin: 0 }}>{t('authSub')}</p>

      <form className="card stack" style={{ gap: 14, marginTop: 8 }} onSubmit={submit}>
        <h2 className="heading">{title}</h2>
        {mode !== 'newPassword' && (
          <label className="field"><span>{t('email')}</span>
            <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode !== 'forgot' && (
          <label className="field"><span>{t('password')}</span>
            <input className="input" type="password" autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
            {mode !== 'signIn' && <span className="caption">{t('passwordHint')}</span>}
          </label>
        )}
        {msg && <p role={msg.kind === 'error' ? 'alert' : 'status'} className="small" style={{ margin: 0, color: msg.kind === 'error' ? 'var(--cherry)' : 'var(--green)', fontWeight: 600 }}>{msg.text}</p>}
        <button className="btn primary block" disabled={busy || !email.includes('@') && mode !== 'newPassword' || (mode !== 'forgot' && !pwValid)}>{title}</button>
      </form>

      {mode !== 'newPassword' && (
        <div className="stack" style={{ alignItems: 'center', gap: 4 }}>
          {mode !== 'signIn' && <button className="btn ghost small" style={{ border: 'none' }} onClick={() => { setMode('signIn'); setMsg(null) }}>{t('haveAccount')}</button>}
          {mode !== 'signUp' && <button className="btn ghost small" style={{ border: 'none' }} onClick={() => { setMode('signUp'); setMsg(null) }}>{t('noAccount')}</button>}
          {mode === 'signIn' && <button className="btn ghost small" style={{ border: 'none', color: 'var(--ink-muted)' }} onClick={() => { setMode('forgot'); setMsg(null) }}>{t('forgot')}</button>}
        </div>
      )}
    </main>
  )
}

// [dish, left, top, width, rotation]: kept to the sides so they never sit under the form.
const AUTH_ART: [string, string, string, number, number][] = [
  ['choc-oats', '6%', '8%', 150, -8],
  ['iced-latte', '22%', '30%', 110, 10],
  ['cottage-pancakes', '4%', '46%', 170, 6],
  ['salmon-bagel', '19%', '70%', 140, -10],
  ['berry-bowl', '3%', '80%', 120, 12],
  ['eggs-avo', '78%', '6%', 160, 9],
  ['banana-muffins', '88%', '28%', 120, -6],
  ['beef-tacos', '74%', '42%', 150, -12],
  ['halloumi-lentils', '86%', '62%', 150, 8],
  ['hot-chocolate', '72%', '78%', 120, -4],
]
