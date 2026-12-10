// Anmelden oder Konto erstellen (E-Mail + Passwort)
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { t, type Lang } from '../i18n'

export function Login({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const T = (k: Parameters<typeof t>[0]) => t(k, lang)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    if (!navigator.onLine) return setMessage(T('auth.offline'))
    if (password.length < 8) return setMessage(T('auth.short'))
    setBusy(true)
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMessage(error.message.includes('confirm') ? T('auth.checkMail') : T('auth.wrong'))
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { emailRedirectTo: window.location.origin + window.location.pathname },
      })
      if (error) setMessage(error.message)
      else if (!data.session) { setMessage(T('auth.checkMail')); setMode('signin') }
    }
    setBusy(false)
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-logo">
          <svg width="34" height="34" viewBox="0 0 20 20" fill="none" stroke="#fff" strokeWidth="1.5"><rect x="2" y="3" width="16" height="14" rx="1.5" /><line x1="10" y1="3" x2="10" y2="17" /><circle cx="10" cy="10" r="2.6" /></svg>
        </div>
        <h1>{t('app.title', lang)}</h1>
        <p className="hint">{mode === 'signin' ? T('auth.title') : T('auth.signup')}</p>
        <label className="field">{T('auth.email')}
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">{T('auth.password')}
          <input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {message && <p className="login-msg">{message}</p>}
        <button className="primary" disabled={busy}>{mode === 'signin' ? T('auth.signin') : T('auth.signup')}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setMessage(null) }}>
          {mode === 'signin' ? T('auth.toSignup') : T('auth.toSignin')}
        </button>
        <div className="lang center">
          {(['de', 'fr', 'en'] as Lang[]).map((l) => (
            <button type="button" key={l} className={'chip small' + (lang === l ? ' on' : '')} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
          ))}
        </div>
      </form>
    </div>
  )
}
