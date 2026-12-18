import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Field, NameField, PasswordField } from './Fields.jsx'
import { useAccountForm } from './useAccountForm.js'
import { ServicePanel } from '../health/ServicePanel.jsx'

// # Use the same credentials form for account creation and returning users
export function AuthPage({ register = false, onUser }) {
  const { pending, notice, fields, submit, clearFeedback } = useAccountForm(onUser)
  const action = register ? 'Create account' : 'Sign in'
  function handleSubmit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    submit(register ? 'register' : 'login', 'POST', values)
  }

  return (
    <main className="auth-layout">
      <title>{`${action} · PulseWatch`}</title>
      <ServicePanel />
      <div className="form-pane">
        <div className="auth-box">
          <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
          <p className="intro">
            {register ? 'Get started with PulseWatch.' : 'Sign in to your PulseWatch account.'}
          </p>
          <form onSubmit={handleSubmit} onInput={clearFeedback} aria-busy={pending}>
            {register && <NameField error={fields.name} />}
            <Field
              name="email"
              type="email"
              label="Email address"
              placeholder="you@company.com"
              maxLength={254}
              autoComplete="username"
              error={fields.email}
            />
            <PasswordField isNew={register} error={fields.password} />
            {notice && (
              <p className="error" role="alert">
                {notice.message}
              </p>
            )}
            <button className="primary" disabled={pending}>
              {pending ? 'Please wait…' : action} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>
          <p className="alternate">
            {register ? 'Already have an account?' : 'New to PulseWatch?'}{' '}
            <Link to={register ? '/login' : '/register'}>
              {register ? 'Sign in' : 'Create account'}
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}
