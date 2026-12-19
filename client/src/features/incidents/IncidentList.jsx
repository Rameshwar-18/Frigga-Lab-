import { Link } from 'react-router-dom'
import { CircleCheck, CirclePause, CircleAlert } from 'lucide-react'
import './incidents.css'

const outcomes = {
  open: ['Open', CircleAlert],
  resolved: ['Resolved', CircleCheck],
  interrupted: ['Interrupted', CirclePause],
}
const stamp = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})

function Timestamp({ value }) {
  return <time dateTime={value}>{stamp.format(new Date(value))}</time>
}

// # Show the full elapsed interval, even when the incident began before the chart.
function duration(ms) {
  const seconds = Math.floor(ms / 1000)
  if (seconds < 1) return 'Under 1s'
  if (seconds < 60) return seconds + 's'
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return Math.floor(hours / 24) + 'd ' + (hours % 24) + 'h'
  if (hours) return hours + 'h ' + (minutes % 60) + 'm'
  return minutes + 'm ' + (seconds % 60) + 's'
}

export function IncidentList({ incidents, monitors }) {
  if (!incidents.length)
    return (
      <p className="list-message">
        {monitors ? 'No incidents match these filters.' : 'No incidents recorded in this period.'}
      </p>
    )
  const names = new Map(monitors?.map((m) => [m.id, m]))
  return (
    <ol className="incident-list">
      {incidents.map((row) => {
        const monitor = names.get(row.monitorId)
        const [label, Icon] = outcomes[row.outcome]
        const endLabel =
          row.interruptedBy === 'pause'
            ? 'Paused'
            : row.interruptedBy === 'archive'
              ? 'Archived'
              : 'Recovered'
        return (
          <li key={row.id}>
            <div className="incident-info">
              <span className={'incident-state ' + row.outcome}>
                <Icon size={15} />
                {label}
              </span>
              <span>{row.reason}</span>
            </div>
            <div className="incident-dates">
              {monitor &&
                (monitor.archived ? (
                  <strong>{monitor.name} (archived)</strong>
                ) : (
                  <Link to={'/monitors/' + monitor.id}>{monitor.name}</Link>
                ))}
              <span>
                Started <Timestamp value={row.startedAt} />
              </span>
              <span>
                Confirmed <Timestamp value={row.detectedAt} />
              </span>
            </div>
            <div className="incident-duration">
              <strong>{duration(row.durationMs)}</strong>
              {row.endedAt ? (
                <span>
                  {endLabel} <Timestamp value={row.endedAt} />
                </span>
              ) : (
                <span>Awaiting recovery</span>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
