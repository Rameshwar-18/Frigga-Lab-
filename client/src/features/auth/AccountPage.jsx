import { useState } from 'react'
import { KeyRound, LogOut, UserRound } from 'lucide-react'
import { NameField, PasswordField } from './Fields.jsx'
import { useAccountForm } from './useAccountForm.js'

// # Account settings never send an account ID or editable email to the API
export function AccountPage({ user, onUser }) {
  const [security, setSecurity] = useState(false)
  const { submit, pending, notice, fields, clearFeedback } = useAccountForm(onUser)

  function changeSection(showPasswordForm) {
    clearFeedback()
    setSecurity(showPasswordForm)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const saved = await submit(
      security ? 'password' : 'me',
      'PATCH',
      values,
      security ? 'Password changed. Other sessions have been signed out.' : 'Display name saved.',
    )
    if (saved && security) form.reset()
  }

  return (
    <main className="settings">
      <title>Account settings · PulseWatch</title>
      <h1>Account settings</h1>
      <div className="identity">
        <span className="avatar" aria-hidden="true">
          {Array.from(user.name)[0].toUpperCase()}
        </span>
        <div>
          <strong>{user.name}</strong>
          <p>{user.email}</p>
        </div>
      </div>
      <div className="settings-actions">
        <button aria-pressed={!security} disabled={pending} onClick={() => changeSection(false)}>
          <UserRound size={16} /> Profile
        </button>
        <button aria-pressed={security} disabled={pending} onClick={() => changeSection(true)}>
          <KeyRound size={16} /> Password
        </button>
      </div>
      <form
        key={String(security)}
        onSubmit={handleSubmit}
        onInput={clearFeedback}
        aria-busy={pending}
      >
        {security ? (
          <>
            <PasswordField
              name="currentPassword"
              label="Current password"
              error={fields.currentPassword}
            />
            <PasswordField
              name="newPassword"
              label="New password"
              isNew
              error={fields.newPassword}
            />
            <p className="hint">Changing your password signs you out on other devices.</p>
          </>
        ) : (
          <NameField key={user.name} value={user.name} error={fields.name} />
        )}
        {notice && (
          <p className={notice.error ? 'error' : 'success'} role="status">
            {notice.message}
          </p>
        )}
        <button className="primary" disabled={pending}>
          {pending ? 'Please wait…' : security ? 'Change password' : 'Save changes'}
        </button>
      </form>
      <button className="logout" disabled={pending} onClick={() => submit('logout', 'POST')}>
        <LogOut size={16} /> Sign out
      </button>
    </main>
  )
}
