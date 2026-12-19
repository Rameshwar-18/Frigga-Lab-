import { Activity, CheckCircle2, AlertTriangle, CircleHelp, CircleX, RefreshCw } from 'lucide-react'
import { useReport } from '../../app/useReport.js'
import './public.css'

const statuses = {
  up: ['Operational', CheckCircle2],
  down: ['Outage', CircleX],
  suspect: ['Investigating', AlertTriangle],
  pending: ['Awaiting checks', CircleHelp],
  unknown: ['Unknown', CircleHelp],
  stale: ['No recent data', CircleHelp],
  paused: ['Paused', CircleHelp],
}
const labels = { up: 'All passed', mixed: 'Some failed', down: 'All failed', unknown: 'No data' }
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const date = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})

export function PublicPage({ slug }) {
  // # Reject path separators and dot segments before constructing a browser request.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    return <p className="loading">Status page unavailable.</p>
  return <LiveReport slug={slug} />
}

function LiveReport({ slug }) {
  const { data, error, loading, refresh } = useReport('public/status/' + slug, null, {
    anonymous: true,
  })
  return (
    <main className="visitor">
      <title>{data ? data.title + ' · Service status' : 'Service status · PulseWatch'}</title>
      <div className="visitor-brand">
        <Activity size={24} />
        PulseWatch
      </div>
      {data ? (
        <StatusReport report={data} refresh={refresh} loading={loading} />
      ) : (
        <div className="status-missing">
          {loading ? (
            <p role="status">Checking service status…</p>
          ) : (
            <>
              <CircleHelp size={32} />
              <h1>{error}</h1>
              <button onClick={refresh}>Try again</button>
            </>
          )}
        </div>
      )}
    </main>
  )
}

// # A green summary requires a fresh success for every published service.
function overall(components) {
  if (components.some((c) => c.status === 'down')) return ['down', 'Service outage detected']
  if (components.some((c) => c.status === 'suspect'))
    return ['suspect', 'Checking a possible disruption']
  if (components.some((c) => c.status !== 'up'))
    return ['unknown', 'Some services have no current data']
  return ['up', 'All services operational']
}

// # The private preview and anonymous page use the same sanitized response and markup.
export function StatusReport({ report, refresh, loading }) {
  const { title, components, incidents, asOf } = report
  const [state, summary] = overall(components)
  const Icon = statuses[state][1]
  return (
    <div className="status-report">
      <div className="public-heading">
        <h1>{title}</h1>
        <div>
          Updated {clock.format(asOf)}
          {refresh && (
            <button aria-label="Refresh public status" onClick={refresh} disabled={loading}>
              <RefreshCw size={17} />
            </button>
          )}
        </div>
      </div>
      <div className={'status-banner ' + state}>
        <Icon size={26} />
        {summary}
      </div>
      <section className="public-panel">
        <div className="public-section">
          <h2>Service status</h2>
          <span>Last 24 hours</span>
        </div>
        {components.map((component) => (
          <Service key={component.publicLabel} component={component} asOf={asOf} />
        ))}
        <div className="public-key">
          {Object.entries(labels).map(([key, value]) => (
            <span key={key}>
              <i className={key} />
              {value}
            </span>
          ))}
        </div>
      </section>
      <p className="public-note">
        Each bar covers one hour. Check success excludes missed checks. Times are local to your
        browser.
      </p>
      <section className="public-panel">
        <div className="public-section">
          <h2>Recent incidents</h2>
          <span>Last 7 days</span>
        </div>
        {incidents.length ? (
          incidents.map(({ publicLabel, outcome, startedAt, endedAt }) => (
            <div className="public-event" key={publicLabel + startedAt}>
              <div>
                <strong>{publicLabel}</strong>
                <span className={'event-label ' + outcome}>
                  {outcome === 'interrupted'
                    ? 'Tracking stopped'
                    : outcome === 'open'
                      ? 'Ongoing'
                      : 'Resolved'}
                </span>
              </div>
              <p>
                <time dateTime={startedAt}>{date.format(new Date(startedAt))}</time>
                {endedAt && (
                  <>
                    {' '}
                    – <time dateTime={endedAt}>{date.format(new Date(endedAt))}</time>
                  </>
                )}
              </p>
            </div>
          ))
        ) : (
          <p className="public-clear">No incidents recorded in this period.</p>
        )}
      </section>
    </div>
  )
}

function Service({ component, asOf }) {
  const { publicLabel, status, hours, success24h } = component
  const [label, Icon] = statuses[status]
  return (
    <div className="public-service">
      <div>
        <h3>{publicLabel}</h3>
        <span className={'service-badge ' + status}>
          <Icon size={16} />
          {label}
        </span>
      </div>
      <ol aria-label={publicLabel + ' hourly checks'} className="hour-strip">
        {hours.map((state, i) => {
          const start = asOf - (24 - i) * 3600000
          const interval =
            clock.format(start) + ' – ' + clock.format(start + 3600000) + ' · ' + labels[state]
          return <li key={i} className={state} title={interval} aria-label={interval} />
        })}
      </ol>
      <div>
        <span>24h ago</span>
        <span>{success24h == null ? 'No completed checks' : success24h + '% check success'}</span>
        <span>Now</span>
      </div>
    </div>
  )
}
