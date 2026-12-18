import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useHealth } from './ConnectionCheck.jsx'

// # Decorative signal lines are separate from the live connection result
function Signal() {
  return (
    <svg className="signal" viewBox="0 0 720 620" aria-hidden="true">
      <defs>
        <linearGradient id="trace" x1="0" x2="1" y1="0" y2="0">
          <stop stopColor="#29bb94" />
          <stop offset=".52" stopColor="#b4ff93" />
          <stop offset="1" stopColor="#21c7a7" />
        </linearGradient>
        <radialGradient id="halo">
          <stop stopColor="#baff92" stopOpacity=".55" />
          <stop offset="1" stopColor="#86ff99" stopOpacity="0" />
        </radialGradient>
      </defs>
      {Array.from({ length: 54 }, (_, i) => {
        const t = i / 53
        // Interpolate a family of curves between two rolling wave profiles.
        const path = `M-50 ${245 + 220 * t}
          C 115 ${10 + 645 * t} 172 ${620 - 520 * t} 352 ${238 + 142 * t}
          S 570 ${35 + 710 * t} 785 ${380 - 220 * t}`
        return (
          <path
            key={i}
            d={path}
            fill="none"
            stroke="url(#trace)"
            opacity={0.18 + 0.54 * (1 - t)}
            strokeWidth="1.15"
          />
        )
      })}
      <path
        className="pulse"
        d="M-20 317 H154 Q164 317 169 307 L198 248 Q202 240 206 248 L262 408 Q266 420 270 408 L347 122 Q351 109 355 122 L440 488 Q444 500 448 488 L503 277 Q507 262 514 277 L531 308 Q536 317 546 317 H740"
      />
      {[154, 546].map((x) => (
        <g key={x} transform={`translate(${x} 317)`}>
          <circle r="40" fill="url(#halo)" />
          <circle r="14" fill="none" stroke="#ceffac" opacity=".5" />
          <circle r="6" fill="#ddffb4" />
        </g>
      ))}
    </svg>
  )
}

const statusText = {
  connected: 'API and database connected',
  unconfigured: 'Database setup required',
  unavailable: 'Database unavailable',
  checking: 'Checking connection…',
  offline: 'API unavailable',
}

export function Brand() {
  return (
    <div className="brand">
      <img src="/pulse.svg" width="38" height="38" alt="" />
      PulseWatch
    </div>
  )
}

export function ServicePanel() {
  const { status } = useHealth()
  return (
    <aside className="service-panel">
      <Brand />
      <Signal />
      <Link
        to="/health"
        className="health-link"
        aria-label={`Service health. ${statusText[status]}`}
      >
        <span className={`dot ${status}`} aria-hidden="true" />
        <span className="status-label">{statusText[status]}</span>
        <span className="small-label">Service health</span>
        <ArrowUpRight size={16} />
      </Link>
    </aside>
  )
}
