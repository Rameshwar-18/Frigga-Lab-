import { ArrowUpRight, Database, Radio, Server } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useHealth } from '../health/ConnectionCheck.jsx'

// # Readiness describes PulseWatch itself, independently of the user's monitors
const serviceStates = {
  checking: ['Checking', 'Checking'],
  connected: ['Connected', 'Connected'],
  unavailable: ['Connected', 'Unavailable'],
  unconfigured: ['Connected', 'Not set up'],
  offline: ['Unavailable', 'Unknown'],
}

function Service({ icon: Icon, label, state }) {
  const tone = state === 'Connected' ? 'positive' : state === 'Unavailable' ? 'negative' : ''
  return (
    <div className="service-row">
      <span className="service-icon">
        <Icon size={18} />
      </span>
      {label}
      <span className={`service-state ${tone}`}>{state}</span>
    </div>
  )
}

export function Overview({ counts }) {
  const { status } = useHealth()
  const [api, database] = serviceStates[status]
  return (
    <div className="dashboard-overview">
      <section className="monitor-summary">
        <NetworkGlobe />
        <h2>
          <Radio size={20} />
          Total monitors
        </h2>
        <strong>{counts.All}</strong>
        <div className="summary-breakdown">
          <span>
            <b>{counts.Enabled}</b> Enabled
          </span>
          <span>
            <b>{counts.Paused}</b> Paused
          </span>
        </div>
      </section>
      <section className="service-summary">
        <h2>
          <Link to="/health">
            Service health <ArrowUpRight size={19} />
          </Link>
        </h2>
        <Service icon={Server} label="PulseWatch API" state={api} />
        <Service icon={Database} label="MongoDB" state={database} />
      </section>
    </div>
  )
}

// # A decorative, tilted network globe built from dotted latitude lines
// The paths are static. They never stand in for measurements or probe locations.
const latitudes = Array.from({ length: 73 }, (_, i) => {
  const angle = ((i - 36) * Math.PI) / 75
  const x = 125 * Math.cos(angle)
  const y = 125 * Math.sin(angle) * Math.cos(0.28)
  return `M${-x} ${y} a${x} ${x * Math.sin(0.28)} 0 0 0 ${2 * x} 0`
})

function NetworkGlobe() {
  return (
    <svg className="network-globe" viewBox="0 0 340 240" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="sphere" cx=".32" cy=".2" r=".84">
          <stop stopColor="#effff4" />
          <stop offset=".6" stopColor="#87e1b9" />
          <stop offset="1" stopColor="#219d80" />
        </radialGradient>
        <linearGradient id="grid-ink" x1="0" x2=".9" y1="0" y2="1">
          <stop stopColor="#30bb8d" />
          <stop offset="1" stopColor="#006e5e" />
        </linearGradient>
      </defs>
      <g transform="translate(194 164) rotate(-24)">
        {[145, 165, 187].map((r) => (
          <circle key={r} r={r} stroke="#29876c" opacity=".16" />
        ))}
        <circle r="125" fill="url(#sphere)" stroke="#62c9a3" />
        <g
          stroke="url(#grid-ink)"
          strokeLinecap="round"
          strokeWidth="2"
          strokeDasharray=".1 4.4"
          opacity=".82"
        >
          {latitudes.map((path, i) => (
            <path key={i} d={path} />
          ))}
        </g>
        <g stroke="#126b59" strokeOpacity=".16" strokeWidth=".8">
          {[0, 32, 62, 88, 108, 121].map((rx) => (
            <ellipse key={rx} rx={rx} ry="125" />
          ))}
        </g>
      </g>
      <g stroke="#087b61" strokeWidth="1.3">
        <path d="M-18 220 Q110 -46 270 79" />
        <path d="M23 261 Q110 80 270 79 T390 91" />
        <path d="M92 118 Q145 17 268 9" strokeDasharray="3 4" />
        <path d="M92 118 Q158 158 285 212" />
      </g>
      {[
        [92, 118],
        [270, 79],
        [173, 105],
        [56, 198],
        [268, 9],
        [224, 185],
      ].map(([cx, cy]) => (
        <g key={cx} transform={`translate(${cx} ${cy})`}>
          <circle r="12" fill="#08765c" opacity=".13" />
          <circle r="5.5" fill="#086652" stroke="white" strokeWidth="2.5" />
        </g>
      ))}
    </svg>
  )
}
