import { useState, type FormEvent } from 'react'
import { loginUser, registerUser, startGuestSession, type AuthSessionResponse } from '../services/api'
import './AuthModal.css'

type AuthMode = 'login' | 'register'
type AccountType = 'personal' | 'professional'

interface AuthModalProps {
  onClose: () => void
  onAuthenticated?: (session: AuthSessionResponse) => void
}

function AuthModal({ onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [accountType, setAccountType] = useState<AccountType>('personal')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const session =
        mode === 'login'
          ? await loginUser({ email, password })
          : await registerUser({ email, password, name: fullName, accountType })
      onAuthenticated?.(session)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  async function handleGuest() {
    setError('')
    setBusy(true)
    try {
      const session = await startGuestSession()
      onAuthenticated?.(session)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start guest session.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="auth-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <div className="modal-header">
          <div className="modal-brand">
            <div className="auth-logo">S</div>
            <span>SimuForge</span>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close authentication">
            ×
          </button>
        </div>

        <div className="modal-heading">
          <h2 id="auth-title">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p>{mode === 'login' ? 'Sign in to access your saved prototypes.' : 'Register for unlimited AI prototypes and persistent projects.'}</p>
        </div>

        <div className="auth-tabs">
          <button
            type="button"
            className={mode === 'login' ? 'selected' : ''}
            onClick={() => { setMode('login'); setError('') }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'selected' : ''}
            onClick={() => { setMode('register'); setError('') }}
          >
            Register
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          {mode === 'register' && (
            <div className="auth-field">
              <label htmlFor="fullName">Full Name</label>
              <input
                id="fullName"
                name="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                autoComplete="name"
                required
              />
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </div>

          {mode === 'register' && (
            <div className="auth-field">
              <label>Account Type</label>
              <div className="account-options">
                <button
                  type="button"
                  className={accountType === 'personal' ? 'account-option selected' : 'account-option'}
                  onClick={() => setAccountType('personal')}
                >
                  Personal
                </button>
                <button
                  type="button"
                  className={accountType === 'professional' ? 'account-option selected' : 'account-option'}
                  onClick={() => setAccountType('professional')}
                >
                  Professional
                </button>
              </div>
            </div>
          )}

          <button type="submit" className="auth-submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>

          <button
            type="button"
            className="auth-submit"
            style={{ marginTop: 8, background: '#1e293b', border: '1px solid #334155' }}
            disabled={busy}
            onClick={() => void handleGuest()}
          >
            Continue as Guest (2 AI generations)
          </button>

          {error && (
            <p className="auth-message" role="alert" style={{ color: '#f87171' }}>
              {error}
            </p>
          )}
        </form>

        <p className="auth-switch">
          {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}
          <button
            type="button"
            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}
          >
            {mode === 'login' ? 'Register' : 'Sign In'}
          </button>
        </p>
      </div>
    </div>
  )
}

export default AuthModal
