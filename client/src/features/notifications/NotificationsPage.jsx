import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Bell, CheckCheck, CircleAlert, CircleCheck, Mail, RefreshCw } from 'lucide-react'
import { apiRequest, errorMessage } from '../../app/api.js'
import './notifications.css'

const states = {
  preview: 'Preview only',
  off: 'Email off',
  queued: 'Email queued',
  sending: 'Sending',
  accepted: 'SMTP accepted',
  failed: 'Email failed',
  cancelled: 'Email cancelled',
}

export function NotificationsPage({ user, onUser }) {
  const { data, error, refresh, loading } = useOutletContext()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')

  // # Re-read the server's decision after every change, including failed verification attempts.
  async function change(action, body, success) {
    setBusy(true)
    setNotice('')
    setProblem('')
    try {
      await apiRequest('notifications/' + action, {
        method: ['code', 'confirm'].includes(action) ? 'POST' : 'PATCH',
        body,
      })
      setNotice(success)
    } catch (err) {
      if (err.code === 'SIGN_IN_REQUIRED') onUser(null)
      else setProblem(errorMessage(err))
    } finally {
      refresh()
      setBusy(false)
    }
  }

  return (
    <main className="monitors notices">
      <title>Notifications · PulseWatch</title>
      <div className="monitor-heading">
        <div>
          <h1>Notifications</h1>
          <p>
            <Bell size={16} />
            {data ? data.unread + ' unread' : 'Incident updates'}
          </p>
        </div>
        <button
          className="icon-action refresh"
          aria-label="Refresh notifications"
          disabled={loading}
          onClick={refresh}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {(problem || error) && <p role="alert">{problem || error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && loading && <p role="status">Loading notifications…</p>}
      {data && (
        <>
          <EmailSettings
            data={data}
            email={user.email}
            change={change}
            disabled={busy || loading}
          />
          <section className="monitor-panel">
            <div className="panel-heading">
              <h2>Latest alerts</h2>
              {data.unread > 0 && (
                <button
                  disabled={busy || loading}
                  onClick={() => change('read', {}, 'All notifications marked as read.')}
                >
                  <CheckCheck size={17} />
                  Mark all as read
                </button>
              )}
            </div>
            {data.notifications.length ? (
              <ol className="notice-list">
                {data.notifications.map((item) => (
                  <AlertRow key={item.id} item={item} />
                ))}
              </ol>
            ) : (
              <div className="notice-empty">
                <Bell size={24} />
                <h3>No alerts yet</h3>
                <p>Outages and recoveries will appear here.</p>
                <Link to="/monitors">View monitors</Link>
              </div>
            )}
          </section>
          <p className="incident-note">
            This inbox shows the latest 30 alerts.{' '}
            <Link to="/incidents">View incident history</Link>
          </p>
        </>
      )}
    </main>
  )
}

function EmailSettings({ data, email, change, disabled }) {
  const preview = data.mode === 'preview'
  const requestCode = () =>
    change('code', {}, 'Check your email for a six-digit code. It expires in 10 minutes.')
  function confirm(event) {
    event.preventDefault()
    const code = new FormData(event.currentTarget).get('code')
    change('confirm', { code }, 'Email verified. Alerts are on.')
  }
  return (
    <section className="monitor-panel email-settings">
      <div className="mail-symbol">
        <Mail size={21} />
      </div>
      <div>
        <h2>
          Email alerts <span>{preview ? 'Preview mode' : data.enabled ? 'On' : 'Off'}</span>
        </h2>
        {preview ? (
          <>
            <p>
              Emails stay in PulseWatch until SMTP is configured. You can preview each message
              below.
            </p>
            <Preview item={data.sample} label="View sample email" />
          </>
        ) : (
          <>
            <p>
              Send outage and recovery emails to <strong>{email}</strong>.
            </p>
            {!data.verified && data.awaitingCode && (
              <form onSubmit={confirm}>
                <label>
                  Verification code
                  <input
                    name="code"
                    autoComplete="one-time-code"
                    required
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    placeholder="6 digits"
                  />
                </label>
                <button className="primary" disabled={disabled}>
                  Verify and enable
                </button>
              </form>
            )}
          </>
        )}
      </div>
      {!preview &&
        (data.verified ? (
          <button
            className="notice-toggle"
            disabled={disabled}
            onClick={() =>
              change(
                'email',
                { enabled: !data.enabled },
                data.enabled ? 'Email alerts turned off.' : 'Email alerts turned on.',
              )
            }
          >
            {data.enabled ? 'Turn off' : 'Turn on'}
          </button>
        ) : (
          <button className="notice-toggle" disabled={disabled} onClick={requestCode}>
            {data.awaitingCode ? 'Resend code' : 'Send verification code'}
          </button>
        ))}
    </section>
  )
}

// # A paused monitor never produces a recovery message. Read status and
// email delivery status are separate so a failed send remains visible.
function AlertRow({ item }) {
  const down = item.event === 'opened'
  const Icon = down ? CircleAlert : CircleCheck
  return (
    <li className={item.readAt ? '' : 'unread'}>
      <Icon className={down ? 'notice-down' : 'notice-up'} size={21} />
      <div>
        <h3>
          {item.monitorName} {down ? 'is down' : 'recovered'}
          {!item.readAt && <span className="new-dot" aria-label="Unread" />}
        </h3>
        <p>
          {item.reason} ·{' '}
          <Link to={'/incidents?monitorId=' + item.monitorId}>Incident history</Link>
        </p>
        <Preview item={item} label="View email" />
      </div>
      <div className="notice-meta">
        <time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleString()}</time>
        <span>{states[item.deliveryState]}</span>
      </div>
    </li>
  )
}

function Preview({ item, label }) {
  return (
    <details>
      <summary>{label}</summary>
      <div className="mail-preview">
        <strong>{item.subject}</strong>
        <p>{item.text}</p>
      </div>
    </details>
  )
}
