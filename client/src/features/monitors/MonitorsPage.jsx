import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Archive,
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Database,
  Globe2,
  Info,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { useMonitors } from './useMonitors.js'
import { MonitorDialog } from './MonitorDialog.jsx'
import { Overview } from './Overview.jsx'
import './monitors.css'

const fullDate = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
})
const shortDate = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

// # Both pages read the same API and share the monitor actions
export function MonitorsPage({ overview = false, onUser }) {
  const model = useMonitors(onUser)
  const title = overview ? 'Dashboard' : 'Monitors'
  return (
    <main className="monitors">
      <title>{title + ' · PulseWatch'}</title>
      {model.data ? (
        <MonitorWorkspace model={model} overview={overview} title={title} />
      ) : (
        <>
          <h1>{title}</h1>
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
  )
}

function MonitorWorkspace({ model, overview, title }) {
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
  const query = search.trim().toLowerCase()
  const rows = overview
    ? monitors.slice(0, 5)
    : monitors.filter((m) => {
        const matches = filter === 'All' || (filter === 'Enabled') === m.enabled
        return matches && [m.name, labels.get(m.targetId)].join(' ').toLowerCase().includes(query)
      })

  function changeFilters(nextFilter, nextSearch) {
    setFeedback(null)
    setFilter(nextFilter)
    setSearch(nextSearch)
  }

  function show(action, monitor, target) {
    setFeedback(null)
    setDialog(action ? { action, monitor, target } : null)
  }

  async function submit(fields) {
    const messages = {
      add: 'Monitor created.',
      edit: 'Changes saved.',
      archive: 'Monitor archived.',
    }
    if (await save(dialog.monitor, fields, messages[dialog.action])) {
      if (dialog.action === 'add') {
        setSearch('')
        setFilter('All')
      }
      setDialog(null)
    }
  }

  function toggle(monitor) {
    const message = monitor.enabled ? 'Monitor paused.' : 'Monitor resumed.'
    return save(monitor, { enabled: !monitor.enabled }, message)
  }

  return (
    <>
      <div className="monitor-heading">
        <div>
          <h1>{title}</h1>
          {overview ? (
            <p>
              <CalendarDays size={15} />
              {fullDate.format(new Date())}
            </p>
          ) : (
            <p>Manage your endpoints and check intervals.</p>
          )}
        </div>
        <div className="heading-actions">
          <button
            className="icon-action refresh"
            title="Refresh"
            aria-label={overview ? 'Refresh dashboard' : 'Refresh monitors'}
            disabled={busy}
            onClick={() => {
              setFeedback(null)
              reload()
            }}
          >
            <RefreshCw size={17} />
          </button>
          {available.length > 0 && (
            <button className="primary" disabled={busy} onClick={() => show('add')}>
              <Plus size={18} />
              Add monitor
            </button>
          )}
        </div>
      </div>

      {overview && <Overview counts={counts} />}
      {!dialog && feedback && (
        <div
          role={feedback.error ? 'alert' : 'status'}
          className={'monitor-feedback' + (feedback.error ? ' failed' : '')}
        >
          {feedback.error ? <Info size={17} /> : <Check size={17} />}
          {feedback.message}
          <button aria-label="Dismiss" onClick={() => setFeedback(null)}>
            <X size={16} />
          </button>
        </div>
      )}

      {monitors.length === 0 ? (
        <EndpointList available={available} show={show} />
      ) : (
        <section className="monitor-panel">
          {overview ? (
            <div className="panel-heading">
              <h2>{monitors.length > 5 ? 'Recent monitors' : 'Your monitors'}</h2>
              <Link to="/monitors">
                View all <ArrowRight size={16} />
              </Link>
            </div>
          ) : (
            <div className="monitor-tools">
              <div role="group" aria-label="Filter monitors">
                {Object.entries(counts).map(([name, count]) => (
                  <button
                    key={name}
                    aria-pressed={filter === name}
                    onClick={() => changeFilters(name, search)}
                  >
                    {name} <span>{count}</span>
                  </button>
                ))}
              </div>
              <div className="input-wrap">
                <Search size={17} />
                <input
                  aria-label="Search monitors"
                  type="search"
                  value={search}
                  placeholder="Search monitors"
                  onChange={(event) => changeFilters(filter, event.target.value)}
                />
              </div>
            </div>
          )}
          {rows.length ? (
            <table className="monitor-table" aria-label="Your monitors">
              <thead>
                <tr>
                  <th>Monitor</th>
                  <th>Status</th>
                  <th>Interval</th>
                  <th className="created">Added</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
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
              </tbody>
            </table>
          ) : (
            <div className="list-message">
              <p>No monitors match these filters.</p>
              <button onClick={() => changeFilters('All', '')}>Clear filters</button>
            </div>
          )}
          {!overview && targets.length > 0 && !available.length && (
            <p className="catalog-note">
              <Check size={16} />
              All available endpoints have a monitor.
            </p>
          )}
        </section>
      )}
      {monitors.some((m) => m.status === 'pending') && (
        <p className="schedule-note">
          <Info size={15} />
          Scheduled checks are not running yet. Pending monitors have no results.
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

// # Only local development endpoints have known types. Other approved endpoints use a globe.
function EndpointIcon({ id }) {
  const Icon = id === 'local-api' ? Activity : id === 'local-database' ? Database : Globe2
  return (
    <span className={'endpoint-icon' + (id === 'local-database' ? ' storage' : '')}>
      <Icon size={20} />
    </span>
  )
}

// # Start with real endpoint choices even when this account has no monitor history
function EndpointList({ available, show }) {
  if (!available.length)
    return (
      <section className="monitor-panel list-message">
        <h2>No endpoints configured</h2>
        <p>Ask the server operator to configure an approved endpoint.</p>
      </section>
    )
  return (
    <section className="monitor-panel">
      <div className="panel-heading">
        <div>
          <h2>Available endpoints</h2>
          <p>Choose an endpoint to set up your first monitor.</p>
        </div>
      </div>
      <ul className="endpoints">
        {available.map((target) => (
          <li key={target.id}>
            <EndpointIcon id={target.id} />
            <strong>{target.label}</strong>
            <button
              onClick={() => show('add', null, target)}
              aria-label={'Monitor ' + target.label}
            >
              <Plus size={16} />
              Monitor
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// # Render only saved data. Pausing a monitor does not indicate an outage.
function MonitorRow({ monitor, label, busy, show, toggle }) {
  const { name, enabled, intervalSec, status, createdAt, targetId } = monitor
  const action = enabled ? 'Pause' : 'Resume'
  const ToggleIcon = enabled ? Pause : Play
  return (
    <tr>
      <th scope="row">
        <div className="monitor-name">
          <EndpointIcon id={targetId} />
          <div>
            <strong>{name}</strong>
            <p>{label ?? 'Endpoint unavailable'}</p>
          </div>
        </div>
      </th>
      <td>
        <span className={`monitor-status ${status}`}>{status}</span>
      </td>
      <td>
        <span className="interval">
          <Clock3 size={15} />
          {intervalSec === 60 ? '1 min' : '5 min'}
        </span>
      </td>
      <td className="created">
        <time dateTime={createdAt}>{shortDate.format(new Date(createdAt))}</time>
      </td>
      <td>
        <div className="monitor-actions">
          <button
            className="icon-action"
            title={action + ' monitor'}
            disabled={busy || (!enabled && !label)}
            onClick={() => toggle(monitor)}
            aria-label={action + ' ' + name}
          >
            <ToggleIcon size={16} />
          </button>
          <button
            className="icon-action"
            disabled={busy}
            title="Edit monitor"
            aria-label={'Edit ' + name}
            onClick={() => show('edit', monitor)}
          >
            <Pencil size={16} />
          </button>
          <button
            className="icon-action archive"
            disabled={busy}
            title="Archive monitor"
            aria-label={'Archive ' + name}
            onClick={() => show('archive', monitor)}
          >
            <Archive size={16} />
          </button>
        </div>
      </td>
    </tr>
  )
}
