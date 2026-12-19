import { Link, useSearchParams } from 'react-router-dom'
import { RefreshCw, Clock3 } from 'lucide-react'
import { useReport } from '../../app/useReport.js'
import { IncidentList } from './IncidentList.jsx'

// # Keep filters in the URL so each monitor can link to its own history.
export function IncidentsPage({ onUser }) {
  const [params, setParams] = useSearchParams()
  function change(key, value) {
    const next = new URLSearchParams(params)
    if (key !== 'page') next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }
  return (
    <main className="monitors incident-page">
      <title>Incidents · PulseWatch</title>
      <History key={params.toString()} params={params} change={change} onUser={onUser} />
    </main>
  )
}

function History({ params, change, onUser }) {
  const { data, error, loading, refresh } = useReport('incidents?' + params, onUser)
  return (
    <>
      <div className="monitor-heading">
        <div>
          <h1>Incidents</h1>
          <p>
            <Clock3 size={15} />
            {data ? 'Updated ' + new Date(data.asOf).toLocaleTimeString() : 'Downtime history'}
          </p>
        </div>
        <button
          className="icon-action refresh"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh incidents"
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {error && (
        <p role="alert">
          {error}{' '}
          {data ? 'Showing the last saved report.' : <Link to="/incidents">Reset filters</Link>}
        </p>
      )}
      <section className="monitor-panel incident-panel">
        <div className="panel-heading">
          <h2>Downtime history</h2>
          <div className="incident-filters">
            <select
              aria-label="Filter by monitor"
              value={params.get('monitorId') ?? ''}
              onChange={(e) => change('monitorId', e.target.value)}
            >
              <option value="">All monitors</option>
              {data?.monitors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.archived ? ' (archived)' : ''}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={params.get('state') ?? ''}
              onChange={(e) => change('state', e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="resolved">Resolved</option>
              <option value="interrupted">Interrupted</option>
            </select>
          </div>
        </div>
        {!data && loading && (
          <p className="list-message" role="status">
            Loading incidents…
          </p>
        )}
        {data && <IncidentList incidents={data.incidents} monitors={data.monitors} />}
        {data && (data.page > 1 || data.hasMore) && (
          <div className="incident-pages">
            <button disabled={data.page === 1} onClick={() => change('page', data.page - 1)}>
              Previous
            </button>
            <span>Page {data.page}</span>
            <button disabled={!data.hasMore} onClick={() => change('page', data.page + 1)}>
              Next
            </button>
          </div>
        )}
      </section>
      <p className="incident-note">
        Two consecutive failures confirm an incident. Duration starts at the first failure and
        includes gaps between checks. Pausing or archiving ends tracking without confirming
        recovery.
      </p>
    </>
  )
}
