import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Clock3, RefreshCw, CheckCircle2, CircleX, CircleMinus } from 'lucide-react'
import { apiRequest, errorMessage } from '../../app/api.js'
import { ResponseChart } from './ResponseChart.jsx'
import './analytics.css'

const ranges = { '1h': '1 hour', '24h': '24 hours', '7d': '7 days' }
const ms = (value) => (value == null ? 'No data' : value + ' ms')
const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' })
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

// # Keep the selected window in the link. Reset the report on navigation so a
// slow request can never put a previous monitor's results under a new title.
export function AnalyticsPage({ onUser }) {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const range = Object.hasOwn(ranges, params.get('range')) ? params.get('range') : '24h'
  return (
    <main className="monitors analytics">
      <Link to="/monitors" className="analytics-back">
        <ArrowLeft size={16} />
        Monitors
      </Link>
      <Report
        key={id + ':' + range}
        id={id}
        range={range}
        onUser={onUser}
        changeRange={(next) => setParams({ range: next })}
      />
    </main>
  )
}

function Report({ id, range, onUser, changeRange }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const [loading, setLoading] = useState(true)
  const refresh = () => {
    setLoading(true)
    retry((n) => n + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let busy = false
    async function load() {
      if (busy || document.hidden) return
      busy = true
      try {
        if (!/^[a-f0-9]{24}$/i.test(id)) {
          setError('Invalid monitor ID.')
          return
        }
        const report = await apiRequest('monitors/' + id + '/checks?range=' + range, { signal })
        if (!signal.aborted) {
          setData(report)
          setError('')
        }
      } catch (err) {
        if (signal.aborted) return
        if (err.code === 'SIGN_IN_REQUIRED') onUser(null)
        if (err.code === 'NOT_FOUND') setData(null)
        setError(errorMessage(err))
      } finally {
        busy = false
        if (!signal.aborted) setLoading(false)
      }
    }
    load()
    const timer = setInterval(load, 15000)
    document.addEventListener('visibilitychange', load)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [id, range, onUser, attempt])

  if (!data)
    return (
      <section className="monitor-panel list-message">
        <h1>Monitor analytics</h1>
        {loading ? (
          <p role="status">Loading checks…</p>
        ) : (
          <>
            <p role="alert">{error}</p>
            <button onClick={refresh}>Try again</button>
          </>
        )}
      </section>
    )
  const { monitor, analytics: a, checks } = data
  const completed = a.success + a.failure
  return (
    <>
      <title>{monitor.name + ' · PulseWatch'}</title>
      <div className="report-heading">
        <div>
          <div className="report-name">
            <h1>{monitor.name}</h1>
            <span className={'monitor-status ' + monitor.status}>{monitor.status}</span>
          </div>
          <p>
            <Clock3 size={15} /> Every {monitor.intervalSec / 60} min · Updated {time.format(a.end)}
          </p>
        </div>
        <div className="report-actions">
          <div role="group" aria-label="Time range">
            {Object.entries(ranges).map(([key, label]) => (
              <button key={key} aria-pressed={key === range} onClick={() => changeRange(key)}>
                {label}
              </button>
            ))}
          </div>
          <button
            className="icon-action refresh"
            onClick={refresh}
            disabled={loading}
            aria-label="Refresh analytics"
          >
            <RefreshCw size={17} />
          </button>
        </div>
      </div>
      {error && <p role="alert">{error} Showing the last saved report.</p>}
      <section className="monitor-panel report-panel" aria-label="Uptime analytics">
        <dl className="report-metrics">
          <div>
            <dt>Check success</dt>
            <dd>
              {a.successRate == null ? 'No data' : a.successRate + '%'}
              <small>
                {a.success.toLocaleString()} of {completed.toLocaleString()} completed
              </small>
            </dd>
          </div>
          <div>
            <dt>Avg. response</dt>
            <dd>
              {ms(a.averageMs)}
              <small>Successful checks</small>
            </dd>
          </div>
          <div>
            <dt>95th percentile</dt>
            <dd>
              {ms(a.p95Ms)}
              <small>Response time</small>
            </dd>
          </div>
          <div>
            <dt>Failed checks</dt>
            <dd>
              {a.failure.toLocaleString()}
              <small>{a.missed.toLocaleString()} missed · excluded</small>
            </dd>
          </div>
        </dl>
        <ResponseChart report={a} />
      </section>
      <RecentChecks checks={checks} />
    </>
  )
}

// # Keep the original status and reason visible, including failures without HTTP headers.
const outcomes = {
  success: ['Success', CheckCircle2],
  failure: ['Failed', CircleX],
  missed: ['Missed', CircleMinus],
}
function RecentChecks({ checks }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <section className="monitor-panel recent">
      <div className="panel-heading">
        <h2>Recent checks</h2>
        {checks.length > 5 && (
          <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            {expanded ? 'Show fewer' : 'Show all ' + checks.length}
          </button>
        )}
      </div>
      {!checks.length ? (
        <p className="list-message">No checks recorded in this period.</p>
      ) : (
        <table aria-label="Recent checks">
          <thead>
            <tr>
              <th>Checked at</th>
              <th>Outcome</th>
              <th>Result</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {checks.slice(0, expanded ? 20 : 5).map((check) => {
              const at = new Date(check.checkedAt)
              const [label, Icon] = outcomes[check.outcome]
              return (
                <tr key={check.scheduledAt}>
                  <td>
                    <time dateTime={check.checkedAt}>
                      {date.format(at)} <span>{time.format(at)}</span>
                    </time>
                  </td>
                  <td>
                    <span className={'result ' + check.outcome}>
                      <Icon size={15} />
                      {label}
                    </span>
                  </td>
                  <td>
                    {check.httpStatus ? 'HTTP ' + check.httpStatus : (check.errorCode ?? '—')}
                  </td>
                  <td>{check.latencyMs == null ? '—' : ms(check.latencyMs)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
