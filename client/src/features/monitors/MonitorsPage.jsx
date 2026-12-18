import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Archive,
  ChevronRight,
  CircleCheck,
  Clock3,
  Globe2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Brand } from '../health/ServicePanel.jsx'
import { useMonitors } from './useMonitors.js'
import { MonitorDialog } from './MonitorDialog.jsx'
import './monitors.css'

// # Keep the account and health pages reachable while the monitor list loads
export function MonitorsPage({ user, onUser }) {
  const model = useMonitors(onUser)
  return (
    <>
      <title>Monitors · PulseWatch</title>
      <div className="monitor-bar">
        <header>
          <Brand />
          <nav aria-label="Workspace">
            <Link to="/health">
              <Activity size={17} />
              Service health
            </Link>
            <Link to="/account" aria-label="Account settings" title="Account settings">
              <span className="avatar">{Array.from(user.name)[0].toUpperCase()}</span>
              <span className="account-name">{user.name}</span>
              <ChevronRight size={16} />
            </Link>
          </nav>
        </header>
      </div>
      <main className="monitors">
        {model.data ? (
          <Workspace model={model} />
        ) : (
          <>
            <h1>Monitors</h1>
            {model.problem ? (
              <div className="list-message">
                <p role="alert">{model.problem}</p>
                <button onClick={model.reload}>
                  <RefreshCw size={16} /> Try again
                </button>
              </div>
            ) : (
              <p className="list-message" role="status">
                Loading monitors…
              </p>
            )}
          </>
        )}
      </main>
    </>
  )
}

