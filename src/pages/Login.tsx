import { useState } from 'react'
import type { FormEvent } from 'react'
import LanguagePicker from '../components/LanguagePicker'
import { fromApi, t } from '../i18n'

type LoginProps = {
  error: string | null // shown when the server can't be reached
  onSignedIn: () => Promise<void>
}

function Login({ error, onSignedIn }: LoginProps) {
  const [loginError, setLoginError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    setIsSending(true)
    setLoginError(null)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      })

      if (response.ok) {
        await onSignedIn()
      } else if (response.status === 401) {
        setLoginError(fromApi((await response.json()).detail))
      } else {
        setLoginError(t('Could not sign in right now. Try again later.'))
      }
    } catch {
      setLoginError(t('Could not reach the server.'))
    }
    setIsSending(false)
  }

  const message = loginError ?? error

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>Atlas</h1>

        <div className="form-field">
          <label htmlFor="login-email">{t('Email')}</label>
          <input id="login-email" name="email" type="email" autoComplete="username" required autoFocus />
        </div>

        <div className="form-field">
          <label htmlFor="login-password">{t('Password')}</label>
          <input id="login-password" name="password" type="password" autoComplete="current-password" required />
        </div>

        {message && <p className="login-error" role="alert">{message}</p>}

        <button type="submit" disabled={isSending}>{isSending ? t('Signing in...') : t('Sign in')}</button>

        <LanguagePicker />
      </form>
    </main>
  )
}

export default Login
