// # Rolling windows use elapsed time in UTC. Local clock changes only affect labels.
const hour = 3600000
export const windows = {
  '1h': { duration: hour, count: 60 },
  '24h': { duration: 24 * hour, count: 96 },
  '7d': { duration: 168 * hour, count: 84 },
}

// # Timeouts are failures. Missing observations never enter the denominator.
function successRate(success, failure) {
  const completed = success + failure
  return completed ? Math.round((success / completed) * 10000) / 100 : null
}

// # One grouped query for all visible monitors, restricted to the owner's IDs.
export async function dailyRates(Check, monitors, now = Date.now()) {
  if (!monitors.length) return new Map()
  const rows = await Check.aggregate([
    {
      $match: {
        monitorId: { $in: monitors.map((m) => m._id) },
        checkedAt: { $gt: new Date(now - windows['24h'].duration), $lte: new Date(now) },
        outcome: { $in: ['success', 'failure'] },
      },
    },
    {
      $group: {
        _id: '$monitorId',
        success: { $sum: { $cond: [{ $eq: ['$outcome', 'success'] }, 1, 0] } },
        completed: { $sum: 1 },
      },
    },
  ])
  return new Map(
    rows.map(({ _id, success, completed }) => [
      String(_id),
      successRate(success, completed - success),
    ]),
  )
}

function average(values) {
  if (!values.length) return null
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

// # Keep every time slot, including gaps. Use raw samples for the overall
// average, because a quiet bucket and a busy one have different weights.
export function analyze(checks, range, intervalSec, now) {
  const { duration, count } = windows[range]
  const start = now - duration
  const size = range === '1h' && intervalSec === 300 ? 12 : count
  const width = duration / size
  const buckets = Array.from({ length: size }, (_, i) => ({
    start: start + i * width,
    success: 0,
    failure: 0,
    missed: 0,
    times: [],
  }))
  const totals = { success: 0, failure: 0, missed: 0 }
  const latencies = []
  for (const { checkedAt, outcome, latencyMs } of checks) {
    if (checkedAt <= start || checkedAt > now) continue
    // The query and each bucket both exclude the left edge and include the right.
    const bucket = buckets[Math.ceil((checkedAt - start) / width) - 1]
    bucket[outcome]++
    totals[outcome]++
    if (outcome === 'success' && Number.isFinite(latencyMs)) {
      bucket.times.push(latencyMs)
      latencies.push(latencyMs)
    }
  }
  // # Nearest-rank p95 is an observed value, even for just one response.
  latencies.sort((a, b) => a - b)
  return {
    range,
    start,
    end: now,
    bucketMs: width,
    ...totals,
    successRate: successRate(totals.success, totals.failure),
    averageMs: average(latencies),
    p95Ms: latencies[Math.ceil(latencies.length * 0.95) - 1] ?? null,
    buckets: buckets.map(({ times, ...bucket }) => ({ ...bucket, averageMs: average(times) })),
  }
}
