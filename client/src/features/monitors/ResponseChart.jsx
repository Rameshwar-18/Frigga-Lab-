import { useState } from 'react'

const clock = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const minute = 60000

// # Each run ends at a gap. Joining across an outage would imply a measurement.
function ResponseLine({ buckets, ceiling }) {
  const groups = []
  let run = []
  buckets.forEach(({ averageMs }, i) => {
    if (averageMs == null) {
      run = []
      return
    }
    if (!run.length) groups.push(run)
    run.push({ x: (1000 * (i + 0.5)) / buckets.length, y: 180 - (averageMs / ceiling) * 180 })
  })
  return (
    <svg aria-hidden="true" viewBox="0 0 1000 180" preserveAspectRatio="none">
      <defs>
        <linearGradient id="latency-fill" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#15b47c" stopOpacity=".23" />
          <stop offset="1" stopColor="#15b47c" stopOpacity=".015" />
        </linearGradient>
      </defs>
      {groups.map((points) => {
        const first = points[0]
        const last = points.at(-1)
        const line = points.map((p) => p.x + ',' + p.y).join(' ')
        return (
          <g key={first.x}>
            <polygon
              fill="url(#latency-fill)"
              points={first.x + ',180 ' + line + ' ' + last.x + ',180'}
            />
            <polyline
              vectorEffect="non-scaling-stroke"
              fill="none"
              stroke="#08855e"
              strokeWidth="2.4"
              strokeLinejoin="round"
              points={line}
            />
            <line
              vectorEffect="non-scaling-stroke"
              x1={last.x}
              x2={last.x + 0.01}
              y1={last.y}
              y2={last.y}
              stroke="#08855e"
              strokeWidth="7"
              strokeLinecap="round"
            />
          </g>
        )
      })}
    </svg>
  )
}

function describe(bucket, width) {
  const start =
    day.format(bucket.start) +
    ' · ' +
    clock.format(bucket.start) +
    ' – ' +
    clock.format(bucket.start + width)
  const latency =
    bucket.averageMs == null ? 'No successful timing' : bucket.averageMs + ' ms average'
  const counts =
    bucket.success + bucket.failure + bucket.missed
      ? bucket.success + ' passed · ' + bucket.failure + ' failed · ' + bucket.missed + ' missed'
      : 'No checks'
  return { start, latency, counts }
}

// # One shared time axis lets a mouse, touch or keyboard user inspect both charts.
export function ResponseChart({ report }) {
  const { buckets, bucketMs, start, end, range } = report
  const [selected, select] = useState(null)
  const index = Math.min(selected ?? buckets.length - 1, buckets.length - 1)
  const point = describe(buckets[index], bucketMs)
  const position = ((index + 0.5) * 100) / buckets.length
  const max = Math.max(...buckets.map((b) => b.averageMs ?? 0))
  const step = Math.max(1, 10 ** Math.floor(Math.log10(Math.max(1, max / 4))))
  const ceiling = Math.max(4, Math.ceil(max / 4 / step) * step * 4)
  const tick = range === '7d' ? day : clock
  const interval =
    bucketMs >= 60 * minute ? bucketMs / (60 * minute) + ' hr' : bucketMs / minute + ' min'
  function inspect(event) {
    const box = event.currentTarget.getBoundingClientRect()
    const at = Math.floor(((event.clientX - box.left) / box.width) * buckets.length)
    select(Math.min(buckets.length - 1, Math.max(0, at)))
  }
  return (
    <div className="response-chart">
      <div className="chart-title">
        <h2>Response time</h2>
        <span>{interval} averages</span>
      </div>
      <div
        className="chart-area"
        onPointerMove={inspect}
        onPointerDown={inspect}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') select(null)
        }}
      >
        <div className="plot">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="grid-rule" style={{ top: i * 25 + '%' }}>
              <span>{(ceiling * (4 - i)) / 4} ms</span>
            </div>
          ))}
          {report.averageMs == null ? (
            <p className="empty-plot">
              {report.failure ? 'No successful responses' : 'No response data in this period'}
            </p>
          ) : (
            <ResponseLine buckets={buckets} ceiling={ceiling} />
          )}
        </div>
        <div className="availability" aria-hidden="true">
          {buckets.map((b, i) => (
            <span key={i} className={b.failure ? 'failed' : b.success ? 'passed' : ''} />
          ))}
        </div>
        <input
          type="range"
          aria-label="Inspect check intervals"
          min="0"
          max={buckets.length - 1}
          value={index}
          aria-valuetext={Object.values(point).join(', ')}
          onChange={(e) => select(e.target.valueAsNumber)}
          onFocus={() => select(index)}
          onBlur={() => select(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') select(null)
          }}
        />
        {selected != null && (
          <div className="time-cursor" style={{ left: position + '%' }}>
            <div role="tooltip" style={{ transform: 'translateX(-' + position + '%)' }}>
              <strong>{point.start}</strong>
              <span>{point.latency}</span>
              <span>{point.counts}</span>
            </div>
          </div>
        )}
      </div>
      <div className="axis-times" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i}>{tick.format(start + ((end - start) * i) / 4)}</span>
        ))}
      </div>
      <div className="chart-key">
        <span className="passed">Passed</span>
        <span className="failed">Had failures</span>
        <span>No data</span>
      </div>
    </div>
  )
}