// # Filter locally. The API already limits this list to the current account.
function Workspace({ model }) {
  const {
    data: { targets, monitors },
    save,
    busy,
    feedback,
    setFeedback,
    reload,
  } = model
  const [filter, setFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState(null)
  const labels = new Map(targets.map(({ id, label }) => [id, label]))
  const available = targets.filter((target) => !monitors.some((m) => m.targetId === target.id))
  const enabled = monitors.filter((m) => m.enabled).length
  const counts = { All: monitors.length, Enabled: enabled, Paused: monitors.length - enabled }
  const rows = monitors.filter((m) => {
    const matches = filter === 'All' || (filter === 'Enabled') === m.enabled
    const text = [m.name, labels.get(m.targetId)].join(' ').toLowerCase()
    return matches && text.includes(search.trim().toLowerCase())
  })

  function resetFilters() {
    setFilter('All')
    setSearch('')
  }
  function show(action, monitor) {
    setFeedback(null)
    setDialog(action ? { action, monitor } : null)
  }
  async function submit(fields) {
    const messages = {
      add: 'Monitor created.',
      edit: 'Changes saved.',
      archive: 'Monitor archived.',
    }
    if (await save(dialog.monitor, fields, messages[dialog.action])) {
      if (dialog.action === 'add') resetFilters()
      setDialog(null)
    }
  }
  function toggle(monitor) {
    const message = monitor.enabled ? 'Monitor paused.' : 'Monitor resumed.'
    return save(monitor, { enabled: !monitor.enabled }, message)
  }
  const addButton = (
    <button className="primary" disabled={busy} onClick={() => show('add')}>
      <Plus size={19} />
      Add monitor
    </button>
  )

  return (
    <>
      <div className="monitor-heading">
        <h1>Monitors</h1>
        {monitors.length > 0 && available.length > 0 && addButton}
      </div>
      {!dialog && feedback && (
        <p
          role={feedback.error ? 'alert' : 'status'}
          className={feedback.error ? 'error' : 'success'}
        >
          {feedback.message}
        </p>
      )}
      {monitors.length === 0 ? (
        <section className="first-monitor">
          <div>
            <h2>{targets.length ? 'Add your first monitor' : 'No endpoints configured'}</h2>
            <p>
              {targets.length
                ? 'Choose an endpoint, give it a name and set how often PulseWatch should check it.'
                : 'Ask the server operator to configure an approved endpoint before adding a monitor.'}
            </p>
            {targets.length > 0 && addButton}
          </div>
          <SignalArt />
        </section>
      ) : (
        <>
          <div className="monitor-tools">
            <div role="group" aria-label="Filter monitors">
              {Object.entries(counts).map(([name, count]) => (
                <button
                  key={name}
                  aria-pressed={filter === name}
                  onClick={() => {
                    setFeedback(null)
                    setFilter(name)
                  }}
                >
                  {name} <span>{count}</span>
                </button>
              ))}
            </div>
            <div className="monitor-search">
              <div className="input-wrap">
                <Search size={17} />
                <input
                  aria-label="Search monitors"
                  type="search"
                  value={search}
                  placeholder="Search monitors"
                  onChange={(event) => {
                    setFeedback(null)
                    setSearch(event.target.value)
                  }}
                />
              </div>
              <button
                className="icon-action"
                title="Refresh monitors"
                aria-label="Refresh monitors"
                disabled={busy}
                onClick={() => {
                  setFeedback(null)
                  reload()
                }}
              >
                <RefreshCw size={17} />
              </button>
            </div>
          </div>
          {rows.length ? (
            <ul className="monitor-list" aria-label="Your monitors">
              {rows.map((monitor) => (
                <MonitorRow
                  key={monitor.id}
                  monitor={monitor}
                  label={labels.get(monitor.targetId)}
                  busy={busy}
                  show={show}
                  toggle={toggle}
                />
              ))}
            </ul>
          ) : (
            <div className="list-message">
              <p>No monitors match these filters.</p>
              <button onClick={resetFilters}>Clear filters</button>
            </div>
          )}
          {targets.length > 0 && !available.length && (
            <p className="catalog-note">
              <CircleCheck size={16} />
              All available endpoints have a monitor.
            </p>
          )}
        </>
      )}
      {targets.length > 0 && (
        <p className="schedule-note">
          Scheduled checks are coming next. Enabled monitors stay pending until their first result.
        </p>
      )}
      {dialog && (
        <MonitorDialog
          {...dialog}
          available={available}
          label={labels.get(dialog.monitor?.targetId)}
          busy={busy}
          error={feedback?.message}
          onSave={submit}
          onClose={() => show(null)}
        />
      )}
    </>
  )
}

// # Show configured state only. No inferred uptime or simulated check results.
function MonitorRow({ monitor, label, busy, show, toggle }) {
  const { name, enabled, intervalSec, status } = monitor
  const action = enabled ? 'Pause' : 'Resume'
  const ToggleIcon = enabled ? Pause : Play
  return (
    <li>
      <div className="monitor-name">
        <span>
          <Globe2 size={23} />
        </span>
        <div>
          <strong>{name}</strong>
          <p>{label ?? 'Endpoint unavailable'}</p>
        </div>
      </div>
      <span className="interval">
        <Clock3 size={16} />
        Every {intervalSec === 60 ? 'minute' : '5 minutes'}
      </span>
      <span className={`monitor-status ${status}`}>{status}</span>
      <div className="monitor-actions">
        <button
          disabled={busy || (!enabled && !label)}
          onClick={() => toggle(monitor)}
          aria-label={action + ' ' + name}
        >
          <ToggleIcon size={15} />
          {action}
        </button>
        <button
          className="icon-action"
          disabled={busy}
          title="Edit monitor"
          aria-label={'Edit ' + name}
          onClick={() => show('edit', monitor)}
        >
          <Pencil size={17} />
        </button>
        <button
          className="icon-action archive"
          disabled={busy}
          title="Archive monitor"
          aria-label={'Archive ' + name}
          onClick={() => show('archive', monitor)}
        >
          <Archive size={17} />
        </button>
      </div>
    </li>
  )
}

// # A decorative signal echoes the sign-in page, separate from measured data
function SignalArt() {
  return (
    <svg className="monitor-art" viewBox="0 0 480 320" aria-hidden="true" fill="none">
      <defs>
        <radialGradient id="signal-glow">
          <stop stopColor="#adff92" stopOpacity=".35" />
          <stop offset="1" stopColor="#83ffbd" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="248" cy="160" r="185" fill="url(#signal-glow)" />
      {Array.from({ length: 22 }, (_, i) => (
        <ellipse
          key={i}
          cx="248"
          cy="160"
          rx={64 + i * 5.8}
          ry={64 + i * 1.75}
          transform={`rotate(${i * 6 - 90} 248 160)`}
          stroke="#90f6be"
          strokeOpacity={0.55 - i * 0.016}
        />
      ))}
      <path
        d="M10 160H187L202 136L223 192L244 97L268 214L288 143L300 160H480"
        stroke="#c6ff91"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {[122, 374].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="160" r="14" stroke="#c6ff91" strokeOpacity=".6" />
          <circle cx={cx} cy="160" r="6" fill="#c6ff91" />
        </g>
      ))}
    </svg>
  )
}
