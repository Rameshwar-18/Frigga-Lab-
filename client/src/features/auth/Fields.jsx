import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'

// # Keep a visible label and associate any validation error with its field
export function Field({ name, label, error, hint, type = 'text', ...props }) {
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  const Icon = password ? LockKeyhole : type === 'email' ? Mail : UserRound
  const descriptionId = name + '-message'
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <div className="input-wrap">
        <Icon size={18} aria-hidden="true" />
        <input
          {...props}
          type={password && visible ? 'text' : type}
          name={name}
          id={name}
          required
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? descriptionId : undefined}
        />
        {password && (
          <button
            type="button"
            className="reveal"
            onClick={() => setVisible(!visible)}
            aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {(error || hint) && (
        <span
          className={error ? 'error' : 'hint'}
          id={descriptionId}
          role={error ? 'alert' : undefined}
        >
          {error || hint}
        </span>
      )}
    </div>
  )
}

export function NameField({ value, error }) {
  return (
    <Field
      name="name"
      label="Display name"
      autoComplete="nickname"
      defaultValue={value}
      placeholder="Your name"
      maxLength={80}
      error={error}
    />
  )
}

export function PasswordField({ name = 'password', label = 'Password', isNew, error }) {
  return (
    <Field
      name={name}
      label={label}
      type="password"
      error={error}
      autoComplete={isNew ? 'new-password' : 'current-password'}
      placeholder={isNew ? 'Create a password' : 'Enter your password'}
      minLength={isNew ? 15 : 1}
      maxLength={128}
      hint={isNew ? 'Use 15–128 characters. A passphrase works well.' : undefined}
    />
  )
}
