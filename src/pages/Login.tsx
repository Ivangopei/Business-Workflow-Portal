import { useState } from 'react'
import type { FormEvent } from 'react'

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
        setLoginError((await response.json()).detail)
      } else {
        setLoginError('Could not sign in right now. Try again later.')
      }
    } catch {
      setLoginError('Could not reach the server.')
    }
    setIsSending(false)
  }

  const message = loginError ?? error

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>Atlas</h1>

        <div className="form-field">
          <label htmlFor="login-email">Email</label>
          <input id="login-email" name="email" type="email" autoComplete="username" required autoFocus />
        </div>

        <div className="form-field">
          <label htmlFor="login-password">Password</label>
          <input id="login-password" name="password" type="password" autoComplete="current-password" required />
        </div>

        {message && <p className="login-error" role="alert">{message}</p>}

        <button type="submit" disabled={isSending}>{isSending ? 'Signing in...' : 'Sign in'}</button>
      </form>
    </main>
  )
}

export default Login
